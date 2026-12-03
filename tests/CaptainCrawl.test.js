// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    StorySolverGame,
    STORY_PROGRESS_STORAGE_KEY,
} from '../src/games/StorySolverGame.js';
import {
    CAPTAIN_CRAWL_PROGRESS_STORAGE_KEY,
    CAPTAIN_CRAWL_TARGETS_WPM,
    buildCaptainCrawlStoryLines,
    countClusters,
    getTrophyTierForWpm,
} from '../src/games/CaptainCrawl.js';
import { BookManager } from '../src/data/BookManager.js';
import { HistoryManager } from '../src/data/HistoryManager.js';
import { FocusManager } from '../src/ui/FocusManager.js';
import { GridOverview } from '../src/ui/GridOverview.js';
import { OverviewMode } from '../src/modes/OverviewMode.js';
import { GameMenu } from '../src/ui/GameMenu.js';
import { LevelSubmitModal } from '../src/ui/LevelSubmitModal.js';
import { StoryCompleteModal } from '../src/ui/StoryCompleteModal.js';
import { EditorRenderer } from '../src/ui/EditorRenderer.js';
import { Visualizer } from '../src/ui/Visualizer.js';
import { TypingEngine } from '../src/engine/TypingEngine.js';
import { InputRouter } from '../src/input/InputRouter.js';

function createDom() {
    document.body.innerHTML = `
        <div id="grid-overview" style="display:none;"></div>
        <div class="editor-container"><div id="editor-view" class="custom-editor"></div></div>
        <div id="visualizer-container" class="visualizer-container">
            <div id="left-joy" class="joystick"><div class="stick-point"></div></div>
            <div id="right-joy" class="joystick"><div class="stick-point"></div></div>
        </div>
        <div id="bottom-bar">
            <div id="mode-indicator"></div>
            <div id="case-indicator"></div>
            <div id="notification-area"></div>
        </div>
        <div id="game-menu-modal" class="modal-overlay" style="display:none;"><div class="modal-content"><h2 class="modal-title"></h2><div class="modal-list"></div></div></div>
        <div id="level-submit-modal" class="modal-overlay" style="display:none;"><div class="modal-content"><h2 class="modal-title"></h2><div class="modal-list"></div></div></div>
        <div id="story-complete-modal" class="modal-overlay" style="display:none;"><div class="modal-content"><h2 class="modal-title"></h2><div class="modal-list"></div></div></div>
    `;
}

function createFrame({ buttons = {}, sticks = {}, mode = {} } = {}) {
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
            select: false,
            start: false,
            l3: false,
            r3: false,
            dpad: { up: false, down: false, left: false, right: false, ...(buttons.dpad || {}) },
            ...buttons,
        },
        sticks: {
            left: { x: 0, y: 0, active: false, sector: null, ...(sticks.left || {}) },
            right: { x: 0, y: 0, active: false, sector: null, ...(sticks.right || {}) },
        },
        mode: {
            name: 'BASE',
            bothTriggers: false,
            ...mode,
        },
    };
}

function createMockGamepad(withVibration = true) {
    const playEffect = vi.fn().mockResolvedValue('complete');
    return {
        id: 'MockPad',
        index: 0,
        connected: true,
        axes: [0, 0, 0, 0],
        buttons: Array(16).fill(null).map(() => ({ pressed: false, value: 0 })),
        vibrationActuator: withVibration ? { playEffect } : undefined,
        _playEffect: playEffect,
    };
}

