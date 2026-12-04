import { logger } from '../utils/DebugLogger.js';
import { extractVendorProductKey } from './ControllerMappings.js';

function summarizeGamepad(gp) {
    if (!gp) return null;
    const pressedButtons = [];
    const buttons = gp.buttons || [];
    for (let i = 0; i < buttons.length; i++) {
        const b = buttons[i];
        if (b && (b.pressed || b.value > 0.1)) {
            pressedButtons.push({
                i,
                pressed: Boolean(b.pressed),
                value: Number((b.value ?? 0).toFixed(3))
            });
        }
    }
    const axes = gp.axes ? Array.from(gp.axes, (a) => Number((a ?? 0).toFixed(3))) : [];
    return {
        index: gp.index,
        id: gp.id,
        connected: gp.connected ?? null,
        mapping: gp.mapping || 'none',
        timestamp: gp.timestamp ?? null,
        buttonsCount: buttons.length ?? 0,
        axesCount: axes.length,
        pressedButtons,
        axes
    };
}

function summarizeAllSlots(gamepads) {
    const slots = [];
    if (!gamepads) return slots;
    for (let i = 0; i < gamepads.length; i++) {
        const gp = gamepads[i];
        if (gp) {
            slots.push({
                index: gp.index,
                id: gp.id,
                connected: gp.connected ?? null,
                mapping: gp.mapping || 'none',
                timestamp: gp.timestamp ?? null
            });
        } else {
            slots.push({ index: i, empty: true });
        }
    }
    return slots;
}

export class GamepadManager {
    getActiveGamepad() {
        // Safety check: ensure the active index actually points to a valid controller
        if (this.activeGamepadIndex !== null && this.controllers[this.activeGamepadIndex]) {
            return this.controllers[this.activeGamepadIndex];
        }
        // Fallback: grab the first available one
        const indices = Object.keys(this.controllers);
        if (indices.length > 0) return this.controllers[indices[0]];
        return null;
    }

    constructor() {
        this.controllers = {};
        this.activeGamepadIndex = null;
        this.lastActiveGamepadIndex = null;
        this.lockedIndex = null;
        this.deadzone = 0.5;

        this.missingFrames = {};
        this.DISCONNECT_THRESHOLD = 5; // Number of frames to wait before declaring a controller disconnected
        this.AXIS_SWITCH_HOLD_FRAMES = 3; // Consecutive axis-only frames required after prior input
        this.axisBaselines = {};
        this._candidateAxisFrames = {};
        this._connectTimes = {};
        this._pendingActiveReason = null;
        this._pendingActiveDetails = null;
        this._lastActiveId = null;
        this._lastActiveInputTime = null;
        this._lastGamepadsSnapshot = [];

        this.animationFrameId = null;
        this.listeners = {
            'frame': [],
            'connect': [],
            'disconnect': [],
            'active-change': []
        };

        // Input History
        this.lastStart = false;
        this.lastSelect = false;
        this.lastButtons = {};

        // Standard events (still useful for plug-in/plug-out)
        window.addEventListener("gamepadconnected", (e) => this.onGamepadConnected(e, 'event'));
        window.addEventListener("gamepaddisconnected", (e) => this.onGamepadDisconnected(e, 'event'));

        // interaction listeners to "wake up" the API on first click/tap
        const wakeUp = () => { this.scanGamepads(); };
        window.addEventListener('click', wakeUp);
        window.addEventListener('keydown', wakeUp);
        window.addEventListener('touchstart', wakeUp);

        // Start polling immediately to catch already-connected controllers (Steam Deck)
        this.startPolling();
    }

    /**
     * Force-check API (useful for wake-up events)
     */
    scanGamepads() {
        this.poll();
    }

    handleConnect(gamepad) {
        this.onGamepadConnected({ gamepad }, 'manual');
    }

    handleDisconnect(gamepad) {
        this.onGamepadDisconnected({ gamepad }, 'manual');
    }

    _isValveVirtualPad(gp) {
        if (!gp || !gp.id) return false;
        return (
            extractVendorProductKey(gp.id) === '28de-11ff' ||
            gp.id.toLowerCase().includes('steam virtual gamepad')
        );
    }

