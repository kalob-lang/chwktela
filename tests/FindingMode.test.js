/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BookManager } from '../src/data/BookManager.js';
import { TypingEngine } from '../src/engine/TypingEngine.js';
import { EditorRenderer } from '../src/ui/EditorRenderer.js';
import { FocusManager } from '../src/ui/FocusManager.js';
import { Gutter } from '../src/ui/Gutter.js';
import { SearchMenu } from '../src/ui/SearchMenu.js';
import { FindingMode } from '../src/modes/FindingMode.js';
import { VisualSelectMode } from '../src/modes/VisualSelectMode.js';
import { InputRouter } from '../src/input/InputRouter.js';
import { HelpManager } from '../src/ui/HelpManager.js';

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
            l3: false,
            r3: false,
            dpad: { up: false, down: false, left: false, right: false },
            ...(overrides.buttons || {}),
        },
        mode: {
            leftTrigger: false,
            rightTrigger: false,
            bothTriggers: false,
            ...(overrides.mode || {}),
        },
        sticks: {
            left: { active: false, sector: null, angle: 0 },
            right: { active: false, sector: null, angle: 0 },
            ...(overrides.sticks || {}),
        },
    };
}

describe('SEARCH_MENU and FINDING Modes', () => {
    let bookManager;
    let focusManager;
    let typingEngine;
    let renderer;
    let searchMenu;
    let visualSelectMode;
    let findingMode;
    let mockGamepadManager;
    let notifications;
    let returnToMenuSpy;
    let indicatorsSpy;

    beforeEach(() => {
        document.body.innerHTML = `
            <div class="editor-container">
                <div id="checking-gutter" class="checking-gutter" style="display: none;"></div>
                <div id="finding-gutter" class="finding-gutter checking-gutter" style="display: none;"></div>
                <div id="editor-view" class="custom-editor" tabindex="0"></div>
                <div id="checking-corrections-dropdown" class="checking-corrections-dropdown" style="display: none;"></div>
            </div>
            <div class="bottom-bar" id="bottom-bar">
                <div id="mode-indicator"></div>
                <div id="case-indicator"></div>
                <div id="search-mode-btn" class="settings-trigger search-mode-indicator"><i class="fa-solid fa-magnifying-glass"></i></div>
                <div id="check-mode-btn" class="settings-trigger check-mode-indicator" style="display: none;"></div>
                <div id="export-logs-btn" class="settings-trigger"></div>
                <div id="gamepad-btn" class="settings-trigger"></div>
                <div id="settings-btn" class="settings-trigger"></div>
                <div id="help-btn" class="settings-trigger"></div>
                <div id="book-menu-btn" class="settings-trigger"></div>
            </div>
        `;
        Element.prototype.scrollIntoView = vi.fn();

        bookManager = new BookManager();
        bookManager.saveToStorage = vi.fn();
        bookManager.loadBook({
            '0,0': { x: 0, y: 0, name: 'Part 1', content: 'cat dog cat bird cat', cursor: 0 },
            '1,0': { x: 1, y: 0, name: 'Part 2', content: 'another cat here', cursor: 0 },
            '0,1': { x: 0, y: 1, name: 'Top Part', content: 'top cat first', cursor: 0 },
        }, 'test.htz');
        bookManager.selectPart(0, 0);

        focusManager = new FocusManager();
        typingEngine = new TypingEngine();
        renderer = new EditorRenderer('editor-view', typingEngine, { config: { cursorType: 'BAR', spellcheck: false } });
        searchMenu = new SearchMenu();
        mockGamepadManager = {
            lastStart: false,
            lastSelect: false,
            lastButtons: {},
            getActiveGamepad: () => null,
        };
        visualSelectMode = new VisualSelectMode({
            bookManager,
            renderer,
            historyManager: { push: vi.fn() },
            focusManager,
            typingEngine,
            gamepadManager: mockGamepadManager,
            showNotification: vi.fn(),
        });

        notifications = [];
        returnToMenuSpy = vi.fn((frameInput) => {
            focusManager.setMode('SEARCH_MENU');
            searchMenu.open(frameInput);
        });
        indicatorsSpy = vi.fn();

        findingMode = new FindingMode({
            typingEngine,
            bookManager,
            focusManager,
            gridOverview: { setCursor: vi.fn() },
            overviewMode: { cursor: { x: 0, y: 0 } },
            gamepadManager: mockGamepadManager,
            renderer,
            visualSelectMode,
            showNotification: (msg) => notifications.push(msg),
            onReturnToSearchMenu: returnToMenuSpy,
            onIndicatorsUpdate: indicatorsSpy,
        });
    });

    it('places search-mode-btn before check-mode-btn in Gutter items and visible order', () => {
        const gutter = new Gutter('bottom-bar');
        expect(gutter.items[0]).toBe('search-mode-btn');
        expect(gutter.items[1]).toBe('check-mode-btn');

        expect(gutter.getVisibleItems()).toEqual([
            'search-mode-btn',
            'export-logs-btn',
            'gamepad-btn',
            'settings-btn',
            'help-btn',
            'book-menu-btn',
        ]);

        document.getElementById('check-mode-btn').style.display = 'inline-flex';
        expect(gutter.getVisibleItems()).toEqual([
            'search-mode-btn',
            'check-mode-btn',
            'export-logs-btn',
            'gamepad-btn',
            'settings-btn',
            'help-btn',
            'book-menu-btn',
        ]);
    });

    it('provides Search Part, Search Book, and Done in SearchMenu', () => {
        const onAction = vi.fn();
        const onClose = vi.fn();
        searchMenu.onAction = onAction;
        searchMenu.onClose = onClose;

        expect(searchMenu.options.map((o) => o.key)).toEqual([
            'search_part',
            'search_book',
            'done',
        ]);
        expect(searchMenu.options.map((o) => o.label)).toEqual([
            'Search Part',
            'Search Book',
            'Done',
        ]);

        searchMenu.open();
        expect(searchMenu.isOpen).toBe(true);
        searchMenu.onConfirm(searchMenu.options[0]);
        expect(onAction).toHaveBeenCalledWith('search_part');
        expect(onClose).not.toHaveBeenCalled();

        searchMenu.open();
        searchMenu.onConfirm(searchMenu.options[1]);
        expect(onAction).toHaveBeenCalledWith('search_book');

        searchMenu.open();
        searchMenu.onConfirm(searchMenu.options[2]);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('renders top-left finding gutter without counter until search runs, and shows search field cursor', () => {
        findingMode.enter('part');

        expect(focusManager.mode).toBe('FINDING');
        const gutterEl = document.getElementById('finding-gutter');
        expect(gutterEl.style.display).toBe('flex');
        expect(document.getElementById('finding-scope-part').classList.contains('active')).toBe(true);
        expect(document.getElementById('finding-scope-book').classList.contains('active')).toBe(false);
        expect(document.getElementById('finding-search-field')).toBeTruthy();
        expect(document.getElementById('finding-result-counter')).toBeNull();
    });

    it('types into search field using sticks/D-pad without button shortcuts mutating query', () => {
        let currentFrame = createFrame();
        typingEngine.mapper = { map: () => currentFrame };
        const fakeGamepad = {};

        findingMode.enter('part', createFrame());

        // Simulate release of a held stick sector on Left Stick North -> 'h'
        typingEngine.state.lastInput = createFrame({
            sticks: { left: { active: true, sector: 'NORTH', angle: 0 } },
        });
        typingEngine.lastFrameSticks.left = { active: true, sector: 'NORTH', angle: 0 };
        typingEngine.state.pendingChar = 'h';
        currentFrame = createFrame();
        findingMode.handleInput(currentFrame, fakeGamepad);

        expect(findingMode.query).toBe('h');
        expect(findingMode.queryCursor).toBe(1);

        // Move cursor left inside search field and insert 'a' (Left Trigger + Left Stick South)
        currentFrame = createFrame({ buttons: { dpad: { left: true } } });
        findingMode.handleInput(currentFrame, fakeGamepad);
        expect(findingMode.queryCursor).toBe(0);

        typingEngine.state.lastInput = createFrame({
            mode: { leftTrigger: true },
            sticks: { left: { active: true, sector: 'SOUTH', angle: 180 } },
        });
        typingEngine.lastFrameSticks.left = { active: true, sector: 'SOUTH', angle: 180 };
        typingEngine.state.pendingChar = 'a';
        currentFrame = createFrame();
        findingMode.handleInput(currentFrame, fakeGamepad);

        expect(findingMode.query).toBe('ah');
        expect(findingMode.queryCursor).toBe(1);

        // Pressing A, B, X, LB, RB must NOT insert space/newline/tab into query
        findingMode.query = 'cat';
        findingMode.queryCursor = 3;
        findingMode._syncTypingEngineToQuery();

        // Press B -> searches forward, does not append \n to query
        findingMode.handleInput(createFrame({ buttons: { east: true } }), fakeGamepad);
        expect(findingMode.query).toBe('cat');
        expect(bookManager.getCurrentPart().cursor).toBe(3);

        // Press A -> exits to EDITOR, does not append space to query
        findingMode.handleInput(createFrame({ buttons: { south: true } }), fakeGamepad);
        expect(findingMode.query).toBe('cat');
        expect(focusManager.mode).toBe('EDITOR');
    });

    it('searches forward (B / RB) within current part, updates counter, highlights match, and puts cursor right after match', () => {
        findingMode.query = 'cat';
        findingMode.enter('part');

        // Press B -> jumps to first "cat" (0..3), cursor = 3
        findingMode.handleInput(createFrame({ buttons: { east: true } }));
        expect(bookManager.getCurrentPart().cursor).toBe(3);
        expect(document.getElementById('finding-result-counter').textContent).toBe('1 / 3');
        expect(document.querySelector('#editor-view .search-match-active')?.textContent).toBe('cat');

        // Release B, then press RB -> jumps to second "cat" (8..11), cursor = 11
        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { rb: true } }));
        expect(bookManager.getCurrentPart().cursor).toBe(11);
        expect(document.getElementById('finding-result-counter').textContent).toBe('2 / 3');

        // Release RB, then press B -> jumps to third "cat" (17..20), cursor = 20
        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { east: true } }));
        expect(bookManager.getCurrentPart().cursor).toBe(20);
        expect(document.getElementById('finding-result-counter').textContent).toBe('3 / 3');

        // Press B again -> wraps to first "cat" (0..3), cursor = 3
        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { east: true } }));
        expect(bookManager.getCurrentPart().cursor).toBe(3);
        expect(document.getElementById('finding-result-counter').textContent).toBe('1 / 3');
    });

    it('searches in reverse (X / LB), moving cursor just before previous match and cleanly reversing after forward jumps', () => {
        findingMode.query = 'cat';
        bookManager.setPartCursor(20);
        findingMode.enter('part');

        // Press X from end -> lands before match 3 (17..20), cursor = 17
        findingMode.handleInput(createFrame({ buttons: { west: true } }));
        expect(bookManager.getCurrentPart().cursor).toBe(17);
        expect(document.getElementById('finding-result-counter').textContent).toBe('3 / 3');

        // Press LB -> lands before match 2 (8..11), cursor = 8
        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { lb: true } }));
        expect(bookManager.getCurrentPart().cursor).toBe(8);
        expect(document.getElementById('finding-result-counter').textContent).toBe('2 / 3');

        // Press B after X -> steps forward cleanly to match 3 (17..20), cursor = 20
        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { east: true } }));
        expect(bookManager.getCurrentPart().cursor).toBe(20);
        expect(document.getElementById('finding-result-counter').textContent).toBe('3 / 3');

        // Press X right after B -> steps back to match 2 (8..11), cursor = 8
        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { west: true } }));
        expect(bookManager.getCurrentPart().cursor).toBe(8);
        expect(document.getElementById('finding-result-counter').textContent).toBe('2 / 3');

        // Press X -> match 1 (0..3), cursor = 0
        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { west: true } }));
        expect(bookManager.getCurrentPart().cursor).toBe(0);
        expect(document.getElementById('finding-result-counter').textContent).toBe('1 / 3');

        // Press X at cursor 0 -> wraps to last match (17..20), cursor = 17
        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { west: true } }));
        expect(bookManager.getCurrentPart().cursor).toBe(17);
        expect(document.getElementById('finding-result-counter').textContent).toBe('3 / 3');
    });

    it('searches across the whole book in grid order (y desc, x asc) and updates active part', () => {
        findingMode.query = 'cat';
        bookManager.selectPart(0, 1);
        bookManager.setPartCursor(0);
        findingMode.enter('book');

        // Order: (0,1) [1 match: 4..7] -> (0,0) [3 matches] -> (1,0) [1 match: 8..11], total 5
        findingMode.handleInput(createFrame({ buttons: { east: true } }));
        expect(bookManager.currentPartKey).toBe('0,1');
        expect(bookManager.getCurrentPart().cursor).toBe(7);
        expect(document.getElementById('finding-result-counter').textContent).toBe('1 / 5');

        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { east: true } }));
        expect(bookManager.currentPartKey).toBe('0,0');
        expect(bookManager.getCurrentPart().cursor).toBe(3);
        expect(document.getElementById('finding-result-counter').textContent).toBe('2 / 5');

        // Jump reverse from (0,0) pos 3 -> back to (0,1)
        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { west: true } }));
        expect(bookManager.currentPartKey).toBe('0,1');
        expect(bookManager.getCurrentPart().cursor).toBe(4);
        expect(document.getElementById('finding-result-counter').textContent).toBe('1 / 5');

        // Jump reverse again -> wraps to last book result in (1,0)
        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { west: true } }));
        expect(bookManager.currentPartKey).toBe('1,0');
        expect(bookManager.getCurrentPart().cursor).toBe(8);
        expect(document.getElementById('finding-result-counter').textContent).toBe('5 / 5');
    });

    it('clears search field and counts on Y, persists query across Start/A exits when not cleared', () => {
        findingMode.query = 'bird';
        findingMode.enter('part');

        findingMode.handleInput(createFrame({ buttons: { east: true } }));
        expect(document.getElementById('finding-result-counter').textContent).toBe('1 / 1');
        expect(bookManager.getCurrentPart().cursor).toBe(16);

        // Press Start -> returns to SEARCH_MENU, query still persists on re-enter
        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { start: true } }));
        expect(returnToMenuSpy).toHaveBeenCalledTimes(1);
        expect(focusManager.mode).toBe('SEARCH_MENU');
        expect(document.getElementById('finding-gutter').style.display).toBe('none');

        findingMode.enter('part', createFrame());
        expect(findingMode.query).toBe('bird');

        // Press A -> exits to EDITOR at target location, query still persists
        findingMode.handleInput(createFrame({ buttons: { south: true } }));
        expect(focusManager.mode).toBe('EDITOR');
        expect(bookManager.getCurrentPart().cursor).toBe(16);

        findingMode.enter('book', createFrame());
        expect(findingMode.query).toBe('bird');

        // Run search then press Y -> clears query and counter
        findingMode.handleInput(createFrame({ buttons: { east: true } }));
        expect(document.getElementById('finding-result-counter').textContent).toBe('1 / 1');

        findingMode.handleInput(createFrame());
        findingMode.handleInput(createFrame({ buttons: { north: true } }));
        expect(findingMode.query).toBe('');
        expect(findingMode.queryCursor).toBe(0);
        expect(findingMode.results).toEqual([]);
        expect(findingMode.hasSearched).toBe(false);
        expect(document.getElementById('finding-result-counter')).toBeNull();
    });

    it('replaces search field with Visual Select selected text on entering FINDING mode', () => {
        findingMode.query = 'oldquery';
        bookManager.selectPart(0, 0);
        const part = bookManager.getCurrentPart();

        // Simulate Visual Select selecting "dog" (indices 4..7)
        visualSelectMode.enter(4);
        focusManager.setMode('VISUAL_SELECT');
        bookManager.setPartCursor(7);

        // User opens Gutter -> Search Menu -> Search Part
        focusManager.setMode('GUTTER');
        focusManager.setMode('SEARCH_MENU');
        findingMode.enter('part');

        expect(findingMode.query).toBe('dog');
        expect(findingMode.queryCursor).toBe(3);
        expect(visualSelectMode.anchor).toBeNull();

        // Subsequent return without active visual selection preserves existing query
        findingMode.enter('book');
        expect(findingMode.query).toBe('dog');
    });

    it('renders searchMatch highlight alongside or without spellcheck in EditorRenderer', () => {
        const part = { content: 'hello world', cursor: 11 };
        renderer.render(part, null, false, {
            searchMatch: { from: 6, to: 11 },
        });
        expect(document.querySelector('.search-match-active')?.textContent).toBe('world');

        // Normal render without searchMatch stays untouched
        renderer.render({ content: 'ABC', cursor: 1 });
        expect(document.getElementById('editor-view').innerHTML).toBe('A<span class="cursor cursor-bar"></span>BC');
    });

    it('integrates SEARCH_MENU and FINDING in FocusManager, InputRouter, and HelpManager', () => {
        focusManager.setMode('GUTTER');
        focusManager.setMode('SEARCH_MENU');
        expect(focusManager.previousMode).toBe('GUTTER');

        focusManager.setMode('FINDING');
        focusManager.updateModeIcon('BASE', false, false, false);
        expect(document.getElementById('mode-indicator').innerHTML).toContain('fa-magnifying-glass');

        const mockSearchMenu = { isOpen: false, handleInput: vi.fn(), toggle: vi.fn() };
        const mockFindingMode = { handleInput: vi.fn(), returnToMenu: vi.fn() };
        const localRouter = new InputRouter({
            focusManager,
            gutterMode: { handleInput: vi.fn() },
            overviewMode: { handleInput: vi.fn() },
            editorMode: { handleInput: vi.fn(), switchAdjacentPart: vi.fn(), lastDpad: {} },
            visualSelectMode: { handleInput: vi.fn() },
            renamingMode: { handleInput: vi.fn() },
            findingMode: mockFindingMode,
            settingsManager: { isOpen: false, handleInput: vi.fn(), toggle: vi.fn() },
            gamepadMenu: { isOpen: false, handleInput: vi.fn(), close: vi.fn() },
            bookMenu: { isOpen: false, handleInput: vi.fn(), toggle: vi.fn() },
            searchMenu: mockSearchMenu,
            helpManager: { isOpen: false, handleInput: vi.fn() },
            gridOverview: { setLinkTarget: vi.fn(), syncInputState: vi.fn() },
            gamepadManager: { lastStart: false, lastSelect: false },
        });

        focusManager.mode = 'SEARCH_MENU';
        localRouter.route(createFrame(), {});
        expect(mockSearchMenu.handleInput).toHaveBeenCalledTimes(1);

        focusManager.mode = 'FINDING';
        localRouter.route(createFrame({ buttons: { select: true } }), {});
        expect(focusManager.mode).toBe('FINDING');
        expect(mockFindingMode.handleInput).toHaveBeenCalledTimes(1);

        localRouter.route(createFrame({ buttons: { start: true } }), {});
        expect(mockFindingMode.returnToMenu).toHaveBeenCalledTimes(1);

        const help = new HelpManager(focusManager);
        expect(help.slides.some((s) => s.title === 'Search & Finding')).toBe(true);
    });
});
