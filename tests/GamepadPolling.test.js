/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { GamepadManager } from '../src/input/GamepadManager';
import { InputMapper } from '../src/input/InputMapper';
import { ControllerMappings, CUSTOM_GAMEPAD_MAPPING_KEY, extractVendorProductKey } from '../src/input/ControllerMappings';
import { CalibrationManager } from '../src/ui/CalibrationManager';
import { logger } from '../src/utils/DebugLogger';

function makePad(index, id, { axes = [0, 0, 0, 0], pressedButtons = [], mapping = 'standard', timestamp = 100 } = {}) {
    const buttons = Array.from({ length: 16 }, (_, i) => ({
        pressed: pressedButtons.includes(i),
        value: pressedButtons.includes(i) ? 1 : 0,
    }));
    return {
        index,
        id,
        connected: true,
        mapping,
        timestamp,
        axes,
        buttons,
    };
}

describe('GamepadManager', () => {
    let manager;

    beforeEach(() => {
        logger.clear();
        vi.useFakeTimers();
        // Mock requestAnimationFrame to run immediately
        vi.stubGlobal('requestAnimationFrame', (fn) => setTimeout(fn, 16));
        vi.stubGlobal('cancelAnimationFrame', (id) => clearTimeout(id));
    });

    afterEach(() => {
        if (manager) manager.stopPolling();
        vi.restoreAllMocks();
    });

    it('detects pre-connected controllers on initialization', () => {
        // Mock Browser API with one controller already connected
        const mockGamepad = { index: 0, id: 'Steam Deck', buttons: [], axes: [] };
        navigator.getGamepads = vi.fn().mockReturnValue([mockGamepad]);

        manager = new GamepadManager();

        // Fast forward polling loop
        vi.advanceTimersByTime(50);

        expect(manager.controllers[0]).toBeDefined();
        expect(manager.controllers[0].id).toBe('Steam Deck');
    });

    it('stays connected if only disconnected for a frame', () => {
        const mockGamepad = { index: 0, id: 'Xbox', buttons: [], axes: [] };
        navigator.getGamepads = vi.fn().mockReturnValue([mockGamepad]);

        manager = new GamepadManager();
        vi.advanceTimersByTime(50);
        expect(manager.controllers[0]).toBeDefined();

        // Simulate disconnect (API returns null at index 0)
        navigator.getGamepads = vi.fn().mockReturnValue([null]);

        // Spy on disconnect event
        const onDisconnect = vi.fn();
        manager.on('disconnect', onDisconnect);

        // Must wait longer than DISCONNECT_THRESHOLD
        vi.advanceTimersByTime(16);

        expect(manager.controllers[0]).toBeDefined();
        expect(onDisconnect).not.toHaveBeenCalled();
    });

    it('handles "Ghost" disconnects when API returns null', () => {
        const mockGamepad = { index: 0, id: 'Xbox', buttons: [], axes: [] };
        navigator.getGamepads = vi.fn().mockReturnValue([mockGamepad]);

        manager = new GamepadManager();
        vi.advanceTimersByTime(50);
        expect(manager.controllers[0]).toBeDefined();

        // Simulate disconnect (API returns null at index 0)
        navigator.getGamepads = vi.fn().mockReturnValue([null]);

        // Spy on disconnect event
        const onDisconnect = vi.fn();
        manager.on('disconnect', onDisconnect);

        // Must wait longer than DISCONNECT_THRESHOLD
        vi.advanceTimersByTime(80);

        expect(manager.controllers[0]).toBeUndefined();
        expect(onDisconnect).toHaveBeenCalled();
    });

    it('logs connection, missing-frame recovery, disconnect, swap, and active-change details to DebugLogger', () => {
        const pad0 = makePad(0, '8BitDo Pro 2 (Vendor: 2dc8 Product: 6009)', { axes: [0, 0, 0, 0, -1, -1] });
        const pad1 = makePad(1, 'Xbox Generic Controller', { axes: [0, 0, 0, 0, -1, -1] });
        navigator.getGamepads = vi.fn().mockReturnValue([pad0, null]);

        manager = new GamepadManager();
        vi.advanceTimersByTime(20);

        // Missing for 1 frame then recovered
        navigator.getGamepads = vi.fn().mockReturnValue([null, null]);
        vi.advanceTimersByTime(16);
        navigator.getGamepads = vi.fn().mockReturnValue([pad0, pad1]);
        vi.advanceTimersByTime(16);

        // Idle pad0, active input on pad1 -> switches active to pad1
        const activePad1 = makePad(1, 'Xbox Generic Controller', { axes: [0, 0, 0, 0, -1, -1], pressedButtons: [0] });
        navigator.getGamepads = vi.fn().mockReturnValue([pad0, activePad1]);
        vi.advanceTimersByTime(16);

        expect(manager.activeGamepadIndex).toBe(1);

        // Swap at index 0
        const swappedPad0 = makePad(0, 'Steam Virtual Gamepad', { axes: [0, 0, 0, 0] });
        navigator.getGamepads = vi.fn().mockReturnValue([swappedPad0, pad1]);
        vi.advanceTimersByTime(16);

        const logText = logger.export();
        expect(logText).toContain('Connected [0] 8BitDo Pro 2');
        expect(logText).toContain('Controller [0] missing from poll');
        expect(logText).toContain('Controller [0] recovered after 1 missing frame(s)');
        expect(logText).toContain('Connected [1] Xbox Generic Controller');
        expect(logText).toContain('Active switched -> [1] Xbox Generic Controller');
        expect(logText).toContain('"reason":"input-detected"');
        expect(logText).toContain('"pressedButtons":[0]');
        expect(logText).toContain('Swapped at index 0');
    });

    it('prevents resting extreme axes and simultaneous mirrored input from stealing active controller', () => {
        // Index 0 (Xbox) has resting triggers at +1.0 / -0.85 (would have matched naive > -0.9 check)
        const xboxResting = makePad(0, 'Xbox Generic Controller', { axes: [0, 0, 0, 0, -0.85, 1.0] });
        const eightBitDoActive = makePad(1, '8BitDo Pro Controller', { axes: [0.8, 0, 0, 0] });
        navigator.getGamepads = vi.fn().mockReturnValue([xboxResting, eightBitDoActive]);

        manager = new GamepadManager();
        vi.advanceTimersByTime(20);

        // 8BitDo should become active because Xbox only had static resting extreme axes
        expect(manager.activeGamepadIndex).toBe(1);

        // Next poll: Xbox STILL has static resting axes while 8BitDo goes neutral -> should stay on 8BitDo!
        const eightBitDoIdle = makePad(1, '8BitDo Pro Controller', { axes: [0, 0, 0, 0] });
        navigator.getGamepads = vi.fn().mockReturnValue([xboxResting, eightBitDoIdle]);
        vi.advanceTimersByTime(16);
        expect(manager.activeGamepadIndex).toBe(1);

        // Simultaneous input on both (e.g. Steam Input mirroring): 8BitDo stays active!
        const xboxMirrored = makePad(0, 'Xbox Generic Controller', { axes: [0, 0, 0, 0, -0.85, 1.0], pressedButtons: [0] });
        const eightBitDoPressed = makePad(1, '8BitDo Pro Controller', { axes: [0, 0, 0, 0], pressedButtons: [1] });
        navigator.getGamepads = vi.fn().mockReturnValue([xboxMirrored, eightBitDoPressed]);
        vi.advanceTimersByTime(16);
        expect(manager.activeGamepadIndex).toBe(1);

        // Genuine input on Xbox ONLY while 8BitDo is idle -> switches to Xbox
        navigator.getGamepads = vi.fn().mockReturnValue([xboxMirrored, eightBitDoIdle]);
        vi.advanceTimersByTime(16);
        expect(manager.activeGamepadIndex).toBe(0);
    });

    it('logs resolved controller mapping once per controller change in InputMapper', () => {
        localStorage.clear();
        const mapper = new InputMapper();
        const padExact = makePad(0, '8BitDo Pro 3 (Vendor: 2dc8 Product: 6009)', { mapping: '' });
        mapper.map(padExact);
        mapper.map(padExact);
        mapper.map(padExact);

        const padFallback = makePad(1, '8BitDo Pro 2', { mapping: '' });
        mapper.map(padFallback);

        const mappingLogs = logger.logs.filter((l) => l.message.includes('Mapping resolved'));
        expect(mappingLogs).toHaveLength(2);
        expect(mappingLogs[0].data).toMatchObject({
            matchedKey: '2dc8-6009',
            source: 'vendor-product',
        });
        expect(mappingLogs[1].data).toMatchObject({
            matchedKey: '2dc8-6009',
            source: 'name-fallback',
        });
    });

    it('matches Linux prefix VID-PID for 2dc8-3106 so Start (button 9) works before and after calibration without breaking standard 8BitDo or Xbox pads', () => {
        localStorage.clear();
        document.body.innerHTML = `
            <div id="calibration-modal" style="display:none;"><div class="vis-btn"></div></div>
            <div id="calibration-prompt"></div>
            <button id="cal-skip"></button>
            <button id="cal-cancel"></button>
        `;

        expect(extractVendorProductKey('2dc8-3106-8BitDo Ultimate Wireless / Pro 2 Wired Controller')).toBe('2dc8-3106');
        expect(extractVendorProductKey('28de-11ff-Microsoft X-Box 360 pad 0')).toBe('28de-11ff');
        expect(extractVendorProductKey('8BitDo Pro 3 (Vendor: 2dc8 Product: 6009)')).toBe('2dc8-6009');

        const mapper = new InputMapper();

        // 1. Before calibration: Linux 2dc8-3106 matches 2dc8-3106 preset (start: b9), NOT 2dc8-6009 (start: b11)!
        const eightBitDoStart9 = makePad(1, '2dc8-3106-8BitDo Ultimate Wireless / Pro 2 Wired Controller', {
            mapping: 'standard',
            pressedButtons: [9],
        });
        const mappedBefore = mapper.map(eightBitDoStart9);
        expect(mapper.mappings.getMappingDescription(eightBitDoStart9)).toMatchObject({
            key: '2dc8-3106',
            source: 'vendor-product',
        });
        expect(mappedBefore.buttons.start).toBe(true);

        // 2. Standard 8BitDo without VID-PID stays on browser-standard (start: 9) instead of raw 2dc8-6009 (start: 11)
        const std8BitDo = makePad(2, '8BitDo Pro 2', { mapping: 'standard', pressedButtons: [9] });
        expect(mapper.mappings.getMappingDescription(std8BitDo)).toEqual({
            key: 'default',
            source: 'browser-standard',
        });
        expect(mapper.map(std8BitDo).buttons.start).toBe(true);

        // 3. Even if user manually calibrates a custom Start button (e.g. button 11 or 9) on 2dc8-3106 OR VID-less 8BitDo,
        // CalibrationManager saves under per-controller key and user calibration overrides preset AND name-fallback!
        const fakeMgr = {
            getActiveGamepad: () => eightBitDoStart9,
            lock: vi.fn(),
            unlock: vi.fn(),
        };
        const cal = new CalibrationManager(fakeMgr, mapper, vi.fn());
        cal.calibrationData = {
            buttons: {
                south: 'b0',
                east: 'b1',
                west: 'b2',
                north: 'b3',
                lb: 'b4',
                rb: 'b5',
                lt: 'b6',
                rt: 'b7',
                select: 'b8',
                start: 'b15',
                l3: 'b10',
                r3: 'b11',
                dpad_up: '-a7',
                dpad_down: '+a7',
                dpad_left: '-a6',
                dpad_right: '+a6',
            },
            axes: { lx: 'a0', ly: 'a1', rx: 'a2', ry: 'a3' },
        };
        cal.save();

        const customStartPad = makePad(1, '2dc8-3106-8BitDo Ultimate Wireless / Pro 2 Wired Controller', {
            mapping: 'standard',
            pressedButtons: [15],
        });
        expect(mapper.mappings.getMappingDescription(customStartPad)).toMatchObject({
            key: '2dc8-3106',
            source: 'user-custom',
        });
        const mappedAfter = mapper.map(customStartPad);
        expect(mappedAfter.buttons.start).toBe(true);

        // Xbox pad does NOT get overwritten by 2dc8-3106's calibration!
        const xboxPad = makePad(0, '28de-11ff-Microsoft X-Box 360 pad 0', {
            mapping: 'standard',
            pressedButtons: [9],
        });
        expect(mapper.mappings.getMappingDescription(xboxPad)).toEqual({
            key: 'default',
            source: 'browser-standard',
        });
        expect(mapper.map(xboxPad).buttons.start).toBe(true);

        // Axis-based calibrated D-Pad works too (-a7 -> dpup)
        const dpadAxisPad = makePad(1, '2dc8-3106-8BitDo Ultimate Wireless / Pro 2 Wired Controller', {
            mapping: 'standard',
            axes: [0, 0, 0, 0, 0, 0, 0, -0.9],
        });
        expect(mapper.map(dpadAxisPad).buttons.dpad.up).toBe(true);
    });

    it('blocks Steam Input virtual X-Box 360 mirror clones and stale release tails from stealing active focus from physical 8BitDo', () => {
        const deckPad0 = makePad(0, '28de-11ff-Microsoft X-Box 360 pad 0', { timestamp: 1000 });
        navigator.getGamepads = vi.fn().mockReturnValue([deckPad0]);
        manager = new GamepadManager();
        vi.advanceTimersByTime(20);
        expect(manager.activeGamepadIndex).toBe(0);

        // Physical 8BitDo connects at [1], Steam Input virtual clone spawns 1s later at [2]
        vi.advanceTimersByTime(5000);
        const eightBitDoActive = makePad(1, '2dc8-3106-8BitDo Ultimate Wireless / Pro 2 Wired Controller', {
            axes: [1, 0, 0, 0],
            timestamp: 6000,
        });
        navigator.getGamepads = vi.fn().mockReturnValue([deckPad0, eightBitDoActive]);
        vi.advanceTimersByTime(20);
        expect(manager.activeGamepadIndex).toBe(1);

        vi.advanceTimersByTime(1000);
        const clonePad1 = makePad(2, '28de-11ff-Microsoft X-Box 360 pad 1', { timestamp: 7000 });
        navigator.getGamepads = vi.fn().mockReturnValue([deckPad0, eightBitDoActive, clonePad1]);
        vi.advanceTimersByTime(20);

        // Scenario 1: 8BitDo goes idle, clone [2] has release-tail axis (-0.503) -> MUST NOT switch!
        const eightBitDoIdle = makePad(1, '2dc8-3106-8BitDo Ultimate Wireless / Pro 2 Wired Controller', {
            axes: [0, 0, 0, 0],
            timestamp: 7100,
        });
        const cloneTailAxis = makePad(2, '28de-11ff-Microsoft X-Box 360 pad 1', {
            axes: [-0.503, 0, 0, 0],
            timestamp: 7099,
        });
        navigator.getGamepads = vi.fn().mockReturnValue([deckPad0, eightBitDoIdle, cloneTailAxis]);
        vi.advanceTimersByTime(20);
        expect(manager.activeGamepadIndex).toBe(1);

        // Scenario 2: Even with button 8 pressed on clone [2] after idle gap -> MUST NOT steal from physical 8BitDo [1]!
        vi.advanceTimersByTime(3000);
        const cloneButton8 = makePad(2, '28de-11ff-Microsoft X-Box 360 pad 1', {
            pressedButtons: [8],
            timestamp: 10000,
        });
        navigator.getGamepads = vi.fn().mockReturnValue([deckPad0, eightBitDoIdle, cloneButton8]);
        vi.advanceTimersByTime(20);
        expect(manager.activeGamepadIndex).toBe(1);

        // Scenario 3: Genuine button press on Steam Deck built-in [0] DOES switch cleanly!
        const deckButtonPressed = makePad(0, '28de-11ff-Microsoft X-Box 360 pad 0', {
            pressedButtons: [0],
            timestamp: 10200,
        });
        navigator.getGamepads = vi.fn().mockReturnValue([deckButtonPressed, eightBitDoIdle, clonePad1]);
        vi.advanceTimersByTime(20);
        expect(manager.activeGamepadIndex).toBe(0);
    });
});