    /**
     * Detect whether a Steam/Valve virtual pad (`28de-11ff`) is a redundant mirror clone
     * of a connected physical external controller so it cannot hijack active input.
     */
    _isValveVirtualMirror(gp, allGamepads) {
        if (!this._isValveVirtualPad(gp) || !allGamepads) return false;

        const externalPads = [];
        const valvePads = [];
        for (let i = 0; i < allGamepads.length; i++) {
            const other = allGamepads[i];
            if (!other) continue;
            if (this._isValveVirtualPad(other)) {
                valvePads.push(other);
            } else {
                externalPads.push(other);
            }
        }

        if (externalPads.length === 0) return false;

        // Secondary virtual pads (`pad 1`, `pad 2`, ...) when multiple virtual slots exist alongside a physical pad
        if (/\bpad\s+[1-9]\d*\s*$/i.test(gp.id)) return true;
        if (valvePads.some((v) => v.index < gp.index)) return true;

        // Virtual pad connected right around/after a physical external controller (e.g. desktop Steam wrapper)
        const gpConnectTime = this._connectTimes[gp.index] ?? 0;
        const pairedToExternal = externalPads.some((ext) => {
            const extConnectTime = this._connectTimes[ext.index] ?? 0;
            return gpConnectTime > extConnectTime && (gpConnectTime - extConnectTime) <= 5000;
        });
        return pairedToExternal;
    }

    _captureAxisBaselines(gp) {
        const axes = gp?.axes || [];
        const baselines = {};
        // Capture extreme resting values on trigger/aux axes (index >= 4) at connect time
        // so static resting triggers (e.g. +1.0 or -0.85) don't falsely trigger active switching,
        // while still allowing primary sticks (axes 0..3) to wake/switch on connect.
        for (let i = 4; i < axes.length; i++) {
            const val = axes[i] ?? 0;
            if (Math.abs(val) > this.deadzone && val > -0.9) {
                baselines[i] = val;
            }
        }
        return baselines;
    }

    detectActivity(gp, { useBaseline = false } = {}) {
        if (!gp) return { active: false, pressedButtons: [], activeAxes: [] };
        const pressedButtons = [];
        const buttons = gp.buttons || [];
        for (let i = 0; i < buttons.length; i++) {
            if (buttons[i]?.pressed) {
                pressedButtons.push(i);
            }
        }

        const activeAxes = [];
        const axes = gp.axes || [];
        const baselines = useBaseline ? (this.axisBaselines[gp.index] || null) : null;

        for (let i = 0; i < axes.length; i++) {
            const a = axes[i] ?? 0;
            if (baselines && baselines[i] !== undefined) {
                if (Math.abs(a) <= this.deadzone || a <= -0.9) {
                    delete baselines[i];
                } else if (Math.abs(a - baselines[i]) > 0.25) {
                    delete baselines[i];
                    activeAxes.push({ index: i, value: Number(a.toFixed(3)) });
                }
                continue;
            }
            if (Math.abs(a) > this.deadzone && a > -0.9) {
                activeAxes.push({ index: i, value: Number(a.toFixed(3)) });
            }
        }

        return {
            active: pressedButtons.length > 0 || activeAxes.length > 0,
            pressedButtons,
            activeAxes
        };
    }