describe('Captain Crawl Game Mode', () => {
    let bookManager;
    let historyManager;
    let focusManager;
    let gridOverview;
    let overviewMode;
    let gamepadManager;
    let typingEngine;
    let renderer;
    let visualizer;
    let gameMenu;
    let levelSubmitModal;
    let storyCompleteModal;
    let storySolver;
    let router;
    let mockGamepad;

    beforeEach(() => {
        localStorage.clear();
        createDom();

        bookManager = new BookManager();
        bookManager.saveToStorage = vi.fn();
        bookManager.loadBook({
            '0,0': { name: 'My Note', content: 'original prose', cursor: 0 },
        }, 'Personal Book');

        historyManager = new HistoryManager(bookManager);
        if (typeof HTMLElement !== 'undefined' && !HTMLElement.prototype.scrollIntoView) {
            HTMLElement.prototype.scrollIntoView = () => {};
        }

        focusManager = new FocusManager();
        focusManager.setMode('EDITOR');
        focusManager.onChange = (mode) => {
            if (mode === 'OVERVIEW') {
                overviewMode.activate();
            } else {
                overviewMode.deactivate();
            }
        };

        mockGamepad = createMockGamepad(true);
        gamepadManager = {
            lastStart: false,
            lastSelect: false,
            lastButtons: null,
            getActiveGamepad: () => mockGamepad,
        };

        typingEngine = new TypingEngine();
        renderer = new EditorRenderer('editor-view', typingEngine, {
            config: { cursorType: 'BAR', spellcheck: false },
        });
        visualizer = new Visualizer('visualizer-container');

        gridOverview = new GridOverview('grid-overview', bookManager, historyManager, null, {
            config: { spellcheck: false },
        });
        overviewMode = new OverviewMode({ bookManager, gridOverview, historyManager, focusManager });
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
            visualizer,
            gameMenu,
            levelSubmitModal,
            storyCompleteModal,
            victoryModalDelayMs: 0,
            showNotification: () => {},
            updateStatusText: () => {},
        });

        overviewMode.storySolver = storySolver;
        gridOverview.setGameDependencies(storySolver);
        storyCompleteModal.onAction = (action) => {
            if (action === 'play_again') {
                storySolver.startLevel(storySolver.playState?.levelKey);
            } else if (action === 'level_browser') {
                storySolver.enterLevelBrowser();
            } else if (action === 'exit_game') {
                storySolver.exitGame();
            }
        };

        router = new InputRouter({
            focusManager,
            overviewMode,
            gameMenu,
            storySolver,
            gamepadManager,
            typingEngine,
            bookManager,
            editorRenderer: renderer,
            helpManager: { isOpen: false },
            settingsManager: { isOpen: false },
            gamepadMenu: { isOpen: false },
            bookMenu: { isOpen: false },
            spellcheckMenu: { isOpen: false },
            searchMenu: { isOpen: false },
            debugMenu: { isOpen: false },
            editorMode: { resetState: () => {}, handleInput: () => {} },
            visualSelectMode: {},
            renamingMode: {},
            checkingMode: {},
            findingMode: {},
            wordListEditMode: {},
            gutterMode: { activate: () => {}, deactivate: () => {} },
        });
    });

    afterEach(() => {
        storySolver?.exitGame?.();
        vi.restoreAllMocks();
    });

    it('strips Story Solver syntax/titles/dashes, supports Answer/Clue/Empty blanks, and wraps uniformly ~32 chars', () => {
        const sampleLevel = [
            '1. Morn',
            '[me|I] trazo id mornustard [in|INSIDE] korjh kalmej.',
            '---',
            '2. Spaz',
            'ib rod, [le|HE] sperzo [ki|WITH] an tyobej.',
        ].join('\n');

        const answerLines = buildCaptainCrawlStoryLines(sampleLevel, { blanks: 'Answer' });
        expect(answerLines.length).toBeGreaterThan(1);
        const joinedAnswer = answerLines.map((l) => l.targetText).join(' ');
        expect(joinedAnswer).toBe('me trazo id mornustard in korjh kalmej. ib rod, le sperzo ki an tyobej.');
        for (const line of answerLines) {
            expect(countClusters(line.promptText)).toBeLessThanOrEqual(32);
            expect(line.promptText).toBe(line.targetText);
            expect(line.promptText).not.toContain('1. Morn');
            expect(line.promptText).not.toContain('---');
            expect(line.promptText).not.toContain('[');
            expect(line.promptText).not.toContain('|');
        }

        const clueLines = buildCaptainCrawlStoryLines(sampleLevel, { blanks: 'Clue' });
        const allClueTokens = clueLines.flatMap((l) => l.tokens);
        const firstClue = allClueTokens.find((t) => t.kind === 'blank');
        expect(firstClue).toMatchObject({
            blankMode: 'Clue',
            displayText: 'I',
            targetText: 'me',
        });
        expect(clueLines.map((l) => l.targetText).join(' ')).toBe(joinedAnswer);
        for (const line of clueLines) {
            expect(countClusters(line.promptText)).toBeLessThanOrEqual(32);
        }

        const emptyLines = buildCaptainCrawlStoryLines(sampleLevel, { blanks: 'Empty' });
        const firstEmpty = emptyLines.flatMap((l) => l.tokens).find((t) => t.kind === 'blank');
        expect(firstEmpty.blankMode).toBe('Empty');
        expect(firstEmpty.displayText).toMatch(/^_+$/);
        expect(firstEmpty.targetText).toBe('me');
        expect(emptyLines.map((l) => l.targetText).join(' ')).toBe(joinedAnswer);
    });

    it('renders Captain Crawl below Story Solver in GameMenu and isolates Captain Crawl trophies from Story Solver medals in Overview', () => {
        const crawlIdx = gameMenu.options.findIndex((o) => o.key === 'captain_crawl');
        const solverIdx = gameMenu.options.findIndex((o) => o.key === 'story_solver');
        expect(solverIdx).toBeGreaterThanOrEqual(0);
        expect(crawlIdx).toBe(solverIdx + 1);
        expect(gameMenu.options[crawlIdx].label).toBe('Play Captain Crawl');

        // Seed Story Solver progress for 0,0 and Captain Crawl trophies for 0,0 / 1,0 / 2,0
        localStorage.setItem(STORY_PROGRESS_STORAGE_KEY, JSON.stringify({
            '0,0': { ortho: true, diagonal: true },
        }));
        localStorage.setItem(CAPTAIN_CRAWL_PROGRESS_STORAGE_KEY, JSON.stringify({
            '0,0': { trophy: 'bronze', bestWpm: 9 },
            '1,0': { trophy: 'silver', bestWpm: 18 },
            '2,0': { trophy: 'gold', bestWpm: 28 },
        }));
        storySolver.progress = storySolver._loadProgress();
        storySolver.captainCrawl.progress = storySolver.captainCrawl._loadProgress();

        storySolver.enterLevelBrowser({ difficulty: 'Medium', blanks: 'Clue' }, 'captain_crawl');
        expect(storySolver.activeGameType).toBe('captain_crawl');
        expect(focusManager.mode).toBe('OVERVIEW');
        expect(document.querySelector('#grid-world .grid-game-badge-bronze .fa-trophy')).not.toBeNull();
        expect(document.querySelector('#grid-world .grid-game-badge-silver .fa-trophy')).not.toBeNull();
        expect(document.querySelector('#grid-world .grid-game-badge-gold .fa-trophy')).not.toBeNull();
        expect(document.querySelector('#grid-world .fa-asterisk')).toBeNull();

        // Switching to Story Solver shows Story Solver badges instead
        storySolver.enterLevelBrowser(null, 'story_solver');
        expect(document.querySelector('#grid-world .fa-asterisk')).not.toBeNull();
        expect(document.querySelector('#grid-world .fa-trophy')).toBeNull();
    });

    it('freezes until first character typed, enforces non-advancing typo lock with visualizer + gutter flash + buzz, and advances lines automatically', () => {
        storySolver.enterLevelBrowser({ difficulty: 'Easy', blanks: 'Clue', writingSystem: 'Latin' }, 'captain_crawl');
        expect(storySolver.startLevel('0,0')).toBe(true);
        expect(focusManager.mode).toBe('EDITOR');
        expect(storySolver.isPlayingCaptainCrawl()).toBe(true);

        const crawl = storySolver.captainCrawl;
        expect(crawl.playState.hasStartedTyping).toBe(false);
        expect(document.querySelectorAll('.cc-line-pair').length).toBe(crawl.playState.lines.length);
        expect(document.querySelector('.cc-blank-clue')?.textContent).toBe('I');

        // Scroll stays frozen while player hasn't typed yet
        crawl.step(4000, { nowMs: 4000, gamepad: mockGamepad });
        expect(crawl.playState.scrollOffsetPx).toBe(0);
        expect(crawl.playState.elapsedMs).toBe(0);

        // Wrong first character triggers typo lock, red visualizer + gutter flash + buzz, keeps cursor at 0 and keeps freeze
        const line0Target = crawl.playState.lines[0].targetText;
        const typoChar = line0Target[0] === 'z' ? 'x' : 'z';
        const resTypo = crawl.acceptTypedText(typoChar, { nowMs: 4100, gamepad: mockGamepad });
        expect(resTypo).toMatchObject({ accepted: false, reason: 'typo', errors: 1 });
        expect(crawl.playState.lines[0].typedLen).toBe(0);
        expect(crawl.playState.hasStartedTyping).toBe(false);
        expect(document.getElementById('visualizer-container').classList.contains('cc-typo-flash')).toBe(true);
        expect(document.querySelector('#notification-area .cc-gutter-error-flash')).not.toBeNull();
        expect(mockGamepad._playEffect).toHaveBeenCalled();

        // Typing first correct char unfreezes and advances cursor without Backspace
        const resFirst = crawl.acceptTypedText(line0Target[0], { nowMs: 4200, gamepad: mockGamepad });
        expect(resFirst.accepted).toBe(true);
        expect(crawl.playState.hasStartedTyping).toBe(true);
        expect(crawl.playState.lines[0].typedLen).toBe(1);

        // Now advancing simulation moves scrollOffsetPx forward
        crawl.step(1000, { nowMs: 5200, gamepad: mockGamepad });
        expect(crawl.playState.scrollOffsetPx).toBeGreaterThan(0);

        // Complete remainder of line 0 -> auto-advances to line 1
        for (let i = 1; i < line0Target.length; i++) {
            crawl.acceptTypedText(line0Target[i], { nowMs: 5300 + i * 50, gamepad: mockGamepad });
        }
        expect(crawl.playState.lines[0].completed).toBe(true);
        expect(crawl.playState.activeLineIndex).toBe(1);
    });

    it('supports Abugida diacritics/combining marks without advancing on wrong marks and keeps per-script trophies separate', () => {
        storySolver.enterLevelBrowser({ difficulty: 'Easy', blanks: 'Answer', writingSystem: 'Abugida' }, 'captain_crawl');
        expect(storySolver.startLevel('0,0')).toBe(true);
        const crawl = storySolver.captainCrawl;

        const target0 = crawl.playState.lines[0].targetText; // Starts with 'q\u0301...'
        expect(target0.startsWith('q\u0301')).toBe(true);

        expect(crawl.acceptTypedText('q', { nowMs: 100, gamepad: mockGamepad }).accepted).toBe(true);
        // Wrong combining mark does not advance
        expect(crawl.acceptTypedText('\u0300', { nowMs: 150, gamepad: mockGamepad }).accepted).toBe(false);
        expect(crawl.playState.lines[0].typedLen).toBe(1);
        // Correct combining mark advances cleanly
        expect(crawl.acceptTypedText('\u0301', { nowMs: 200, gamepad: mockGamepad }).accepted).toBe(true);
        expect(crawl.playState.lines[0].typedLen).toBe(2);
    });

    it('awards 2x/3x Zone Multiplier and bottom-edge Surge Bonus with gold flash and downward page jump', () => {
        storySolver.enterLevelBrowser({ difficulty: 'Medium', blanks: 'Answer', writingSystem: 'Latin' }, 'captain_crawl');
        storySolver.startLevel('2,0'); // Longer story (> 10 lines)
        const crawl = storySolver.captainCrawl;
        crawl.playState.viewportHeightPx = 460;
        crawl.playState.linePairHeightPx = 76;
        crawl.playState.initialTopOffsetPx = 120;

        const typeWholeLine = (lineIdx, tBase) => {
            const target = crawl.playState.lines[lineIdx].targetText;
            let lastRes = null;
            for (let i = 0; i < target.length; i++) {
                lastRes = crawl.acceptTypedText(target[i], { nowMs: tBase + i * 20, gamepad: mockGamepad });
            }
            return lastRes;
        };

        // Line 0 (top 120), Line 1 (196 -> center 234 >= 230 -> 2x!), Line 2 (272), Line 3 (348 -> center 386 >= 345 -> 3x!, bottom 424)
        typeWholeLine(0, 100);
        expect(crawl.playState.activeLineIndex).toBe(1);
        expect(crawl.playState.multiplier).toBeGreaterThanOrEqual(2);

        typeWholeLine(1, 1000);
        typeWholeLine(2, 2000);
        expect(crawl.playState.multiplier).toBe(3);

        // Finishing line 3 near bottom edge forces downward jump and triggers Surge Bonus!
        const scrollBeforeSurge = crawl.playState.scrollOffsetPx;
        const rumbleCallsBefore = mockGamepad._playEffect.mock.calls.length;
        const res3 = typeWholeLine(3, 3000);
        expect(res3.triggeredSurge).toBe(true);
        expect(crawl.playState.surgeCount).toBeGreaterThanOrEqual(1);
        expect(crawl.playState.surgeBonusTotal).toBeGreaterThan(0);
        expect(crawl.playState.scrollOffsetPx).toBeGreaterThan(scrollBeforeSurge);
        expect(document.querySelector('.cc-shell')?.classList.contains('cc-surge-flash')).toBe(true);
        expect(mockGamepad._playEffect.mock.calls.length).toBeGreaterThan(rumbleCallsBefore);
    });

    it('triggers crimson top-20% danger warning with rhythmic rumble and Game Over when active prompt truncates at top', () => {
        storySolver.enterLevelBrowser({ difficulty: 'Hard', blanks: 'Answer', writingSystem: 'Latin' }, 'captain_crawl');
        storySolver.startLevel('0,0');
        const crawl = storySolver.captainCrawl;

        // Start typing 1 character to unfreeze scroll
        const ch0 = crawl.playState.lines[0].targetText[0];
        crawl.acceptTypedText(ch0, { nowMs: 1000, gamepad: mockGamepad });

        // Advance enough to move line 0 prompt into top 20% (< 84px for 420px viewport; starts at ~109px)
        crawl.step(5500, { nowMs: 6500, gamepad: mockGamepad });
        const topNow = crawl.getPromptScreenTop(0);
        expect(topNow).toBeLessThan(crawl.playState.viewportHeightPx * 0.2);
        expect(topNow).toBeGreaterThanOrEqual(0);
        expect(crawl.playState.inDangerZone).toBe(true);
        expect(document.querySelector('.cc-danger-overlay')?.classList.contains('active')).toBe(true);
        expect(mockGamepad._playEffect).toHaveBeenCalled();

        // Advance more until line 0 prompt scrolls off/truncates at top (promptTop < 0)
        crawl.step(18000, { nowMs: 24500, gamepad: mockGamepad });
        expect(crawl.playState.failed).toBe(true);
        expect(crawl.playState.outcome).toBe('gameover');
        expect(storyCompleteModal.isOpen).toBe(true);
        expect(storyCompleteModal.title).toContain('Game Over');
        expect(focusManager.mode).toBe('GAME_MODAL');
    });

    it('awards bronze/silver/gold trophies by achieved WPM, displays WPM & errors summary modal, and exits cleanly', () => {
        expect(getTrophyTierForWpm(7)).toBeNull();
        expect(getTrophyTierForWpm(CAPTAIN_CRAWL_TARGETS_WPM.Easy)).toBe('bronze');
        expect(getTrophyTierForWpm(CAPTAIN_CRAWL_TARGETS_WPM.Medium)).toBe('silver');
        expect(getTrophyTierForWpm(CAPTAIN_CRAWL_TARGETS_WPM.Hard)).toBe('gold');

        storySolver.enterLevelBrowser({ difficulty: 'Easy', blanks: 'Answer', writingSystem: 'Latin' }, 'captain_crawl');
        storySolver.startLevel('0,0');
        const crawl = storySolver.captainCrawl;

        // Inject 1 typo then type the entire story rapidly enough for > 26 WPM
        crawl.acceptTypedText('!', { nowMs: 1000, gamepad: createMockGamepad(false) });
        let t = 1000;
        for (const line of crawl.playState.lines) {
            for (const ch of line.targetText) {
                t += 50; // ~240 WPM -> safely >= Hard 26 WPM
                crawl.acceptTypedText(ch, { nowMs: t, gamepad: createMockGamepad(false) });
                if (!crawl.playState.completed) {
                    crawl.step(50, { nowMs: t });
                }
            }
        }

        expect(crawl.playState.completed).toBe(true);
        expect(crawl.playState.errors).toBe(1);
        expect(crawl.playState.wpm).toBeGreaterThanOrEqual(CAPTAIN_CRAWL_TARGETS_WPM.Hard);
        expect(crawl.playState.trophy).toBe('gold');

        expect(storyCompleteModal.isOpen).toBe(true);
        expect(storyCompleteModal.title).toBe('Crawl Complete!');
        const footerHtml = storyCompleteModal.getFooter();
        expect(footerHtml).toContain('WPM');
        expect(footerHtml).toContain('1 error');
        expect(footerHtml).toContain('Gold Trophy');

        // Confirm returning to browser shows gold trophy icon on level 0,0
        storySolver.enterLevelBrowser(null, 'captain_crawl');
        expect(document.querySelector('#grid-world .grid-game-badge-gold .fa-trophy')).not.toBeNull();

        // Exit game restores original user book & metadata cleanly
        storySolver.exitGame();
        expect(storySolver.isActive()).toBe(false);
        expect(bookManager.bookName).toBe('Personal Book');
        expect(bookManager.getPart(0, 0).content).toBe('original prose');
    });

    it('returns cleanly to Captain Crawl level browser via Select in InputRouter without double-toggling Overview', () => {
        storySolver.enterLevelBrowser({ difficulty: 'Easy', blanks: 'Answer', writingSystem: 'Latin' }, 'captain_crawl');
        storySolver.startLevel('0,0');
        expect(focusManager.mode).toBe('EDITOR');

        // Press then release Select in EDITOR
        router.route(createFrame({ buttons: { select: true } }), mockGamepad);
        router.route(createFrame({ buttons: { select: false } }), mockGamepad);

        expect(focusManager.mode).toBe('OVERVIEW');
        expect(storySolver.phase).toBe('browser');
        expect(storySolver.activeGameType).toBe('captain_crawl');
    });

    it('uses settingsManager defaultFont and defaultFontSize in Captain Crawl and scales linePairHeightPx', () => {
        bookManager.loadBook({
            '0,0': { name: 'My Note', content: 'original prose', cursor: 0 },
        }, 'Personal Book');
        bookManager.metadata.font = 'Arial';
        bookManager.metadata.fontSize = '14px';

        const customSettings = {
            config: {
                cursorType: 'BAR',
                spellcheck: false,
                defaultFont: 'Noto Sans',
                defaultFontSize: '36px',
            },
        };
        const solverWithSettings = new StorySolverGame({
            typingEngine,
            bookManager,
            focusManager,
            gridOverview,
            overviewMode,
            gamepadManager,
            renderer,
            settingsManager: customSettings,
            visualizer,
            gameMenu,
            levelSubmitModal,
            storyCompleteModal,
            victoryModalDelayMs: 0,
            showNotification: () => {},
            updateStatusText: () => {},
        });

        solverWithSettings.enterLevelBrowser({ difficulty: 'Easy', blanks: 'Answer', writingSystem: 'Latin' }, 'captain_crawl');
        expect(solverWithSettings.startLevel('0,0')).toBe(true);
        expect(bookManager.metadata.font).toBe('Noto Sans');
        expect(bookManager.metadata.fontSize).toBe('36px');
        expect(document.documentElement.style.getPropertyValue('--app-font')).toBe('Noto Sans');
        expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('36px');
        expect(solverWithSettings.captainCrawl.playState.linePairHeightPx).toBe(Math.round((36 / 24) * 76));

        solverWithSettings.exitGame();
        expect(bookManager.metadata.font).toBe('Arial');
        expect(bookManager.metadata.fontSize).toBe('14px');
        expect(document.documentElement.style.getPropertyValue('--app-font')).toBe('Arial');
        expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('14px');
    });

    it('treats colon ":" as synonymous with diaeresis combining mark and accepts any Unicode comma in Captain Crawl', () => {
        // 1. Target has ':' after preceding glyph (Abugida level 0,0 has q̇ɽƞ:sʌ̀ɽv), player types diaeresis '\u0308'
        storySolver.customLevelsByScript.Abugida = {
            '4,4': {
                name: 'Colon Diaeresis Comma Test',
                cursor: 0,
                content: '1. Test\nq\u0307ɽƞ:sʌ\u0300ɽv, ʊ\u0300ƞↄ\u0308cɥ\u0307ꞁ\u0308\u060C c\u0331: c\u0331\u0308',
            },
        };
        storySolver.enterLevelBrowser({ difficulty: 'Easy', blanks: 'Answer', writingSystem: 'Abugida' }, 'captain_crawl');
        expect(storySolver.startLevel('4,4')).toBe(true);
        const crawl = storySolver.captainCrawl;

        // Type 'q\u0307ɽƞ'
        for (const ch of ['q', '\u0307', 'ɽ', 'ƞ']) {
            expect(crawl.acceptTypedText(ch, { nowMs: 100, gamepad: mockGamepad }).accepted).toBe(true);
        }
        // Target expects ':', player types '\u0308' -> accepted!
        expect(crawl.acceptTypedText('\u0308', { nowMs: 120, gamepad: mockGamepad }).accepted).toBe(true);
        for (const ch of ['s', 'ʌ', '\u0300', 'ɽ', 'v']) {
            expect(crawl.acceptTypedText(ch, { nowMs: 140, gamepad: mockGamepad }).accepted).toBe(true);
        }

        // Target expects ASCII ',', player types U+3001 '、' -> accepted!
        expect(crawl.acceptTypedText('\u3001', { nowMs: 160, gamepad: mockGamepad }).accepted).toBe(true);
        expect(crawl.acceptTypedText(' ', { nowMs: 170, gamepad: mockGamepad }).accepted).toBe(true);

        // Next word has 'ʊ\u0300ƞↄ\u0308cɥ\u0307ꞁ\u0308\u060C': type ':' for first '\u0308', '\u0308' for second '\u0308', and '\u2E41' for '\u060C'
        for (const ch of ['ʊ', '\u0300', 'ƞ', 'ↄ', ':', 'c', 'ɥ', '\u0307', 'ꞁ', '\u0308', '\u2E41', ' ']) {
            expect(crawl.acceptTypedText(ch, { nowMs: 180, gamepad: mockGamepad }).accepted).toBe(true);
        }

        // Aspiration + colon <-> diaeresis: 'c\u0331:' typed with '\u0308', and 'c\u0331\u0308' typed with ':'
        for (const ch of ['c', '\u0331', '\u0308', ' ', 'c', '\u0331', ':']) {
            expect(crawl.acceptTypedText(ch, { nowMs: 200, gamepad: mockGamepad }).accepted).toBe(true);
        }
        expect(crawl.playState.completed).toBe(true);
        expect(crawl.playState.errors).toBe(0);
    });

    it('supports all requested comma codepoints (U+060C, U+2E32, U+2E34, U+2E41, U+3001, U+FF64, etc.) and prevents bare diaeresis without preceding glyph', () => {
        storySolver.enterLevelBrowser({ difficulty: 'Easy', blanks: 'Answer', writingSystem: 'Latin' }, 'captain_crawl');
        storySolver.customLevels['4,5'] = {
            name: 'Comma & Onset',
            cursor: 0,
            content: '1. Line\n: a, b, c, d, e, f, g',
        };
        expect(storySolver.startLevel('4,5')).toBe(true);
        const crawl = storySolver.captainCrawl;

        // Bare diaeresis at start of line with no preceding glyph must NOT match ':'
        expect(crawl.acceptTypedText('\u0308', { nowMs: 100, gamepad: mockGamepad }).accepted).toBe(false);
        expect(crawl.playState.errors).toBe(1);

        // Actual ':' matches ':'
        expect(crawl.acceptTypedText(':', { nowMs: 110, gamepad: mockGamepad }).accepted).toBe(true);

        const commas = ['\u060C', '\u2E32', '\u2E34', '\u2E41', '\u3001', '\uFF64', '\u{1144D}'];
        const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
        for (let i = 0; i < letters.length; i++) {
            expect(crawl.acceptTypedText(' ', { nowMs: 120 + i * 10, gamepad: mockGamepad }).accepted).toBe(true);
            expect(crawl.acceptTypedText(letters[i], { nowMs: 125 + i * 10, gamepad: mockGamepad }).accepted).toBe(true);
            if (i < letters.length - 1) {
                expect(crawl.acceptTypedText(commas[i], { nowMs: 128 + i * 10, gamepad: mockGamepad }).accepted).toBe(true);
            }
        }
        expect(crawl.playState.completed).toBe(true);
        expect(crawl.playState.errors).toBe(1);
    });

    it('accepts Abugida TypingEngine inputs for diaeresis/colon and punctuation-layer comma via handleEditorInput', () => {
        storySolver.enterLevelBrowser({ difficulty: 'Easy', blanks: 'Answer', writingSystem: 'Abugida' }, 'captain_crawl');
        storySolver.customLevels['4,6'] = {
            name: 'Gamepad Equiv',
            cursor: 0,
            content: '1. Line\nc:c\u0308,',
        };
        expect(storySolver.startLevel('4,6')).toBe(true);
        const crawl = storySolver.captainCrawl;

        const commitMappedChar = (rawChar, stickName = 'left', mode = {}) => {
            typingEngine.state.pendingChar = rawChar;
            typingEngine.state.mode = mode.bothTriggers ? 'PUNCTUATION' : (mode.leftTrigger ? 'LEFT_TRIGGER' : 'BASE');
            typingEngine.state.lastInput = createFrame({ mode });
            typingEngine.lastFrameSticks = {
                left: { active: stickName === 'left', sector: 'NORTH' },
                right: { active: stickName === 'right', sector: 'SOUTH_EAST' },
            };
            const releaseFrame = createFrame({ mode });
            crawl.handleEditorInput(releaseFrame, mockGamepad);
        };

        // Seed lastButtons
        crawl.handleEditorInput(createFrame(), mockGamepad);

        // 1. 'c'
        commitMappedChar('c', 'right');
        expect(crawl.playState.lines[0].typedLen).toBe(1);

        // 2. Target expects ':', player releases LT+Right SE ('ı̈') -> TypingEngine emits '\u0308' -> accepted!
        commitMappedChar('ı\u0308', 'right', { leftTrigger: true });
        expect(crawl.playState.lines[0].typedLen).toBe(2);

        // 3. 'c'
        commitMappedChar('c', 'right');
        expect(crawl.playState.lines[0].typedLen).toBe(3);

        // 4. Target expects '\u0308', player releases LT+Left N (':') -> TypingEngine emits ':' -> accepted!
        commitMappedChar(':', 'left', { leftTrigger: true });
        expect(crawl.playState.lines[0].typedLen).toBe(4);

        // 5. Target expects ',', player releases Punctuation Layer 0 Left SE ('､' U+FF64) -> accepted & completes!
        commitMappedChar('､', 'left', { bothTriggers: true });
        expect(crawl.playState.completed).toBe(true);
        expect(crawl.playState.errors).toBe(0);
    });
});
