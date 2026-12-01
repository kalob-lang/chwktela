/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { GamepadManager } from '../src/input/GamepadManager';
import { InputMapper } from '../src/input/InputMapper';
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
        const mapper = new InputMapper();
        const padExact = makePad(0, '8BitDo Pro 3 (Vendor: 2dc8 Product: 6009)');
        mapper.map(padExact);
        mapper.map(padExact);
        mapper.map(padExact);

        const padFallback = makePad(1, '8BitDo Pro 2');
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
});
