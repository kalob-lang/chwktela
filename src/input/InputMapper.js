import { ControllerMappings } from './ControllerMappings.js';
import { logger } from '../utils/DebugLogger.js';

export class InputMapper {
    constructor() {
        this.DEADZONE = 0.5;
        this.TRIGGER_THRESHOLD = 0.1;
        this.mappings = new ControllerMappings();
        this._loggedMappings = new Map();
    }

    /**
     * Normalize gamepad input into a usable state object.
     * @param {Gamepad} gamepad 
     */
    map(gamepad) {
        if (!gamepad) return null;

        const desc = this.mappings.getMappingDescription(gamepad);
        const slotKey = gamepad.index ?? 'unknown';
        const signature = `${gamepad.id || ''}|${gamepad.mapping || ''}|${desc.key}|${desc.source}|${this.mappings.version || 0}`;
        if (this._loggedMappings.get(slotKey) !== signature) {
            this._loggedMappings.set(slotKey, signature);
            if (gamepad.id) {
                logger.log('GAMEPAD', `Mapping resolved for [${slotKey}] ${gamepad.id}`, {
                    browserMapping: gamepad.mapping || 'none',
                    matchedKey: desc.key,
                    source: desc.source
                });
            }
        }

        const indices = this.mappings.getIndices(gamepad) || this.getDefaultIndices(gamepad);

        // --- Helper for Button/Axis Reading ---
        // Supports: 12 (Button Index), "a0" (Axis 0 > 0.5), "-a1" (Axis 1 < -0.5), "+a1" (Axis 1 > 0.5)

        const readInput = (source) => {
            if (source === undefined || source === null) return false;

            // 1. Digital Button (Number)
            if (typeof source === 'number') {
                const btn = gamepad.buttons[source];
                return btn && (btn.pressed || btn.value > 0.5);
            }

            // 2. String Descriptors
            if (typeof source === 'string') {
                // Hat Switch: "h0.1" (Hat 0, Up) - skipping complex hat parsing for now, reliant on Axis fallback usually.
                if (source.startsWith('h')) return false;

                // Axis as Button
                // Formats: "a0", "+a0", "-a0"
                let axisIdx = 0;
                let sign = 0; // 0 = absolute check, 1 = positive, -1 = negative

                if (source.startsWith('+a')) {
                    axisIdx = parseInt(source.slice(2));
                    sign = 1;
                } else if (source.startsWith('-a')) {
                    axisIdx = parseInt(source.slice(2));
                    sign = -1;
                } else if (source.startsWith('a')) {
                    axisIdx = parseInt(source.slice(1));
                    sign = 0;
                } else {
                    return false;
                }

                const val = gamepad.axes[axisIdx];

                // If using Axes for Triggers (often map to a4, a5), range might be -1 to 1.
                // We typically check > 0.5 for digital activation.

                if (sign === 1) return val > 0.5;
                if (sign === -1) return val < -0.5;
                return Math.abs(val) > 0.5;
            }
            return false;
        };

        // D-Pad Helper: Checks mapping -> Axes 6/7 -> Buttons 12-15
        const readDpad = (dir) => {
            let result = false;

            // 1. Try Mapped Index
            let mapping = indices.buttons.dpad?.[dir];
            if (mapping !== undefined) {
                result = readInput(mapping);
            }

            // 2. Fallback: Axes 6/7 (Linux/SteamOS common)
            if (!result) {
                const axisH = gamepad.axes[6]; // Left/Right
                const axisV = gamepad.axes[7]; // Up/Down
                if (dir === 'left' && axisH < -0.5) result = true;
                if (dir === 'right' && axisH > 0.5) result = true;
                if (dir === 'up' && axisV < -0.5) result = true;
                if (dir === 'down' && axisV > 0.5) result = true;
            }

            // 3. Fallback: Standard Buttons 12-15 (Standard Gamepad)
            // If the custom mapping IS standard but failed for some reason, or user mapped it to standard keys.
            if (!result) {
                if (dir === 'up' && gamepad.buttons[12] && gamepad.buttons[12].value > 0.5) result = true;
                if (dir === 'down' && gamepad.buttons[13] && gamepad.buttons[13].value > 0.5) result = true;
                if (dir === 'left' && gamepad.buttons[14] && gamepad.buttons[14].value > 0.5) result = true;
                if (dir === 'right' && gamepad.buttons[15] && gamepad.buttons[15].value > 0.5) result = true;
            }

            return result;
        }

        const axisValue = (idx) => {
            if (idx !== undefined && gamepad.axes[idx] !== undefined) return gamepad.axes[idx];
            return 0;
        };

        const value = (idxOrString) => {
            // If button index
            if (typeof idxOrString === 'number') {
                return gamepad.buttons[idxOrString]?.value || 0;
            }
            // If axis string? Triggers might be mapped as axes.
            // If "a5", we return raw value?
            // InputMapper logic for triggers is usually simple "a5" -> get axis 5.
            // But if indices.buttons.lt is "a5", we want keys value.
            return 0;
        }


        // Axes
        const lxVal = axisValue(indices.axes.lx);
        const lyVal = axisValue(indices.axes.ly);
        const rxVal = axisValue(indices.axes.rx);
        const ryVal = axisValue(indices.axes.ry);

        // Helper to normalize Trigger Axis
        // Handles two common ranges:
        //   -1..1 (resting at -1, fully pressed at 1) → normalize to 0..1
        //   0..1  (resting at 0, fully pressed at 1)  → use raw value
        const readTriggerAxis = (map) => {
            if (map === undefined) return 0;

            // Standard Axis (Number)
            if (typeof map === 'number') {
                const raw = axisValue(map);
                // If raw is near -1, the axis rests at -1 → use (raw+1)/2 mapping
                // If raw is near 0, the axis rests at 0 → use raw directly
                // Heuristic: if raw < -0.5, it's a -1..1 range trigger at rest
                // We use a threshold: values <= -0.5 are treated as resting (-1..1 range)
                // Otherwise treat as 0..1 range
                if (raw < -0.5) return 0; // At rest for -1..1 range axes
                if (raw > -0.5 && raw < 0.0) return 0; // Near-rest dead zone
                return Math.max(0, Math.min(1, raw)); // 0..1 range, or pressed for -1..1 range
            }

            // Complex Axis (Object) -> +aN (0..1) or -aN (0..-1)
            if (typeof map === 'object' && map.index !== undefined) {
                const raw = axisValue(map.index);
                if (map.range === 'positive') {
                    // 0..1 -> 0..1 (Clamp 0)
                    return Math.max(0, Math.min(1, raw));
                }
                if (map.range === 'negative') {
                    // 0..-1 -> 0..1 (Inverted)
                    return Math.max(0, Math.min(1, -raw));
                }
            }
            return 0;
        };

        // Triggers
        let lt = 0, rt = 0;

        // Priority to AXES maps (lt/rt in axes section)
        if (indices.axes.lt !== undefined) {
            lt = readTriggerAxis(indices.axes.lt);
        } else if (indices.buttons.lt !== undefined) {
            // Fallback to Button Map logic (existing)
            const map = indices.buttons.lt;
            if (typeof map === 'number') lt = gamepad.buttons[map]?.value || 0;
            else if (typeof map === 'string' && map.startsWith('a')) {
                const idx = parseInt(map.replace(/[^0-9]/g, ''));
                let raw = axisValue(idx);
                if (raw > -1) lt = (raw + 1) / 2;
            }
        }

        if (indices.axes.rt !== undefined) {
            rt = readTriggerAxis(indices.axes.rt);
        } else if (indices.buttons.rt !== undefined) {
            const map = indices.buttons.rt;
            if (typeof map === 'number') rt = gamepad.buttons[map]?.value || 0;
            else if (typeof map === 'string' && map.startsWith('a')) {
                const idx = parseInt(map.replace(/[^0-9]/g, ''));
                let raw = axisValue(idx);
                if (raw > -1) rt = (raw + 1) / 2;
            }
        }

        return {
            mode: {
                raw: { lt, rt },
                leftTrigger: lt > this.TRIGGER_THRESHOLD,
                rightTrigger: rt > this.TRIGGER_THRESHOLD,
                bothTriggers: (lt > this.TRIGGER_THRESHOLD) && (rt > this.TRIGGER_THRESHOLD)
            },
            sticks: {
                left: this.processStick(lxVal, lyVal),
                right: this.processStick(rxVal, ryVal)
            },
            buttons: {
                south: readInput(indices.buttons.south),
                east: readInput(indices.buttons.east),
                west: readInput(indices.buttons.west),
                north: readInput(indices.buttons.north),
                lb: readInput(indices.buttons.lb),
                rb: readInput(indices.buttons.rb),
                select: readInput(indices.buttons.select),
                start: readInput(indices.buttons.start),
                l3: readInput(indices.buttons.l3),
                r3: readInput(indices.buttons.r3),
                lt: lt > this.TRIGGER_THRESHOLD,
                rt: rt > this.TRIGGER_THRESHOLD,
                dpad: {
                    up: readDpad('up'),
                    down: readDpad('down'),
                    left: readDpad('left'),
                    right: readDpad('right'),
                }
            }
        };
    }

