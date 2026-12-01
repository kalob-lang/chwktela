/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { DebugLogger } from '../src/utils/DebugLogger.js';
import { DebugMenu, MAX_ISSUE_URL_LENGTH } from '../src/ui/DebugMenu.js';
import { SettingsManager } from '../src/ui/SettingsManager.js';
import { FocusManager } from '../src/ui/FocusManager.js';
import { InputRouter } from '../src/input/InputRouter.js';
import { Gutter } from '../src/ui/Gutter.js';

function createFrame(overrides = {}) {
    return {
        buttons: {
            south: false,
            east: false,
            west: false,
            north: false,
            lb: false,
            rb: false,
            start: false,
            select: false,
            dpad: { up: false, down: false, left: false, right: false, ...(overrides.dpad || {}) },
            ...overrides,
        },
    };
}

describe('DebugLogger & DebugMenu (DEBUG_MENU)', () => {
    beforeEach(() => {
        document.body.innerHTML = '';
        localStorage.clear();
    });

    it('exports recent devlogs bounded by maxChars while keeping the newest entries', () => {
        const testLogger = new DebugLogger(50);
        for (let i = 0; i < 20; i++) {
            testLogger.log('GAMEPAD', `Event number ${i}`, { seq: i });
        }

        const recent = testLogger.exportRecent({ maxChars: 240, maxEntries: 50 });
        expect(recent).toContain('showing last');
        expect(recent).toContain('Event number 19');
        expect(recent).not.toContain('Event number 0');
        expect(recent.length).toBeLessThanOrEqual(240);
    });

    it('renders DebugMenu with Developer Mode, Copy to Clipboard, Submit issue ticket, and Done', () => {
        const settingsManager = new SettingsManager();
        settingsManager.onUpdate = vi.fn();
        settingsManager.saveSettings = vi.fn();
        const debugMenu = new DebugMenu({ settingsManager });

        expect(debugMenu.options.map((o) => o.key)).toEqual([
            'debug',
            'copy_logs',
            'submit_issue',
            'done',
        ]);
        expect(debugMenu.options.map((o) => o.label)).toEqual([
            'Developer Mode',
            'Copy to Clipboard',
            'Submit issue ticket',
            'Done',
        ]);

        debugMenu.open();
        expect(debugMenu.isOpen).toBe(true);
        const modal = document.getElementById('debug-menu-modal');
        expect(modal).not.toBeNull();
        expect(modal.style.display).toBe('flex');
        expect(modal.textContent).toContain('Developer Mode');
        expect(modal.textContent).toContain('Copy to Clipboard');
        expect(modal.textContent).toContain('Submit issue ticket');

        // Confirm on Developer Mode keeps menu open and toggles settingsManager.config.debug
        expect(settingsManager.config.debug).toBe(true);
        debugMenu.onConfirm(debugMenu.options[0]);
        expect(settingsManager.config.debug).toBe(false);
        expect(settingsManager.onUpdate).toHaveBeenCalledWith(settingsManager.config);
        expect(settingsManager.saveSettings).toHaveBeenCalledTimes(1);
        expect(debugMenu.isOpen).toBe(true);

        // Left/Right D-pad also toggles Developer Mode
        debugMenu.onRight(debugMenu.options[0]);
        expect(settingsManager.config.debug).toBe(true);
        debugMenu.onLeft(debugMenu.options[0]);
        expect(settingsManager.config.debug).toBe(false);
    });

    it('closes DebugMenu and dispatches copy_logs / submit_issue actions', () => {
        const settingsManager = new SettingsManager();
        const debugMenu = new DebugMenu({ settingsManager });
        const onAction = vi.fn();
        const onClose = vi.fn();
        debugMenu.onAction = onAction;
        debugMenu.onClose = onClose;

        debugMenu.open();
        debugMenu.onConfirm(debugMenu.options[1]); // Copy to Clipboard
        expect(debugMenu.isOpen).toBe(false);
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(onAction).toHaveBeenCalledWith('copy_logs');

        debugMenu.open();
        debugMenu.onConfirm(debugMenu.options[2]); // Submit issue ticket
        expect(debugMenu.isOpen).toBe(false);
        expect(onClose).toHaveBeenCalledTimes(2);
        expect(onAction).toHaveBeenCalledWith('submit_issue');
    });

    it('builds a bounded GitHub issue URL containing controller context and recent devlogs', () => {
        const testLogger = new DebugLogger(500);
        for (let i = 0; i < 200; i++) {
            testLogger.log('GAMEPAD', `Connection churn #${i}`, {
                index: i % 2,
                id: i % 2 === 0 ? '8BitDo Pro Controller' : 'Xbox Generic Controller',
            });
        }

        const debugMenu = new DebugMenu();
        const url = debugMenu.buildIssueUrl({
            loggerInstance: testLogger,
            context: {
                activeGamepad: { index: 0, id: 'Xbox Generic Controller', mapping: 'standard' },
                connectedGamepads: [
                    { index: 0, id: 'Xbox Generic Controller', mapping: 'standard' },
                    { index: 1, id: '8BitDo Pro Controller', mapping: 'none' },
                ],
                lockedIndex: null,
                developerMode: true,
                userAgent: 'SteamDeck/Test',
            },
        });

        expect(url.startsWith('https://github.com/kalob-lang/chwktela/issues/new?')).toBe(true);
        expect(url.length).toBeLessThanOrEqual(MAX_ISSUE_URL_LENGTH);

        const parsed = new URL(url);
        const body = parsed.searchParams.get('body');
        expect(body).toContain('Xbox Generic Controller');
        expect(body).toContain('8BitDo Pro Controller');
        expect(body).toContain('SteamDeck/Test');
        expect(body).toContain('Connection churn #199');
        expect(body).toContain('showing last');
    });

    it('integrates DEBUG_MENU mode with FocusManager, InputRouter, and Gutter click delegation', () => {
        document.body.innerHTML = `
            <div class="bottom-bar" id="bottom-bar">
                <div id="search-mode-btn"></div>
                <div id="check-mode-btn" style="display: none;"></div>
                <div id="export-logs-btn"></div>
                <div id="game-menu-btn"></div>
                <div id="gamepad-btn"></div>
                <div id="settings-btn"></div>
                <div id="help-btn"></div>
                <div id="book-menu-btn"></div>
            </div>
        `;

        const focusManager = new FocusManager();
        focusManager.setMode('GUTTER');
        focusManager.setMode('DEBUG_MENU');
        expect(focusManager.previousMode).toBe('GUTTER');

        const mockDebugMenu = {
            isOpen: true,
            handleInput: vi.fn(),
            close: vi.fn(() => {
                focusManager.setMode(focusManager.previousMode || 'EDITOR');
            }),
        };

        const router = new InputRouter({
            focusManager,
            gutterMode: { handleInput: vi.fn() },
            overviewMode: { handleInput: vi.fn() },
            editorMode: { handleInput: vi.fn(), switchAdjacentPart: vi.fn(), lastDpad: {} },
            visualSelectMode: { handleInput: vi.fn() },
            renamingMode: { handleInput: vi.fn() },
            settingsManager: { isOpen: false, handleInput: vi.fn(), toggle: vi.fn() },
            gamepadMenu: { isOpen: false, handleInput: vi.fn(), close: vi.fn() },
            bookMenu: { isOpen: false, handleInput: vi.fn(), toggle: vi.fn() },
            debugMenu: mockDebugMenu,
            helpManager: { isOpen: false, handleInput: vi.fn() },
            gridOverview: { setLinkTarget: vi.fn(), syncInputState: vi.fn() },
            gamepadManager: { lastStart: false, lastSelect: false },
        });

        router.route(createFrame(), {});
        expect(mockDebugMenu.handleInput).toHaveBeenCalledTimes(1);

        router.route(createFrame({ start: true }), {});
        expect(mockDebugMenu.close).toHaveBeenCalledTimes(1);

        // Gutter triggers click on export-logs-btn instead of directly dispatching export event
        const gutter = new Gutter('bottom-bar');
        const exportBtn = document.getElementById('export-logs-btn');
        const clickSpy = vi.fn();
        const exportEventSpy = vi.fn();
        exportBtn.addEventListener('click', clickSpy);
        window.addEventListener('request-export-logs', exportEventSpy);

        const idx = gutter.getVisibleItems().indexOf('export-logs-btn');
        gutter.triggerAction(idx, {});
        expect(clickSpy).toHaveBeenCalledTimes(1);
        expect(exportEventSpy).not.toHaveBeenCalled();

        window.removeEventListener('request-export-logs', exportEventSpy);
    });
});
