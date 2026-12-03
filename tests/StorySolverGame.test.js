/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { generateHamiltonianKnot, generateSnakeCoords, isNeighborCoord } from '../src/games/backbite.js';
import { parseStoryLevel, evaluateBlankState } from '../src/games/storyParser.js';
import { BookManager } from '../src/data/BookManager.js';
import { HistoryManager } from '../src/data/HistoryManager.js';
import { TypingEngine } from '../src/engine/TypingEngine.js';
import { EditorRenderer } from '../src/ui/EditorRenderer.js';
import { FocusManager } from '../src/ui/FocusManager.js';
import { GridOverview } from '../src/ui/GridOverview.js';
import { OverviewMode } from '../src/modes/OverviewMode.js';
import { Gutter } from '../src/ui/Gutter.js';
import { GameMenu } from '../src/ui/GameMenu.js';
import { LevelSubmitModal } from '../src/ui/LevelSubmitModal.js';
import { StoryCompleteModal, formatDuration } from '../src/ui/StoryCompleteModal.js';
import { StorySolverGame, STORY_PROGRESS_STORAGE_KEY } from '../src/games/StorySolverGame.js';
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
            lt: false,
            rt: false,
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

describe('Games Menu & Story Solver', () => {
    let bookManager;
    let historyManager;
    let focusManager;
    let typingEngine;
    let renderer;
    let gridOverview;
    let overviewMode;
    let gameMenu;
    let levelSubmitModal;
    let storyCompleteModal;
    let storySolver;
    let gamepadManager;
    let notifications;
    let indicatorsUpdatedCount;

    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
        Element.prototype.scrollIntoView = vi.fn();

        document.body.innerHTML = `
            <div id="grid-overview"></div>
            <div class="editor-container">
                <div id="editor-view" class="custom-editor" tabindex="0"></div>
            </div>
            <div class="bottom-bar" id="bottom-bar">
                <div id="mode-indicator"></div>
                <div id="case-indicator"></div>
                <div id="search-mode-btn"></div>
                <div id="check-mode-btn" style="display: none;"></div>
                <div id="game-connections-indicator" style="display: none;"></div>
                <div class="header-actions">
                    <div id="export-logs-btn"></div>
                    <div id="game-menu-btn"><i class="fa-brands fa-space-awesome"></i></div>
                    <div id="gamepad-btn"></div>
                    <div id="settings-btn"></div>
                    <div id="help-btn"></div>
                    <div id="book-menu-btn"></div>
                </div>
            </div>
        `;

        notifications = [];
        indicatorsUpdatedCount = 0;

        bookManager = new BookManager();
        bookManager.saveToStorage = vi.fn();
        bookManager.loadBook({
            '0,0': { name: 'User Part', content: 'original user prose', cursor: 0 },
        }, 'user_book.htz');

        historyManager = new HistoryManager(bookManager);
        focusManager = new FocusManager();
        typingEngine = new TypingEngine();
        renderer = new EditorRenderer('editor-view', typingEngine, {
            config: { cursorType: 'BAR', spellcheck: false },
        });
        gridOverview = new GridOverview('grid-overview', bookManager, historyManager, null, { config: { spellcheck: false } });
        overviewMode = new OverviewMode({
            gridOverview,
            bookManager,
            historyManager,
            focusManager,
        });

        gamepadManager = {
            lastStart: false,
            lastSelect: false,
            lastButtons: null,
            getActiveGamepad: () => null,
        };

        gameMenu = new GameMenu();
        levelSubmitModal = new LevelSubmitModal();
        storyCompleteModal = new StoryCompleteModal();

        storySolver = new StorySolverGame({
            typingEngine,
            bookManager,
            focusManager,
            gridOverview,
            overviewMode,
            gamepadManager,
            renderer,
            spellChecker: null,
            visualizer: { update: vi.fn() },
            gameMenu,
            levelSubmitModal,
            storyCompleteModal,
            showNotification: (msg) => notifications.push(msg),
            onIndicatorsUpdate: () => { indicatorsUpdatedCount++; },
            victoryModalDelayMs: 0,
        });

        overviewMode.storySolver = storySolver;
        gridOverview.setGameDependencies(storySolver);
        bookManager.onMutation = () => storySolver.saveBrowserMutations();
    });

    it('generates valid gapless Hamiltonian knots via Backbite for prime counts (7, 11, 13) in ortho and diagonal modes', () => {
        for (const n of [1, 2, 5, 7, 11, 13]) {
            const baseSnake = generateSnakeCoords(n);
            const expectedSet = new Set(baseSnake.map((c) => `${c.x},${c.y}`));
            expect(baseSnake).toHaveLength(n);
            expect(expectedSet.size).toBe(n);

            const orthoPath = generateHamiltonianKnot(n, { allowDiagonal: false });
            expect(orthoPath).toHaveLength(n);
            expect(new Set(orthoPath.map((c) => `${c.x},${c.y}`))).toEqual(expectedSet);
            for (let i = 0; i < orthoPath.length - 1; i++) {
                expect(isNeighborCoord(orthoPath[i], orthoPath[i + 1], false)).toBe(true);
            }

            const diagPath = generateHamiltonianKnot(n, { allowDiagonal: true });
            expect(diagPath).toHaveLength(n);
            expect(new Set(diagPath.map((c) => `${c.x},${c.y}`))).toEqual(expectedSet);
            for (let i = 0; i < diagPath.length - 1; i++) {
                expect(isNeighborCoord(diagPath[i], diagPath[i + 1], true)).toBe(true);
            }
        }
    });

    it('parses triple-dash story syntax with title on line 1 and [answer|clue] blanks', () => {
        const raw = [
            'First Scene',
            'Start with [me|I] here.',
            '---',
            'Second Scene',
            'Meet [le|he] and [ki|with] friend.',
        ].join('\n');

        const parsed = parseStoryLevel(raw);
        expect(parsed.parts).toHaveLength(2);
        expect(parsed.parts[0].title).toBe('First Scene');
        expect(parsed.parts[0].blankCount).toBe(1);
        expect(parsed.parts[0].segments[1]).toEqual({
            type: 'blank',
            blankIndex: 0,
            answer: 'me',
            clue: 'I',
        });
        expect(parsed.parts[1].title).toBe('Second Scene');
        expect(parsed.parts[1].blankCount).toBe(2);

        expect(evaluateBlankState({ entered: '', answer: 'me' })).toEqual({ valid: false, status: 'empty' });
        expect(evaluateBlankState({ entered: 'me', answer: 'me' })).toEqual({ valid: true, status: 'correct' });
        expect(evaluateBlankState({ entered: 'wrong', answer: 'me' })).toEqual({ valid: false, status: 'incorrect' });
    });

    it('places game-menu-btn to the left of gamepad-btn in Gutter and exposes Story Solver menu toggles', () => {
        const gutter = new Gutter('bottom-bar');
        const visible = gutter.getVisibleItems();
        const gameIdx = visible.indexOf('game-menu-btn');
        const gpIdx = visible.indexOf('gamepad-btn');
        expect(gameIdx).toBeGreaterThanOrEqual(0);
        expect(gpIdx).toBe(gameIdx + 1);

        expect(gameMenu.options.map((o) => o.key)).toEqual([
            'connections',
            'difficulty',
            'blanks',
            'writingSystem',
            'story_solver',
            'captain_crawl',
            'done',
        ]);
        expect(gameMenu.options[3]).toMatchObject({
            key: 'writingSystem',
            label: 'Writing System',
            type: 'select',
        });
        expect(gameMenu.options[3].values).toEqual(['Latin', 'Abugida']);
        expect(gameMenu.options[4].label).toBe('Play Story Solver');
        expect(gameMenu.options[5].label).toBe('Play Captain Crawl');

        gameMenu.open();
        // Cycle Connections toggle right -> Orthogonal & Diagonal
        gameMenu.onRight(gameMenu.options[0]);
        expect(gameMenu.config.connections).toBe('Orthogonal & Diagonal');

        // Cycle Difficulty toggle right -> Medium -> Hard
        gameMenu.onRight(gameMenu.options[1]);
        expect(gameMenu.config.difficulty).toBe('Medium');
        gameMenu.onRight(gameMenu.options[1]);
        expect(gameMenu.config.difficulty).toBe('Hard');

        // Cycle Blanks toggle right -> Clue -> Empty
        gameMenu.onRight(gameMenu.options[2]);
        expect(gameMenu.config.blanks).toBe('Clue');
        gameMenu.onRight(gameMenu.options[2]);
        expect(gameMenu.config.blanks).toBe('Empty');

        // Cycle Writing System toggle right -> Abugida -> Latin, persisted to localStorage
        expect(gameMenu.config.writingSystem).toBe('Latin');
        gameMenu.onRight(gameMenu.options[3]);
        expect(gameMenu.config.writingSystem).toBe('Abugida');
        const reloadedMenu = new GameMenu();
        expect(reloadedMenu.config.writingSystem).toBe('Abugida');
        expect(reloadedMenu.config.difficulty).toBe('Hard');
        gameMenu.onRight(gameMenu.options[3]);
        expect(gameMenu.config.writingSystem).toBe('Latin');

        // When playing a level, button switches to "Exit Level"
        gameMenu.setGameState({ isActive: true, isPlaying: true, gameType: 'story_solver' });
        expect(gameMenu.options[4]).toMatchObject({ key: 'exit_level', label: 'Exit Level' });
        expect(gameMenu.options[5]).toMatchObject({ key: 'exit_game', label: 'Exit Story Solver' });
    });

    it('supports Level Browser authoring on empty cells, Hold-X editing, GitHub submission URLs, and ortho/diagonal badges', () => {
        storySolver.enterLevelBrowser({ connections: 'Orthogonal Only', blanks: 'Clue' });
        expect(storySolver.phase).toBe('browser');
        expect(focusManager.mode).toBe('OVERVIEW');

        // Original user book must stay preserved in savedUserBook
        expect(storySolver.savedUserBook.book['0,0'].content).toBe('original user prose');

        // Pressing A on an empty cell (5,5) creates it and enters standard EDITOR mode to write a level
        storySolver.handleOverviewSouthInBrowser(5, 5);
        expect(storySolver.phase).toBe('authoring');
        expect(focusManager.mode).toBe('EDITOR');
        bookManager.setCurrentPartContent('Part One\nHi [me|I]\n---\nPart Two\nBye.');
        storySolver.handleAuthoringModeReturnToOverview();
        expect(storySolver.phase).toBe('browser');

        // Holding X (> 1000ms) on existing part (0,0) in OVERVIEW opens EDITOR instead of deleting
        overviewMode.setCursor(0, 0);
        overviewMode.handleInput(createFrame()); // sync initial buttons
        const nowSpy = vi.spyOn(Date, 'now');
        nowSpy.mockReturnValue(1000);
        overviewMode.handleInput(createFrame({ buttons: { west: true } }));
        nowSpy.mockReturnValue(2200);
        overviewMode.handleInput(createFrame({ buttons: { west: true } }));
        nowSpy.mockRestore();

        expect(storySolver.phase).toBe('authoring');
        expect(focusManager.mode).toBe('EDITOR');
        expect(bookManager.getPart(0, 0)).toBeTruthy();
        storySolver.handleAuthoringModeReturnToOverview();

        // Press B on (5,5) -> opens LevelSubmitModal, then Cancel with held A button returns to OVERVIEW without playing level
        const router = new InputRouter({
            focusManager,
            gutterMode: { handleInput: vi.fn() },
            overviewMode,
            editorMode: { handleInput: vi.fn(), switchAdjacentPart: vi.fn(), lastDpad: {} },
            visualSelectMode: { handleInput: vi.fn() },
            renamingMode: { handleInput: vi.fn() },
            gameMenu,
            storySolver,
            settingsManager: { isOpen: false, handleInput: vi.fn(), toggle: vi.fn() },
            gamepadMenu: { isOpen: false, handleInput: vi.fn(), close: vi.fn() },
            bookMenu: { isOpen: false, handleInput: vi.fn(), toggle: vi.fn() },
            helpManager: { isOpen: false, handleInput: vi.fn() },
            gridOverview,
            gamepadManager,
        });
        levelSubmitModal.onClose = (lastInput = null) => {
            if (focusManager.mode === 'GAME_MODAL') {
                storySolver._syncOverviewInput(lastInput);
                focusManager.setMode('OVERVIEW');
            }
        };

        focusManager.setMode('OVERVIEW');
        overviewMode.setCursor(5, 5);
        storySolver.openSubmitModal(5, 5);
        expect(focusManager.mode).toBe('GAME_MODAL');
        expect(levelSubmitModal.isOpen).toBe(true);
        const issueUrl = levelSubmitModal.buildIssueUrl();
        const prUrl = levelSubmitModal.buildPrUrl();
        expect(issueUrl).toContain('https://github.com/kalob-lang/chwktela/issues/new?');
        expect(issueUrl).toContain(encodeURIComponent('[Story Solver Level]'));
        expect(prUrl).toBe('https://github.com/kalob-lang/chwktela/edit/main/src/games/gameLevels.json');

        levelSubmitModal.debounceCounter = 0;
        levelSubmitModal.selectedIndex = 3; // Cancel button
        router.route(createFrame({ buttons: { south: true } }), {});
        expect(focusManager.mode).toBe('OVERVIEW');
        expect(storySolver.phase).toBe('browser');
        // Next frame with A still held must NOT play the level
        router.route(createFrame({ buttons: { south: true } }), {});
        expect(storySolver.phase).toBe('browser');
        expect(focusManager.mode).toBe('OVERVIEW');

        // Ortho badge -> silver fa-plus, then Diagonal badge -> replaces with gold fa-asterisk
        localStorage.setItem(STORY_PROGRESS_STORAGE_KEY, JSON.stringify({
            '0,0': { ortho: true, diagonal: false },
            '1,0': { ortho: true, diagonal: true },
        }));
        storySolver.progress = storySolver._loadProgress();
        overviewMode.setCursor(0, 0);
        gridOverview.activate();

        const cells = Array.from(document.querySelectorAll('#grid-world .grid-part'));
        expect(cells.some((c) => c.querySelector('.grid-game-badge-silver .fa-plus'))).toBe(true);
        const goldCell = cells.find((c) => c.querySelector('.grid-game-badge-gold .fa-asterisk'));
        expect(goldCell).toBeTruthy();
        expect(goldCell.querySelector('.grid-game-badge-silver')).toBeNull();

        // Exiting game restores normal user book cleanly
        storySolver.exitGame();
        expect(storySolver.phase).toBe('inactive');
        expect(bookManager.getPart(0, 0).content).toBe('original user prose');
        expect(bookManager.bookName).toBe('user book');
    });

    it('plays through a knotted level: D-Pad slot jumps, blank ghost modes, adjacency rules, SVG flow lines, mistakes, and victory modal', () => {
        // Seed a custom 3-part puzzle level at (4,4)
        storySolver.customLevels['4,4'] = {
            name: 'Mini Trial',
            cursor: 0,
            content: [
                'Start',
                'Say [me|1sg] now.',
                '---',
                'Middle',
                'See [in|inside].',
                '---',
                'End',
                'Go [lo|towards] home.',
            ].join('\n'),
        };
        storySolver.enterLevelBrowser({ connections: 'Orthogonal Only', blanks: 'Clue' });
        expect(storySolver.startLevel('4,4')).toBe(true);

        const coords = storySolver.playState.storyCoords;
        expect(coords).toHaveLength(3);
        const [c0, c1, c2] = coords;
        const k0 = `${c0.x},${c0.y}`;
        const k1 = `${c1.x},${c1.y}`;
        const k2 = `${c2.x},${c2.y}`;

        // Level Player OVERVIEW blocks delete (Hold X), rename (Y), and empty cell creation (A on empty)
        overviewMode.setCursor(99, 99);
        overviewMode.handleInput(createFrame());
        overviewMode.handleInput(createFrame({ buttons: { south: true } }));
        expect(bookManager.getPart(99, 99)).toBeUndefined();

        overviewMode.setCursor(c0.x, c0.y);
        const nowSpy = vi.spyOn(Date, 'now');
        nowSpy.mockReturnValue(1000);
        overviewMode.handleInput(createFrame({ buttons: { west: true } }));
        nowSpy.mockReturnValue(2500);
        overviewMode.handleInput(createFrame({ buttons: { west: true } }));
        nowSpy.mockRestore();
        expect(bookManager.getPart(c0.x, c0.y)).toBeTruthy();

        const renameSpy = vi.fn();
        window.addEventListener('request-rename', renameSpy);
        overviewMode.handleInput(createFrame({ buttons: { north: true } }));
        overviewMode.handleInput(createFrame({ buttons: { north: false } }));
        expect(renameSpy).not.toHaveBeenCalled();
        window.removeEventListener('request-rename', renameSpy);

        // Verify initial status: 0 correct connections (red), 3 empty blanks
        expect(storySolver.getConnectionsStatus().colorState).toBe('red');
        expect(storySolver.countTotalBlankErrors()).toBe(3);

        // Enter Middle Part (c1) in EDITOR mode
        bookManager.selectPart(c1.x, c1.y);
        focusManager.setMode('EDITOR');
        storySolver.resetEditorState();
        storySolver.renderActivePart();

        const ps1 = storySolver.partStates.get(k1);
        // Middle part has [citation_arriving, blank('in'), citation_leaving]
        expect(ps1.slots.map((s) => s.kind)).toEqual(['citation_arriving', 'blank', 'citation_leaving']);
        // First & last parts omit missing citation
        expect(storySolver.partStates.get(k0).slots.map((s) => s.kind)).toEqual(['blank', 'citation_leaving']);
        expect(storySolver.partStates.get(k2).slots.map((s) => s.kind)).toEqual(['citation_arriving', 'blank']);

        // Cannot type on citation slot (slot 0)
        storySolver.handleEditorInput(createFrame(), null); // sync lastButtons
        typingEngine.state.pendingChar = 'x';
        typingEngine.lastFrameSticks.left = { active: true, sector: 'NORTH', angle: 0 };
        storySolver.handleEditorInput(createFrame({ buttons: { south: true } }), {});
        expect(ps1.slots[0].cite).toBeNull();

        // Jump Down/Right to blank 1 -> renders clue ghost text ('inside') in Clue mode
        storySolver.handleEditorInput(createFrame({ buttons: { dpad: { down: true } } }), null);
        expect(ps1.activeSlotIndex).toBe(1);
        expect(document.querySelector('#editor-view .game-blank .game-ghost')?.textContent).toBe('inside');

        // Verify blank ghost toggles (Answer & Empty)
        storySolver.setSettings({ blanks: 'Answer' });
        expect(document.querySelector('#editor-view .game-blank .game-ghost')?.textContent).toBe('in');
        storySolver.setSettings({ blanks: 'Empty' });
        expect(document.querySelector('#editor-view .game-blank .game-ghost')).toBeNull();
        expect(document.querySelector('#editor-view .game-blank-active .cursor')).toBeTruthy();

        // Enter wrong text 'bad', then D-pad Down -> increments blankErrors by 1 when leaving blank wrong
        ps1.slots[1].entered = 'bad';
        ps1.blankCursor = 3;
        storySolver.handleEditorInput(createFrame(), null); // release dpad
        storySolver.handleEditorInput(createFrame({ buttons: { dpad: { down: true } } }), null);
        expect(ps1.activeSlotIndex).toBe(2); // citation_leaving
        expect(storySolver.playState.mistakes.blankErrors).toBe(1);

        // D-pad Up back to blank, fix to 'in', check blank error count drops to 2
        storySolver.handleEditorInput(createFrame(), null);
        storySolver.handleEditorInput(createFrame({ buttons: { dpad: { up: true } } }), null);
        expect(ps1.activeSlotIndex).toBe(1);
        ps1.slots[1].entered = 'in';
        storySolver._syncBookPartContent(k1);
        expect(storySolver.countTotalBlankErrors()).toBe(2);

        // Select from citation_arriving slot prepares pendingCitationSlot
        storySolver.handleEditorInput(createFrame(), null);
        storySolver.handleEditorInput(createFrame({ buttons: { dpad: { up: true } } }), null);
        expect(ps1.activeSlotIndex).toBe(0);
        storySolver.prepareOverviewFromEditor();
        expect(storySolver.pendingCitationSlot).toEqual({ partKey: k1, slotType: 'citation_arriving' });

        // Out-of-range / non-orthogonal citation check (if any non-neighbor or self is passed, blocked!)
        expect(storySolver.handleCitationInsert(c1.x, c1.y)).toBe(false);

        // Wrong neighbor citation (c2 instead of c0 for arriving of c1) -> allowed if adjacent, adds mistake!
        if (isNeighborCoord(c1, c2, false)) {
            expect(storySolver.handleCitationInsert(c2.x, c2.y)).toBe(true);
            expect(storySolver.playState.mistakes.badCitations).toBe(1);

            // Renders glowing blue line regardless of wrongness!
            gridOverview.activate();
            expect(document.querySelectorAll('#grid-world svg.story-connections-svg .story-connection-line')).toHaveLength(1);
            expect(document.querySelectorAll('#grid-world svg.story-connections-svg .story-connection-pulse')).toHaveLength(1);
        }

        // Fix arriving of c1 -> c0: automatically syncs c0's citation_leaving -> c1 (both sides linked -> 2/4 correct -> yellow)
        bookManager.selectPart(c1.x, c1.y);
        storySolver.pendingCitationSlot = { partKey: k1, slotType: 'citation_arriving' };
        expect(storySolver.handleCitationInsert(c0.x, c0.y)).toBe(true);

        const c0Leaving = storySolver.partStates.get(k0).slots.find((s) => s.kind === 'citation_leaving');
        expect(c0Leaving.cite).toEqual({ x: c1.x, y: c1.y });
        const connMid = storySolver.getConnectionsStatus();
        expect(connMid.correctCount).toBe(2);
        expect(connMid.totalCount).toBe(4);
        expect(connMid.colorState).toBe('yellow');

        // Verify selected citation pill with BAR cursor does NOT shrink with cursor-bar class on the pill itself
        bookManager.selectPart(c1.x, c1.y);
        focusManager.setMode('EDITOR');
        storySolver.partStates.get(k1).activeSlotIndex = 0; // citation_arriving (now filled with c0)
        storySolver.resetEditorState();
        storySolver.renderActivePart();
        const citePill = document.querySelector('#editor-view .game-cite-slot.game-cite-active');
        expect(citePill).toBeTruthy();
        expect(citePill.classList.contains('cursor-bar')).toBe(false);
        expect(document.querySelector('#editor-view .game-cite-row .cursor-bar')).toBeTruthy();

        // Deleting/backspacing citation on c1.arriving automatically deletes c0.leaving too!
        storySolver.handleEditorInput(createFrame(), null);
        storySolver.handleEditorInput(createFrame({ buttons: { lb: true } }), null);
        expect(storySolver.partStates.get(k1).slots[0].cite).toBeNull();
        expect(c0Leaving.cite).toBeNull();
        expect(storySolver.getConnectionsStatus().correctCount).toBe(0);
        expect(storySolver.getConnectionsStatus().colorState).toBe('red');

        // Also deleting from leaving via X clears reciprocal arriving too
        bookManager.selectPart(c0.x, c0.y);
        storySolver.pendingCitationSlot = { partKey: k0, slotType: 'citation_leaving' };
        storySolver.handleCitationInsert(c1.x, c1.y);
        expect(storySolver.partStates.get(k1).slots[0].cite).toEqual({ x: c0.x, y: c0.y });
        bookManager.selectPart(c0.x, c0.y);
        storySolver.partStates.get(k0).activeSlotIndex = 1; // leaving
        storySolver.resetEditorState();
        storySolver.handleEditorInput(createFrame(), null);
        storySolver.handleEditorInput(createFrame({ buttons: { west: true } }), null);
        expect(c0Leaving.cite).toBeNull();
        expect(storySolver.partStates.get(k1).slots[0].cite).toBeNull();

        // Fill remaining blanks & connect once per link (c0->c1 and c1->c2) to complete the entire puzzle
        storySolver.partStates.get(k0).slots[0].entered = 'me';
        storySolver.partStates.get(k2).slots[1].entered = 'lo';

        bookManager.selectPart(c0.x, c0.y);
        storySolver.pendingCitationSlot = { partKey: k0, slotType: 'citation_leaving' };
        storySolver.handleCitationInsert(c1.x, c1.y);

        bookManager.selectPart(c1.x, c1.y);
        storySolver.pendingCitationSlot = { partKey: k1, slotType: 'citation_leaving' };
        storySolver.handleCitationInsert(c2.x, c2.y);

        // Completion must immediately trigger Overview zoom-out + green connections + spark + StoryCompleteModal
        expect(storySolver.playState.completed).toBe(true);
        expect(storySolver.getConnectionsStatus().colorState).toBe('green');
        expect(storySolver.countTotalBlankErrors()).toBe(0);
        expect(storyCompleteModal.isOpen).toBe(true);
        expect(focusManager.mode).toBe('GAME_MODAL');
        expect(storyCompleteModal.summary.blankErrors).toBe(1);
        expect(document.querySelectorAll('#grid-world svg.story-connections-svg .story-connection-spark').length).toBeGreaterThan(0);

        // Ortho win recorded silver badge
        expect(storySolver.getLevelProgress('4,4')).toEqual({ ortho: true, diagonal: false });

        // Format duration check
        expect(formatDuration(74000)).toBe('1:14');

        // Re-solve same level in Orthogonal & Diagonal mode -> upgrades badge to gold diagonal
        storySolver.startLevel('4,4', { connections: 'Orthogonal & Diagonal', blanks: 'Answer' });
        const dCoords = storySolver.playState.storyCoords;
        const dk = dCoords.map((c) => `${c.x},${c.y}`);
        storySolver.partStates.get(dk[0]).slots[0].entered = 'me';
        storySolver.partStates.get(dk[1]).slots[1].entered = 'in';
        storySolver.partStates.get(dk[2]).slots[1].entered = 'lo';

        bookManager.selectPart(dCoords[0].x, dCoords[0].y);
        storySolver.pendingCitationSlot = { partKey: dk[0], slotType: 'citation_leaving' };
        storySolver.handleCitationInsert(dCoords[1].x, dCoords[1].y);

        bookManager.selectPart(dCoords[1].x, dCoords[1].y);
        storySolver.pendingCitationSlot = { partKey: dk[1], slotType: 'citation_leaving' };
        storySolver.handleCitationInsert(dCoords[2].x, dCoords[2].y);

        expect(storySolver.getLevelProgress('4,4')).toEqual({ ortho: true, diagonal: true });
        storyCompleteModal.close(false);
        storySolver.enterLevelBrowser();
        overviewMode.setCursor(4, 4);
        gridOverview.activate();
        const level44Cell = Array.from(document.querySelectorAll('#grid-world .grid-part'))
            .find((el) => el.querySelector('.grid-part-name')?.textContent === 'Mini Trial');
        expect(level44Cell.querySelector('.grid-game-badge-gold .fa-asterisk')).toBeTruthy();
        expect(level44Cell.querySelector('.grid-game-badge-silver')).toBeNull();
    });

    it('supports InputRouter GAME_MENU / GAME_MODAL routing, Select + D-Pad adjacent switch, Y+B cite follow, and Help slide', () => {
        const mockGameMenu = { isOpen: false, handleInput: vi.fn(), toggle: vi.fn(() => focusManager.setMode('GUTTER')) };
        const switchSpy = vi.spyOn(storySolver, 'switchAdjacentPart');
        const editorSpy = vi.spyOn(storySolver, 'handleEditorInput');

        const router = new InputRouter({
            focusManager,
            gutterMode: { handleInput: vi.fn() },
            overviewMode,
            editorMode: { handleInput: vi.fn(), switchAdjacentPart: vi.fn(), lastDpad: {} },
            visualSelectMode: { handleInput: vi.fn() },
            renamingMode: { handleInput: vi.fn() },
            gameMenu: mockGameMenu,
            storySolver,
            settingsManager: { isOpen: false, handleInput: vi.fn(), toggle: vi.fn() },
            gamepadMenu: { isOpen: false, handleInput: vi.fn(), close: vi.fn() },
            bookMenu: { isOpen: false, handleInput: vi.fn(), toggle: vi.fn() },
            helpManager: { isOpen: false, handleInput: vi.fn() },
            gridOverview,
            gamepadManager,
        });

        focusManager.mode = 'GAME_MENU';
        router.route(createFrame(), {});
        expect(mockGameMenu.handleInput).toHaveBeenCalledTimes(1);

        // Start a level, enter EDITOR, test Select + D-Pad and Y+B citation follow
        storySolver.enterLevelBrowser({ connections: 'Orthogonal & Diagonal', blanks: 'Answer' });
        storySolver.startLevel('0,0');
        const [c0, c1] = storySolver.playState.storyCoords;
        const k0 = `${c0.x},${c0.y}`;
        storySolver.partStates.get(k0).slots[storySolver.partStates.get(k0).slots.length - 1].cite = { x: c1.x, y: c1.y };

        bookManager.selectPart(c0.x, c0.y);
        focusManager.setMode('EDITOR');
        storySolver.resetEditorState();

        // Select + D-Pad delegates to storySolver.switchAdjacentPart
        const dx = c1.x - c0.x;
        const dy = c1.y - c0.y;
        const dpadDir = dx === 1 ? 'right' : (dx === -1 ? 'left' : (dy === 1 ? 'up' : 'down'));
        router.route(createFrame({ buttons: { select: true } }), {});
        router.route(createFrame({ buttons: { select: true, dpad: { [dpadDir]: true } } }), {});
        if (Math.abs(dx) + Math.abs(dy) === 1) {
            expect(switchSpy).toHaveBeenCalledWith(dx, dy);
        } else {
            expect(switchSpy).toHaveBeenCalled();
        }
        router.route(createFrame({ buttons: { select: false } }), {});

        // Y + B on a set citation slot follows citation to OVERVIEW
        bookManager.selectPart(c0.x, c0.y);
        storySolver.resetEditorState();
        const ps0 = storySolver.partStates.get(k0);
        ps0.activeSlotIndex = ps0.slots.length - 1; // leaving citation
        gamepadManager.lastButtons = { north: true, east: false };
        router.route(createFrame({ buttons: { north: true, east: true } }), {});
        expect(editorSpy).toHaveBeenCalled();
        expect(focusManager.mode).toBe('OVERVIEW');
        expect(gridOverview.linkTarget).toEqual({ x: c1.x, y: c1.y });

        const help = new HelpManager(focusManager);
        expect(help.slides.some((s) => s.title === 'Games: Story Solver & Captain Crawl')).toBe(true);
    });

    it('loads gameLevelsAbugida.json for Abugida Writing System, validates all two-blank parts, isolates per-script data, and restores user script on exit', () => {
        // User's personal book is in Latin / Courier New
        expect(bookManager.metadata.writingSystem).toBe('Latin');
        expect(typingEngine.currentMappingName).toBe('Latin');

        storySolver.enterLevelBrowser({ connections: 'Orthogonal Only', blanks: 'Answer', writingSystem: 'Abugida' });
        expect(bookManager.metadata.writingSystem).toBe('Abugida');
        expect(bookManager.metadata.font).toBe('Gentium Plus');
        expect(typingEngine.currentMappingName).toBe('Abugida');
        expect(document.documentElement.style.getPropertyValue('--app-font')).toBe('Gentium Plus');
        expect(bookManager.getPart(0, 0).name).toBe('⟨\u2009q́ɽɜ̱ q̇ɽƞ̀ƨ́ɜ\u2009⟩');

        // Submit URLs in Abugida browser target gameLevelsAbugida.json
        storySolver.openSubmitModal(0, 0);
        expect(levelSubmitModal.buildPrUrl()).toBe(
            'https://github.com/kalob-lang/chwktela/edit/main/src/games/gameLevelsAbugida.json'
        );
        expect(decodeURIComponent(levelSubmitModal.buildIssueUrl())).toContain('gameLevelsAbugida.json');
        levelSubmitModal.close(false);

        const countBeforeStart = indicatorsUpdatedCount;

        // Play Abugida Level 0,0
        expect(storySolver.startLevel('0,0')).toBe(true);
        // Even though mode stayed OVERVIEW, onIndicatorsUpdate must fire so gutter status updates immediately
        expect(indicatorsUpdatedCount).toBeGreaterThan(countBeforeStart);
        expect(bookManager.metadata.writingSystem).toBe('Abugida');
        expect(typingEngine.currentMappingName).toBe('Abugida');

        const p0Key = `${storySolver.playState.storyCoords[0].x},${storySolver.playState.storyCoords[0].y}`;
        const p1Key = `${storySolver.playState.storyCoords[1].x},${storySolver.playState.storyCoords[1].y}`;
        const p2Key = `${storySolver.playState.storyCoords[2].x},${storySolver.playState.storyCoords[2].y}`;
        const p3Key = `${storySolver.playState.storyCoords[3].x},${storySolver.playState.storyCoords[3].y}`;
        const p4Key = `${storySolver.playState.storyCoords[4].x},${storySolver.playState.storyCoords[4].y}`;

        // Verify ghost hints render in Abugida
        const p0Render = storySolver.getEditorRenderOptions(p0Key);
        const p0Blank0 = p0Render.gamePartView.segments.find((s) => s.type === 'blank' && s.blankIndex === 0);
        const p0Blank1 = p0Render.gamePartView.segments.find((s) => s.type === 'blank' && s.blankIndex === 1);
        expect(p0Blank0.ghostText).toBe('q\u0301'); // me in Abugida
        expect(p0Blank1.ghostText).toBe('ı\u0302ƞ'); // in in Abugida

        // Typing exact Abugida answers (including U+0331 macron below on 'svbho' and 'ojh') must register valid for EVERY blank
        storySolver.partStates.get(p0Key).slots[0].entered = 'q\u0301'; // me
        storySolver.partStates.get(p0Key).slots[1].entered = 'ı\u0302ƞ'; // in
        storySolver.partStates.get(p1Key).slots[1].entered = 'ꞁ\u0301'; // le
        storySolver.partStates.get(p1Key).slots[2].entered = 'c\u0302'; // ki
        storySolver.partStates.get(p2Key).slots[1].entered = 'ƞ\u0301'; // ne
        storySolver.partStates.get(p2Key).slots[2].entered = 'ı\u0302ɜ'; // ij
        storySolver.partStates.get(p3Key).slots[1].entered = 's\u030Cɘ\u0331\u0307'; // svbho
        storySolver.partStates.get(p3Key).slots[2].entered = 'ı\u0307ɜ\u0331'; // ojh
        storySolver.partStates.get(p4Key).slots[1].entered = 'ı\u0302q'; // im
        storySolver.partStates.get(p4Key).slots[2].entered = 'eꞁ\u0302'; // pli

        expect(storySolver.countTotalBlankErrors()).toBe(0);

        const p3Render = storySolver.getEditorRenderOptions(p3Key);
        for (const seg of p3Render.gamePartView.segments) {
            if (seg.type === 'blank') {
                expect(seg.evalState.valid).toBe(true);
            }
        }

        // Complete citations and verify Abugida progress stays separate from Latin progress
        const coords = storySolver.playState.storyCoords;
        for (let i = 0; i < coords.length - 1; i++) {
            const fromKey = `${coords[i].x},${coords[i].y}`;
            storySolver.pendingCitationSlot = { partKey: fromKey, slotType: 'citation_leaving' };
            storySolver.handleCitationInsert(coords[i + 1].x, coords[i + 1].y);
        }
        expect(storySolver.playState.completed).toBe(true);
        expect(storySolver.getLevelProgress('0,0', 'Abugida')).toEqual({ ortho: true, diagonal: false });
        expect(storySolver.getLevelProgress('0,0', 'Latin')).toBeNull();
        storyCompleteModal.close(false);

        // Return to Level Browser and toggle Writing System live via setSettings (like GameMenu.onConfigChange)
        storySolver.enterLevelBrowser();
        expect(bookManager.getPart(0, 0).name).toBe('⟨\u2009q́ɽɜ̱ q̇ɽƞ̀ƨ́ɜ\u2009⟩');

        // Custom level authored in Abugida stays isolated from Latin custom levels
        storySolver.handleOverviewSouthInBrowser(5, 5);
        bookManager.setCurrentPartContent('èɽɜ̱ 1\n[q́|I]');
        storySolver.handleAuthoringModeReturnToOverview();
        expect(bookManager.getPart(5, 5)).toBeTruthy();

        storySolver.setSettings({ writingSystem: 'Latin' });
        expect(bookManager.metadata.writingSystem).toBe('Latin');
        expect(typingEngine.currentMappingName).toBe('Latin');
        expect(bookManager.getPart(0, 0).name).toBe('Merjh Mornazej');
        expect(bookManager.getPart(5, 5)).toBeUndefined();
        expect(document.documentElement.style.getPropertyValue('--app-font')).toBe('Courier New');

        // Switching back to Abugida restores Abugida's custom level and then exiting game restores user's original Latin book/mapping/font
        storySolver.setSettings({ writingSystem: 'Abugida' });
        expect(typingEngine.currentMappingName).toBe('Abugida');
        expect(bookManager.getPart(5, 5)).toBeTruthy();
        storySolver.exitGame();
        expect(bookManager.metadata.writingSystem).toBe('Latin');
        expect(typingEngine.currentMappingName).toBe('Latin');
        expect(document.documentElement.style.getPropertyValue('--app-font')).toBe('Courier New');
    });

    it('uses settingsManager defaultFont and defaultFontSize in Story Solver browser/gameplay and restores user book values on exit', () => {
        bookManager.loadBook({
            parts: { '0,0': { name: 'User Part', content: 'prose', cursor: 0 } },
            metadata: { writingSystem: 'Latin', font: 'Arial', fontSize: '16px' },
        }, 'user_book.htz');

        const customSettings = {
            config: {
                cursorType: 'BAR',
                spellcheck: false,
                defaultFont: 'Noto Serif',
                defaultFontSize: '36px',
            },
        };
        const gameWithSettings = new StorySolverGame({
            typingEngine,
            bookManager,
            focusManager,
            gridOverview,
            overviewMode,
            gamepadManager,
            renderer,
            settingsManager: customSettings,
            spellChecker: null,
            visualizer: { update: vi.fn() },
            gameMenu,
            levelSubmitModal,
            storyCompleteModal,
            showNotification: (msg) => notifications.push(msg),
            onIndicatorsUpdate: () => { indicatorsUpdatedCount++; },
            victoryModalDelayMs: 0,
        });

        gameWithSettings.enterLevelBrowser({ writingSystem: 'Abugida' });
        expect(bookManager.metadata.font).toBe('Noto Serif');
        expect(bookManager.metadata.fontSize).toBe('36px');
        expect(document.documentElement.style.getPropertyValue('--app-font')).toBe('Noto Serif');
        expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('36px');

        expect(gameWithSettings.startLevel('0,0')).toBe(true);
        expect(bookManager.metadata.font).toBe('Noto Serif');
        expect(bookManager.metadata.fontSize).toBe('36px');
        expect(document.documentElement.style.getPropertyValue('--app-font')).toBe('Noto Serif');
        expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('36px');

        // Updating settings while active updates the game immediately
        customSettings.config.defaultFont = 'DejaVu Sans';
        customSettings.config.defaultFontSize = '42px';
        gameWithSettings.applyDefaultFontSettings();
        expect(document.documentElement.style.getPropertyValue('--app-font')).toBe('DejaVu Sans');
        expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('42px');

        gameWithSettings.exitGame();
        expect(bookManager.metadata.font).toBe('Arial');
        expect(bookManager.metadata.fontSize).toBe('16px');
        expect(document.documentElement.style.getPropertyValue('--app-font')).toBe('Arial');
        expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('16px');
    });

    it('accepts colon ":" <-> diaeresis combining mark and any Unicode comma in Story Solver blanks', () => {
        // Direct blank evaluation: colon <-> diaeresis (Latin & Abugida)
        expect(evaluateBlankState({ entered: 'a:', answer: 'a\u0308' })).toEqual({ valid: true, status: 'correct' });
        expect(evaluateBlankState({ entered: 'a:', answer: 'ä' })).toEqual({ valid: true, status: 'correct' });
        expect(evaluateBlankState({ entered: 'a\u0308', answer: 'a:' })).toEqual({ valid: true, status: 'correct' });
        expect(evaluateBlankState({ entered: 'q\u0307ɽƞ\u0308sʌ\u0300ɽv', answer: 'q\u0307ɽƞ:sʌ\u0300ɽv' })).toEqual({
            valid: true,
            status: 'correct',
        });
        expect(evaluateBlankState({ entered: 'q\u0307ɽƞ:sʌ\u0300ɽv', answer: 'q\u0307ɽƞ\u0308sʌ\u0300ɽv' })).toEqual({
            valid: true,
            status: 'correct',
        });

        // Direct blank evaluation: comma variants
        const commaVariants = ['\u002C', '\u060C', '\u2E32', '\u2E34', '\u2E41', '\u3001', '\uFF64', '\uFF0C'];
        for (const ch of commaVariants) {
            expect(evaluateBlankState({ entered: `rod${ch} le`, answer: 'rod, le' })).toEqual({
                valid: true,
                status: 'correct',
            });
            expect(evaluateBlankState({ entered: 'rod, le', answer: `rod${ch} le` })).toEqual({
                valid: true,
                status: 'correct',
            });
        }

        // End-to-end Story Solver puzzle with Abugida colon/diaeresis and comma blanks
        storySolver.customLevelsByScript.Abugida = {
            '4,4': {
                name: 'Equiv Trial',
                cursor: 0,
                content: 'Part 1\n[q\u0307ɽƞ:sʌ\u0300ɽv|food] [ı\u0302ɘ ɽ\u0307v, ꞁ\u0301|phrase].',
            },
        };
        storySolver.enterLevelBrowser({ writingSystem: 'Abugida' });
        expect(storySolver.startLevel('4,4')).toBe(true);

        const k0 = `${storySolver.playState.storyCoords[0].x},${storySolver.playState.storyCoords[0].y}`;
        const ps0 = storySolver.partStates.get(k0);
        ps0.slots[0].entered = 'q\u0307ɽƞ\u0308sʌ\u0300ɽv'; // diaeresis instead of ':'
        ps0.slots[1].entered = 'ı\u0302ɘ ɽ\u0307v\u3001 ꞁ\u0301'; // U+3001 instead of ','
        expect(storySolver.countTotalBlankErrors()).toBe(0);
    });
});