    getDefaultIndices(gamepad) {
        let map = {
            axes: { lx: 0, ly: 1, rx: 2, ry: 3, lt: undefined, rt: undefined },
            buttons: { south: 0, east: 1, west: 2, north: 3, lb: 4, rb: 5, lt: 6, rt: 7, select: 8, start: 9, l3: 10, r3: 11, dpad: { up: 12, down: 13, left: 14, right: 15 } }
        };
        return map;
    }

    processStick(x, y) {
        const magnitude = Math.sqrt(x * x + y * y);
        if (magnitude < this.DEADZONE) {
            return { x: 0, y: 0, angle: 0, magnitude: 0, active: false, sector: null };
        }
        let angleRad = Math.atan2(y, x);
        let degrees = angleRad * (180 / Math.PI);
        degrees += 90;
        if (degrees < 0) degrees += 360;
        return {
            x, y, angle: degrees, magnitude, active: true,
            sector: this.getSector(degrees)
        };
    }

    getSector(degrees) {
        // 6 sectors, 60° each, centered on N/NE/SE/S/SW/NW
        const sectorSize = 60;
        const offset = sectorSize / 2; // 30°
        if (degrees >= 360 - offset || degrees < 0 + offset) return 'NORTH';        // 330°–30°
        if (degrees >= 60 - offset && degrees < 60 + offset) return 'NORTH_EAST';    // 30°–90°
        if (degrees >= 120 - offset && degrees < 120 + offset) return 'SOUTH_EAST';  // 90°–150°
        if (degrees >= 180 - offset && degrees < 180 + offset) return 'SOUTH';       // 150°–210°
        if (degrees >= 240 - offset && degrees < 240 + offset) return 'SOUTH_WEST';  // 210°–270°
        if (degrees >= 300 - offset && degrees < 300 + offset) return 'NORTH_WEST';  // 270°–330°
        return null;
    }
}