    onGamepadConnected(e, source = 'event', allGamepads = null) {
        if (!e || !e.gamepad) return;
        const gp = e.gamepad;
        const existing = this.controllers[gp.index];

        // Prevent duplicate registration unless controller swapped at same index
        if (existing) {
            if (existing.id === gp.id) {
                this.controllers[gp.index] = gp;
                this.missingFrames[gp.index] = 0;
                if (source === 'event') {
                    logger.log('GAMEPAD', `Duplicate connect event [${gp.index}] ${gp.id}`, {
                        source,
                        activeGamepadIndex: this.activeGamepadIndex,
                        gamepad: summarizeGamepad(gp)
                    });
                }
                return;
            }

            logger.log('GAMEPAD', `Controller swapped on connect [${gp.index}]`, {
                source,
                oldId: existing.id,
                newId: gp.id
            });
            this.onGamepadDisconnected({ gamepad: existing }, `${source}-swap`, { replacedBy: gp.id });
        }

        console.log("Gamepad connected", gp);
        this.controllers[gp.index] = gp;
        this.missingFrames[gp.index] = 0; // Reset counter
        this.axisBaselines[gp.index] = this._captureAxisBaselines(gp);
        this._connectTimes[gp.index] = Date.now();
        delete this._candidateAxisFrames[gp.index];

        // Default to this one if none active, or replace active if active is a redundant Steam virtual mirror
        if (this.activeGamepadIndex === null) {
            this.activeGamepadIndex = gp.index;
            this._pendingActiveReason = 'initial-connect';
            this._pendingActiveDetails = { source };
        } else if (
            !this._isValveVirtualPad(gp) &&
            this._isValveVirtualMirror(this.controllers[this.activeGamepadIndex], allGamepads || this._lastGamepadsSnapshot)
        ) {
            this.activeGamepadIndex = gp.index;
            this._pendingActiveReason = 'prefer-physical-over-mirror';
            this._pendingActiveDetails = { source };
        }

        logger.log('GAMEPAD', `Connected [${gp.index}] ${gp.id}`, {
            source,
            activeGamepadIndex: this.activeGamepadIndex,
            lockedIndex: this.lockedIndex,
            gamepad: summarizeGamepad(gp),
            allSlots: summarizeAllSlots(allGamepads || this._lastGamepadsSnapshot)
        });

        this.emit('connect', gp);
    }

    onGamepadDisconnected(e, source = 'event', extra = {}) {
        if (!e || !e.gamepad) return;
        const gp = e.gamepad;
        const wasActive = this.activeGamepadIndex === gp.index;

        if (this.controllers[gp.index]) {
            console.log("Gamepad disconnected", gp);
            delete this.controllers[gp.index];
            delete this.missingFrames[gp.index]; // Cleanup counter
            delete this.axisBaselines[gp.index];
            delete this._connectTimes[gp.index];
            delete this._candidateAxisFrames[gp.index];
            logger.log('GAMEPAD', `Disconnected [${gp.index}] ${gp.id}`, {
                source,
                wasActive,
                remainingIndices: Object.keys(this.controllers),
                gamepad: summarizeGamepad(gp),
                ...extra
            });
            this.emit('disconnect', gp);
        } else if (source === 'event') {
            logger.log('GAMEPAD', `Disconnect event for untracked [${gp.index}] ${gp.id}`, {
                source,
                gamepad: summarizeGamepad(gp),
                ...extra
            });
        }

        if (wasActive) {
            this.activeGamepadIndex = null;
            this.lastActiveGamepadIndex = null;
        }

        if (this.lockedIndex === gp.index) {
            this.lockedIndex = null;
        }

        if (Object.keys(this.controllers).length === 0) {
            this.lastButtons = {};
            this.lastStart = false;
            this.lastSelect = false;
        }
    }

    startPolling() {
        if (!this.animationFrameId) {
            const loop = () => {
                this.poll();
                this.animationFrameId = requestAnimationFrame(loop);
            };
            this.animationFrameId = requestAnimationFrame(loop);
        }
    }

    stopPolling() {
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
    }

    poll() {
        // Query the browser API every frame
        const gamepads = (navigator.getGamepads ? navigator.getGamepads() : (navigator.webkitGetGamepads ? navigator.webkitGetGamepads() : [])) || [];
        this._lastGamepadsSnapshot = gamepads;

        // 0. Poll-based Disconnect Detection
        // Check if any registered controller is no longer present in the gamepads array or is null
        Object.keys(this.controllers).forEach(key => {
            const index = parseInt(key);

            // Check if this controller is missing from the browser's list
            if (!gamepads[index]) {
                // Increment missing counter
                this.missingFrames[index] = (this.missingFrames[index] || 0) + 1;

                if (this.missingFrames[index] === 1) {
                    logger.log('GAMEPAD', `Controller [${index}] missing from poll`, {
                        id: this.controllers[index]?.id,
                        threshold: this.DISCONNECT_THRESHOLD,
                        allSlots: summarizeAllSlots(gamepads)
                    });
                }

                // If it's been missing for too long, declare it disconnected
                if (this.missingFrames[index] >= this.DISCONNECT_THRESHOLD) {
                    // It disappeared! Manually trigger disconnect.
                    // We use the stored object because 'gamepads[index]' is null.
                    this.onGamepadDisconnected(
                        { gamepad: this.controllers[index] },
                        'poll-missing-threshold',
                        {
                            missingFrames: this.missingFrames[index],
                            allSlots: summarizeAllSlots(gamepads)
                        }
                    );
                }
            } else {
                // It exists! Reset the counter immediately.
                // This heals any 1-frame "blips" from the browser API.
                if (this.missingFrames[index] > 0) {
                    logger.log('GAMEPAD', `Controller [${index}] recovered after ${this.missingFrames[index]} missing frame(s)`, {
                        id: gamepads[index].id
                    });
                }
                this.missingFrames[index] = 0;
            }
        });

        // 1. Update Controllers & Auto-Detect New Ones
        for (let i = 0; i < gamepads.length; i++) {
            const gp = gamepads[i];
            if (gp) {
                // Check if we have a registered controller at this index
                const existing = this.controllers[gp.index];

                if (!existing) {
                    // New controller at empty slot
                    this.onGamepadConnected({ gamepad: gp }, 'poll', gamepads);
                } else if (existing.id !== gp.id) {
                    // Controller SWAPPED at same index (disconnect old, connect new)
                    console.log("Gamepad Swapped at index", gp.index, "Old:", existing.id, "New:", gp.id);
                    logger.log('GAMEPAD', `Swapped at index ${gp.index}`, {
                        oldId: existing.id,
                        newId: gp.id,
                        allSlots: summarizeAllSlots(gamepads)
                    });
                    this.onGamepadDisconnected({ gamepad: existing }, 'poll-swap', { replacedBy: gp.id });
                    this.onGamepadConnected({ gamepad: gp }, 'poll-swap', gamepads);
                } else {
                    // Existing controller at same index
                    this.controllers[gp.index] = gp;
                    // Ensure reset missing counter since we saw it again
                    this.missingFrames[gp.index] = 0;
                }
            }
        }

        // 1b. Check Activity to switch active controller only when current active is idle
        const currentActiveGp = this.activeGamepadIndex !== null ? gamepads[this.activeGamepadIndex] : null;
        const activeActivity = this.detectActivity(currentActiveGp, { useBaseline: true });

        if (activeActivity.active) {
            this._lastActiveInputTime = Date.now();
            this._candidateAxisFrames = {};
        } else if (this.lockedIndex === null) {
            const now = Date.now();
            for (let i = 0; i < gamepads.length; i++) {
                const gp = gamepads[i];
                if (!gp || gp.index === this.activeGamepadIndex) continue;

                // Never let a Steam Input virtual mirror clone steal active focus from a connected controller
                if (currentActiveGp && this._isValveVirtualMirror(gp, gamepads)) {
                    delete this._candidateAxisFrames[gp.index];
                    continue;
                }

                const activity = this.detectActivity(gp, { useBaseline: true });
                if (!activity.active) {
                    delete this._candidateAxisFrames[gp.index];
                    continue;
                }

                // Ignore stale cached events whose browser timestamp predates the current active pad's last state
                const recentActiveInput =
                    this._lastActiveInputTime !== null && (now - this._lastActiveInputTime) < 500;
                if (
                    recentActiveInput &&
                    gp.timestamp &&
                    currentActiveGp?.timestamp &&
                    gp.timestamp < currentActiveGp.timestamp
                ) {
                    continue;
                }

                // Require sustained deflection if candidate shows axis-only movement after active controller had input
                if (activity.pressedButtons.length === 0 && this._lastActiveInputTime !== null) {
                    const frames = (this._candidateAxisFrames[gp.index] || 0) + 1;
                    this._candidateAxisFrames[gp.index] = frames;
                    if (frames < this.AXIS_SWITCH_HOLD_FRAMES) {
                        continue;
                    }
                }

                const prevIdx = this.activeGamepadIndex;
                const prevGp = prevIdx !== null ? this.controllers[prevIdx] : null;
                this.activeGamepadIndex = gp.index;
                this._pendingActiveReason = 'input-detected';
                this._pendingActiveDetails = {
                    pressedButtons: activity.pressedButtons,
                    activeAxes: activity.activeAxes,
                    prevActiveIndex: prevIdx,
                    prevActiveId: prevGp?.id || null,
                    prevActiveHadInput: activeActivity.active
                };
                this._lastActiveInputTime = now;
                this._candidateAxisFrames = {};
                break;
            }
        }

        // 2. Fallback if active disconnected (prefer physical non-mirror controllers)
        if (this.activeGamepadIndex === null || !this.controllers[this.activeGamepadIndex]) {
            const keys = Object.keys(this.controllers);
            if (keys.length > 0) {
                const preferredKey =
                    keys.find((k) => !this._isValveVirtualMirror(this.controllers[k], gamepads)) ?? keys[0];
                this.activeGamepadIndex = parseInt(preferredKey);
                if (!this._pendingActiveReason) {
                    this._pendingActiveReason = 'disconnect-fallback';
                    this._pendingActiveDetails = {};
                }
            }
        }

        // 3. Emit Activity Change Check
        if (this.activeGamepadIndex !== this.lastActiveGamepadIndex) {
            const newGp = this.controllers[this.activeGamepadIndex];
            if (newGp) {
                console.log("Active Gamepad Switched:", newGp.index);
                const prevGp = this.lastActiveGamepadIndex !== null ? this.controllers[this.lastActiveGamepadIndex] : null;
                logger.log('GAMEPAD', `Active switched -> [${newGp.index}] ${newGp.id}`, {
                    reason: this._pendingActiveReason || 'unknown',
                    previousIndex: this.lastActiveGamepadIndex,
                    previousId: prevGp?.id || this._lastActiveId || null,
                    timeSincePrevActiveInputMs: this._lastActiveInputTime ? (Date.now() - this._lastActiveInputTime) : null,
                    details: this._pendingActiveDetails || null,
                    gamepad: summarizeGamepad(newGp),
                    allSlots: summarizeAllSlots(gamepads)
                });
                this._lastActiveId = newGp.id;
                this.emit('active-change', newGp);
            }
            this._pendingActiveReason = null;
            this._pendingActiveDetails = null;
            this.lastActiveGamepadIndex = this.activeGamepadIndex;
        }

        // 4. Emit FRAME for the Active Controller ONLY
        if (this.activeGamepadIndex !== null && this.controllers[this.activeGamepadIndex]) {
            this.emit('frame', this.controllers[this.activeGamepadIndex]);
        }
    }

    // Simple event emitter
    on(event, callback) {
        if (!this.listeners[event]) this.listeners[event] = [];
        if (this.listeners[event]) {
            this.listeners[event].push(callback);
        }
    }

    emit(event, data) {
        if (this.listeners[event]) {
            this.listeners[event].forEach(callback => callback(data));
        }
    }

    updateLastButtons(input) {
        if (!input || !input.buttons) return;
        this.lastStart = input.buttons.start;
        this.lastSelect = input.buttons.select;
        this.lastButtons = { ...input.buttons };
    }

    lock(index) {
        console.log(`GamepadManager: Locking focus to Controller ${index}`);
        this.lockedIndex = index;
        this.activeGamepadIndex = index; // Force switch immediately
        this._pendingActiveReason = 'locked';
        this._pendingActiveDetails = { lockedIndex: index };
        logger.log('GAMEPAD', `Locked focus to [${index}]`, {
            id: this.controllers[index]?.id || null
        });
    }

    unlock() {
        console.log("GamepadManager: Unlocking focus");
        logger.log('GAMEPAD', `Unlocked focus from [${this.lockedIndex}]`);
        this.lockedIndex = null;
    }

    setDeadzone(val) {
        this.deadzone = val;
    }
}
