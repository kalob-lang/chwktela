import {
    getAvailableGameWritingSystems,
    getGameLevelsBook,
    getGameLevelsFileName,
} from './gameLevels.js';
import { CaptainCrawlGame } from './CaptainCrawl.js';
import { generateHamiltonianKnot, isNeighborCoord } from './backbite.js';
import { evaluateBlankState, parseStoryLevel } from './storyParser.js';
import { TextEntryMode } from '../modes/TextEntryMode.js';
import { fromLatin, toLatin } from '../scripts/ScriptRegistry.js';
import { stepClusterLeft, stepClusterRight } from '../utils/textClusters.js';

export const STORY_PROGRESS_STORAGE_KEY = 'story_solver_progress';
export const STORY_CUSTOM_LEVELS_STORAGE_KEY = 'story_solver_custom_levels';

export class StorySolverGame extends TextEntryMode {
    constructor(deps) {
        super(deps);
        this.bookManager = deps.bookManager;
        this.focusManager = deps.focusManager;
        this.gridOverview = deps.gridOverview;
        this.overviewMode = deps.overviewMode;
        this.gamepadManager = deps.gamepadManager;
        this.renderer = deps.renderer;
        this.settingsManager = deps.settingsManager || deps.renderer?.settingsManager || null;
        this.spellChecker = deps.spellChecker;
        this.visualizer = deps.visualizer;
        this.gameMenu = deps.gameMenu;
        this.levelSubmitModal = deps.levelSubmitModal;
        this.storyCompleteModal = deps.storyCompleteModal;
        this.showNotification = deps.showNotification;
        this.updateStatusText = deps.updateStatusText;
        this.onIndicatorsUpdate = deps.onIndicatorsUpdate;
        this.onExitGame = deps.onExitGame;

        this.phase = 'inactive'; // 'inactive' | 'browser' | 'authoring' | 'playing'
        this.activeGameType = 'story_solver'; // 'story_solver' | 'captain_crawl'
        this.savedUserBook = null;
        this.browserBookName = getGameLevelsBook('Latin').bookName || 'Game Levels';

        const defaultWritingSystem =
            this.gameMenu?.config?.writingSystem || getAvailableGameWritingSystems()[0] || 'Latin';

        this.settings = {
            connections: this.gameMenu?.config?.connections || 'Orthogonal Only',
            difficulty: this.gameMenu?.config?.difficulty || 'Easy',
            blanks: this.gameMenu?.config?.blanks || 'Answer',
            writingSystem: defaultWritingSystem,
        };

        this.captainCrawl = new CaptainCrawlGame({
            bookManager: this.bookManager,
            focusManager: this.focusManager,
            gamepadManager: this.gamepadManager,
            renderer: this.renderer,
            typingEngine: this.typingEngine,
            visualizer: this.visualizer,
            showNotification: this.showNotification,
            updateStatusText: this.updateStatusText,
            onIndicatorsUpdate: this.onIndicatorsUpdate,
            onComplete: (summary) => this._handleCaptainCrawlEnd(summary),
            onGameOver: (summary) => this._handleCaptainCrawlEnd(summary),
        });

        this.progress = this._loadProgress();
        this.customLevelsByScript = {};
        this.customLevels = this._getCustomLevelsForScript(this.settings.writingSystem);

        this.partStates = new Map();
        this.playState = null;
        this.pendingCitationSlot = null; // { partKey, slotType: 'citation_arriving' | 'citation_leaving' }
        this.lastEngineTextLength = 0;
        this.lastButtons = {};
        this.isModifierHeld = false;
        this.victoryModalDelayMs = typeof deps.victoryModalDelayMs === 'number' ? deps.victoryModalDelayMs : 1200;
        this._victoryTimer = null;
        this._rng = deps.rng || Math.random;
    }

    isActive() {
        return this.phase !== 'inactive';
    }

    isBrowsingOrAuthoring() {
        return this.phase === 'browser' || this.phase === 'authoring';
    }

    isPlaying() {
        return this.phase === 'playing';
    }

    isPlayingCaptainCrawl() {
        return this.phase === 'playing' && this.activeGameType === 'captain_crawl';
    }

    _resolveWritingSystem(writingSystem) {
        const available = getAvailableGameWritingSystems();
        if (writingSystem && available.includes(writingSystem)) {
            return writingSystem;
        }
        return available[0] || 'Latin';
    }

    setSettings(newSettings = {}, { reloadBrowser = true } = {}) {
        if (newSettings.connections) {
            this.settings.connections = newSettings.connections;
        }
        if (newSettings.difficulty) {
            this.settings.difficulty = newSettings.difficulty;
        }
        if (newSettings.blanks) {
            this.settings.blanks = newSettings.blanks;
            if (this.playState && !this.isPlayingCaptainCrawl()) {
                this.playState.blanks = newSettings.blanks;
            }
            if (this.isPlaying() && !this.isPlayingCaptainCrawl() && this.focusManager?.mode === 'EDITOR') {
                this.renderActivePart();
            }
        }
        if (newSettings.writingSystem) {
            const nextWs = this._resolveWritingSystem(newSettings.writingSystem);
            const prevWs = this.settings.writingSystem || 'Latin';

            if (nextWs !== prevWs) {
                if (this.isBrowsingOrAuthoring() && reloadBrowser) {
                    this.saveBrowserMutations();
                }
                this.customLevelsByScript[prevWs] = this.customLevels;
                this.settings.writingSystem = nextWs;
                this.customLevels = this._getCustomLevelsForScript(nextWs);

                if (this.isBrowsingOrAuthoring() && reloadBrowser) {
                    if (this.phase === 'authoring') {
                        this.phase = 'browser';
                        if (this.focusManager?.previousMode === 'EDITOR') {
                            this.focusManager.previousMode = 'OVERVIEW';
                        }
                    }
                    this._loadBrowserBookIntoManager(nextWs);
                    this.gridOverview?.updateView?.(true);
                    this.onIndicatorsUpdate?.();
                }
            } else {
                this.settings.writingSystem = nextWs;
            }
        }
    }

    _loadProgress() {
        try {
            if (typeof localStorage === 'undefined') return {};
            const raw = localStorage.getItem(STORY_PROGRESS_STORAGE_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            console.warn('[StorySolver] Failed to load progress:', e);
            return {};
        }
    }

    _saveProgress() {
        try {
            if (typeof localStorage === 'undefined') return;
            localStorage.setItem(STORY_PROGRESS_STORAGE_KEY, JSON.stringify(this.progress));
        } catch (e) {
            console.warn('[StorySolver] Failed to save progress:', e);
        }
    }

    _getProgressKey(levelKey, writingSystem = this.settings?.writingSystem || 'Latin') {
        if (!writingSystem || writingSystem === 'Latin') {
            return levelKey;
        }
        return `${writingSystem}:${levelKey}`;
    }

    getLevelProgress(levelKey, writingSystem = this.settings?.writingSystem || 'Latin') {
        if (this.activeGameType === 'captain_crawl') {
            return this.captainCrawl?.getLevelProgress?.(levelKey, writingSystem) || null;
        }
        const progressKey = this._getProgressKey(levelKey, writingSystem);
        return this.progress?.[progressKey] || null;
    }

    _customLevelsStorageKey(writingSystem = this.settings?.writingSystem || 'Latin') {
        if (!writingSystem || writingSystem === 'Latin') {
            return STORY_CUSTOM_LEVELS_STORAGE_KEY;
        }
        return `${STORY_CUSTOM_LEVELS_STORAGE_KEY}_${writingSystem}`;
    }

    _loadCustomLevels(writingSystem = this.settings?.writingSystem || 'Latin') {
        try {
            if (typeof localStorage === 'undefined') return {};
            const raw = localStorage.getItem(this._customLevelsStorageKey(writingSystem));
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            console.warn('[StorySolver] Failed to load custom levels:', e);
            return {};
        }
    }

    _saveCustomLevels(writingSystem = this.settings?.writingSystem || 'Latin') {
        try {
            if (typeof localStorage === 'undefined') return;
            const levels = this.customLevelsByScript?.[writingSystem] ?? this.customLevels ?? {};
            localStorage.setItem(this._customLevelsStorageKey(writingSystem), JSON.stringify(levels));
        } catch (e) {
            console.warn('[StorySolver] Failed to save custom levels:', e);
        }
    }

    _getCustomLevelsForScript(writingSystem = this.settings?.writingSystem || 'Latin') {
        const ws = this._resolveWritingSystem(writingSystem);
        if (!this.customLevelsByScript[ws]) {
            this.customLevelsByScript[ws] = this._loadCustomLevels(ws);
        }
        return this.customLevelsByScript[ws];
    }

    _getGameFontSettings() {
        return {
            font: this.settingsManager?.config?.defaultFont || null,
            fontSize: this.settingsManager?.config?.defaultFontSize || null,
        };
    }

    _buildLevelMetadata(baseMetadata = {}, writingSystem = 'Latin') {
        const { font: settingsFont, fontSize: settingsFontSize } = this._getGameFontSettings();
        return {
            ...(baseMetadata || {}),
            writingSystem: writingSystem || baseMetadata?.writingSystem || 'Latin',
            font: settingsFont || baseMetadata?.font || 'Courier New',
            fontSize: settingsFontSize || baseMetadata?.fontSize || '24px',
        };
    }

    _applyEnvironmentMetadata(metadata) {
        const meta = metadata || {};
        const ws = meta.writingSystem || 'Latin';
        const available = this.typingEngine?.getAvailableMappings?.();
        if (this.typingEngine?.setMapping && (!available || available.includes(ws))) {
            this.typingEngine.setMapping(ws);
        }
        if (typeof document !== 'undefined' && document.documentElement?.style) {
            document.documentElement.style.setProperty('--app-font', meta.font || 'Courier New');
            document.documentElement.style.setProperty('--app-font-size', meta.fontSize || '24px');
        }
    }

    applyDefaultFontSettings() {
        if (!this.isActive()) return;
        const { font: settingsFont, fontSize: settingsFontSize } = this._getGameFontSettings();
        if (this.bookManager?.metadata) {
            if (settingsFont) this.bookManager.metadata.font = settingsFont;
            if (settingsFontSize) this.bookManager.metadata.fontSize = settingsFontSize;
            this._applyEnvironmentMetadata(this.bookManager.metadata);
        }
        if (this.isPlayingCaptainCrawl()) {
            this.captainCrawl?.syncFontSize?.();
        }
        if (this.isPlaying() && this.focusManager?.mode === 'EDITOR') {
            this.renderActivePart();
        } else if (this.focusManager?.mode === 'OVERVIEW') {
            this.gridOverview?.updateView?.(true);
        }
    }

    _buildMergedBrowserBookData(writingSystem = this.settings?.writingSystem || 'Latin') {
        const ws = this._resolveWritingSystem(writingSystem);
        const defaultLevelsBook = getGameLevelsBook(ws);
        const defaultParts = defaultLevelsBook.parts || {};
        const customLevels =
            ws === (this.settings?.writingSystem || 'Latin')
                ? this.customLevels
                : this._getCustomLevelsForScript(ws);
        const mergedParts = {};

        for (const [key, val] of Object.entries(defaultParts)) {
            mergedParts[key] = { ...val };
        }
        for (const [key, val] of Object.entries(customLevels || {})) {
            if (val === null) {
                delete mergedParts[key];
            } else {
                mergedParts[key] = { ...val };
            }
        }

        const defaultWs = defaultLevelsBook.metadata?.writingSystem || ws || 'Latin';
        return {
            bookName: defaultLevelsBook.bookName || this.browserBookName,
            metadata: this._buildLevelMetadata(defaultLevelsBook.metadata, defaultWs),
            parts: mergedParts,
        };
    }

    _loadBrowserBookIntoManager(writingSystem = this.settings?.writingSystem || 'Latin') {
        const ws = this._resolveWritingSystem(writingSystem);
        const browserBook = this._buildMergedBrowserBookData(ws);
        const htzName = getGameLevelsFileName(ws).replace(/\.json$/i, '.htz');
        this.bookManager.loadBook(browserBook, htzName);
        this._applyEnvironmentMetadata(browserBook.metadata);

        const partKeys = Object.keys(browserBook.parts);
        const targetKey = partKeys.includes('0,0') ? '0,0' : (partKeys[0] || '0,0');
        const [tx, ty] = targetKey.split(',').map(Number);

        this.bookManager.selectPart(tx, ty);

        if (this.overviewMode?.cursor) {
            this.overviewMode.cursor.x = tx;
            this.overviewMode.cursor.y = ty;
        }
        if (this.gridOverview) {
            this.gridOverview.setLinkTarget(null);
            this.gridOverview.setZoom?.(1.0);
            if (this.overviewMode) this.overviewMode.zoomLevel = 1.0;
            this.gridOverview.setCursor(tx, ty);
        }

        return { browserBook, tx, ty };
    }

    saveBrowserMutations() {
        if (!this.isBrowsingOrAuthoring() || !this.bookManager) return;

        const ws = this._resolveWritingSystem(this.settings?.writingSystem);
        const defaultLevelsBook = getGameLevelsBook(ws);
        const defaultParts = defaultLevelsBook.parts || {};
        const currentParts = this.bookManager.getAllParts() || {};
        const updatedCustom = {};

        for (const [key, part] of Object.entries(currentParts)) {
            const def = defaultParts[key];
            if (!def || def.name !== part.name || def.content !== part.content) {
                updatedCustom[key] = {
                    name: part.name,
                    content: part.content,
                    cursor: part.cursor || 0,
                    writingSystem:
                        part.writingSystem ||
                        this.bookManager?.metadata?.writingSystem ||
                        defaultLevelsBook.metadata?.writingSystem ||
                        ws,
                };
            }
        }

        this.customLevels = updatedCustom;
        this.customLevelsByScript[ws] = updatedCustom;
        this._saveCustomLevels(ws);
    }

    _ensureSavedUserBook() {
        if (!this.savedUserBook && this.bookManager) {
            this.savedUserBook = this.bookManager.createSnapshot();
            this.bookManager.suspendStorageSave = true;
        }
    }

    _clearVictoryTimer() {
        if (this._victoryTimer) {
            clearTimeout(this._victoryTimer);
            this._victoryTimer = null;
        }
    }

    _syncOverviewInput(fallbackInput = null) {
        if (!this.overviewMode) return;
        let input = fallbackInput;
        try {
            const gp = this.gamepadManager?.getActiveGamepad?.();
            if (gp && this.typingEngine?.mapper) {
                input = this.typingEngine.mapper.map(gp);
            }
        } catch {
            // Fall back to fallbackInput or reset
        }
        if (input && input.buttons) {
            this.overviewMode.syncInputState?.(input);
        } else {
            this.overviewMode.lastButtons = {};
        }
    }

    enterLevelBrowser(initialSettings = null, gameType = null) {
        if (initialSettings) {
            this.setSettings(initialSettings, { reloadBrowser: false });
        }
        this._clearVictoryTimer();
        this._ensureSavedUserBook();
        this.captainCrawl?.stop?.();

        if (gameType) {
            this.activeGameType = gameType;
        } else if (!this.activeGameType) {
            this.activeGameType = 'story_solver';
        }

        const activeWs = this._resolveWritingSystem(this.settings.writingSystem);
        this.partStates.clear();
        this.playState = null;
        this.pendingCitationSlot = null;
        this.phase = 'browser';

        this._loadBrowserBookIntoManager(activeWs);

        this._syncOverviewInput(this.gameMenu?.lastInput || null);
        this.gameMenu?.setGameState?.({
            isActive: true,
            isPlaying: false,
            gameType: this.activeGameType,
        });
        this.focusManager.setMode('OVERVIEW');
        this.gridOverview?.updateView?.(true);
        this.onIndicatorsUpdate?.();
    }

    exitGame() {
        this._clearVictoryTimer();
        this.captainCrawl?.stop?.();
        this.storyCompleteModal?.close?.(false);
        this.levelSubmitModal?.close?.(false);

        this.phase = 'inactive';
        this.activeGameType = 'story_solver';
        this.partStates.clear();
        this.playState = null;
        this.pendingCitationSlot = null;

        const { font: settingsFont, fontSize: settingsFontSize } = this._getGameFontSettings();
        const restoreMeta = this.savedUserBook?.metadata || {
            writingSystem: 'Latin',
            font: settingsFont || 'Courier New',
            fontSize: settingsFontSize || '24px',
        };
        if (this.savedUserBook && this.bookManager) {
            this.bookManager.restoreSnapshot(this.savedUserBook);
            this.savedUserBook = null;
        }
        this._applyEnvironmentMetadata(restoreMeta);

        if (this.bookManager) {
            this.bookManager.suspendStorageSave = false;
        }
        if (this.gridOverview) {
            this.gridOverview.setLinkTarget(null);
            this.gridOverview.setZoom?.(1.0);
            if (this.overviewMode) this.overviewMode.zoomLevel = 1.0;
        }

        this.gameMenu?.setGameState?.({
            isActive: false,
            isPlaying: false,
            gameType: 'story_solver',
        });
        this.focusManager.setMode('EDITOR');
        const part = this.bookManager?.getCurrentPart?.();
        if (part && this.renderer) {
            this.renderer.render(part);
        }
        this.onExitGame?.();
        this.onIndicatorsUpdate?.();
    }

    handleAuthoringModeReturnToOverview() {
        if (this.phase === 'authoring') {
            this.saveBrowserMutations();
            this.phase = 'browser';
        }
    }

    handleOverviewSouthInBrowser(x, y) {
        const key = `${x},${y}`;
        const existing = this.bookManager.getPart(x, y);

        if (existing) {
            this.startLevel(key);
            return;
        }

        this.bookManager.createPart(x, y);
        const created = this.bookManager.getPart(x, y);
        if (created) {
            created.name = `Level ${x},${y}`;
            created.content = '';
            created.cursor = 0;
        }
        this.bookManager.selectPart(x, y);
        this.saveBrowserMutations();

        this.phase = 'authoring';
        this.focusManager.setMode('EDITOR');
        this.showNotification?.('Write level parts separated by --- lines');
        this.onIndicatorsUpdate?.();
    }

    handleOverviewWestHoldInBrowser(x, y) {
        const existing = this.bookManager.getPart(x, y);
        if (!existing) return false;

        this.bookManager.selectPart(x, y);
        this.phase = 'authoring';
        this.focusManager.setMode('EDITOR');
        this.showNotification?.(`Editing level: ${existing.name || `${x},${y}`}`);
        this.onIndicatorsUpdate?.();
        return true;
    }

    openSubmitModal(x, y, initialInput = null) {
        const part = this.bookManager.getPart(x, y);
        if (!part || !this.levelSubmitModal) {
            this.showNotification?.('Select an existing level part to submit');
            return;
        }
        const key = `${x},${y}`;
        const ws = this._resolveWritingSystem(this.settings?.writingSystem);
        this.levelSubmitModal.setLevelData({
            partKey: key,
            name: part.name || `Level ${key}`,
            content: part.content || '',
            writingSystem: ws,
            levelsFileName: getGameLevelsFileName(ws),
        });
        this.levelSubmitModal.open(initialInput);
        this.focusManager.setMode('GAME_MODAL');
    }

    handleLevelSubmitAction(action, levelData, urls) {
        const copyText = (txt) => {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                return navigator.clipboard.writeText(txt).catch(() => {});
            }
            return Promise.resolve();
        };

        if (action === 'github_issue') {
            const snippet = JSON.stringify({
                [levelData.partKey]: {
                    name: levelData.name,
                    cursor: 0,
                    content: levelData.content,
                },
            }, null, 2);
            copyText(snippet);
            if (typeof window !== 'undefined' && window.open) {
                window.open(urls.issueUrl, '_blank', 'noopener,noreferrer');
            }
            this.showNotification?.('Opening GitHub Issue ticket (JSON copied)');
        } else if (action === 'github_pr') {
            const snippet = JSON.stringify({
                [levelData.partKey]: {
                    name: levelData.name,
                    cursor: 0,
                    content: levelData.content,
                },
            }, null, 2);
            copyText(snippet);
            if (typeof window !== 'undefined' && window.open) {
                window.open(urls.prUrl, '_blank', 'noopener,noreferrer');
            }
            this.showNotification?.('Level JSON copied; opening GitHub PR editor');
        } else if (action === 'copy_json') {
            const snippet = JSON.stringify({
                [levelData.partKey]: {
                    name: levelData.name,
                    cursor: 0,
                    content: levelData.content,
                },
            }, null, 2);
            copyText(snippet);
            this.showNotification?.('Copied level JSON to clipboard');
        }

        if (this.focusManager.mode === 'GAME_MODAL') {
            this._syncOverviewInput(this.levelSubmitModal?.lastInput || null);
            this.focusManager.setMode('OVERVIEW');
        }
    }

    startLevel(levelKey, settingsOverride = null) {
        if (settingsOverride) {
            this.setSettings(settingsOverride, { reloadBrowser: false });
        }
        this._clearVictoryTimer();
        this._ensureSavedUserBook();
        this.captainCrawl?.stop?.();

        const activeWs = this._resolveWritingSystem(this.settings.writingSystem);
        const browserBook = this._buildMergedBrowserBookData(activeWs);
        const levelPart = browserBook.parts?.[levelKey];
        if (!levelPart) {
            this.showNotification?.('Level not found');
            return false;
        }

        if (this.activeGameType === 'captain_crawl') {
            return this._startCaptainCrawlLevel(levelKey, levelPart, browserBook, activeWs);
        }

        const { parts: parsedParts } = parseStoryLevel(levelPart.content || '', levelPart.name || 'Part');
        if (parsedParts.length === 0) {
            this.showNotification?.('Level has no story parts');
            return false;
        }

        const levelWritingSystem = levelPart.writingSystem || browserBook.metadata?.writingSystem || activeWs || 'Latin';

        const n = parsedParts.length;
        const allowDiagonal = this.settings.connections === 'Orthogonal & Diagonal';
        const storyCoords = generateHamiltonianKnot(n, { allowDiagonal, rng: this._rng });

        const simParts = {};
        this.partStates = new Map();

        for (let i = 0; i < n; i++) {
            const raw = parsedParts[i];
            const coord = storyCoords[i];
            const key = `${coord.x},${coord.y}`;

            const slots = [];
            if (i > 0) {
                slots.push({ kind: 'citation_arriving', cite: null });
            }
            for (const seg of raw.segments) {
                if (seg.type === 'blank') {
                    slots.push({
                        kind: 'blank',
                        blankIndex: seg.blankIndex,
                        answer: seg.answer,
                        clue: seg.clue,
                        entered: '',
                        lastWrongSubmission: null,
                        wasSolvedOnce: false,
                    });
                }
            }
            if (i < n - 1) {
                slots.push({ kind: 'citation_leaving', cite: null });
            }

            this.partStates.set(key, {
                partKey: key,
                x: coord.x,
                y: coord.y,
                storyIndex: i,
                title: raw.title,
                segments: raw.segments,
                slots,
                activeSlotIndex: 0,
                blankCursor: 0,
            });

            simParts[key] = {
                name: raw.title,
                content: '',
                cursor: 0,
            };
        }

        const levelMeta = this._buildLevelMetadata(browserBook.metadata, levelWritingSystem);

        this.bookManager.loadBook({
            bookName: levelPart.name || 'Story Solver',
            metadata: levelMeta,
            parts: simParts,
        }, `level_${levelKey.replace(',', '_')}.htz`);
        this._applyEnvironmentMetadata(levelMeta);

        this.playState = {
            levelKey,
            levelName: levelPart.name || `Level ${levelKey}`,
            writingSystem: activeWs,
            levelWritingSystem,
            startTime: Date.now(),
            elapsedMs: 0,
            storyCoords,
            partCount: n,
            allowDiagonal,
            connections: this.settings.connections,
            blanks: this.settings.blanks,
            mistakes: {
                badCitations: 0,
                blankErrors: 0,
            },
            completed: false,
        };

        this.phase = 'playing';
        this.pendingCitationSlot = null;

        for (const key of this.partStates.keys()) {
            this._syncBookPartContent(key);
        }

        // Start centered on middle occupied cell so player doesn't get first part handed to them
        const midCoord = storyCoords[Math.floor(n / 2)] || storyCoords[0];
        this.bookManager.selectPart(midCoord.x, midCoord.y);

        if (this.overviewMode?.cursor) {
            this.overviewMode.cursor.x = midCoord.x;
            this.overviewMode.cursor.y = midCoord.y;
            this.overviewMode.zoomLevel = 1.0;
        }
        if (this.gridOverview) {
            this.gridOverview.setLinkTarget(null);
            this.gridOverview.setZoom(1.0);
            this.gridOverview.setCursor(midCoord.x, midCoord.y);
        }

        this._syncOverviewInput();
        this.gameMenu?.setGameState?.({ isActive: true, isPlaying: true, gameType: 'story_solver' });
        this.focusManager.setMode('OVERVIEW');
        this.gridOverview?.updateView?.(true);
        this.onIndicatorsUpdate?.();
        return true;
    }

    _startCaptainCrawlLevel(levelKey, levelPart, browserBook, activeWs) {
        const levelWritingSystem = levelPart.writingSystem || browserBook.metadata?.writingSystem || activeWs || 'Latin';
        const levelMeta = this._buildLevelMetadata(browserBook.metadata, levelWritingSystem);

        this.partStates.clear();
        this.pendingCitationSlot = null;

        if (this.bookManager) {
            this.bookManager.loadBook({
                bookName: levelPart.name || 'Captain Crawl',
                metadata: levelMeta,
                parts: {
                    '0,0': {
                        name: levelPart.name || 'Captain Crawl',
                        content: '',
                        cursor: 0,
                    },
                },
            }, `crawl_${levelKey.replace(',', '_')}.htz`);
            this.bookManager.selectPart(0, 0);
        }
        this._applyEnvironmentMetadata(levelMeta);

        this.playState = {
            levelKey,
            levelName: levelPart.name || `Level ${levelKey}`,
            writingSystem: activeWs,
            levelWritingSystem,
            gameType: 'captain_crawl',
            difficulty: this.settings.difficulty,
            blanks: this.settings.blanks,
            completed: false,
        };
        this.phase = 'playing';

        const started = this.captainCrawl.startLevel({
            levelKey,
            levelName: this.playState.levelName,
            writingSystem: activeWs,
            rawContent: levelPart.content || '',
            settings: {
                difficulty: this.settings.difficulty,
                blanks: this.settings.blanks,
            },
        });

        if (!started) {
            this.phase = 'browser';
            this.playState = null;
            this._loadBrowserBookIntoManager(activeWs);
            return false;
        }

        this.gameMenu?.setGameState?.({
            isActive: true,
            isPlaying: true,
            gameType: 'captain_crawl',
        });
        this.focusManager.setMode('EDITOR');
        this.resetEditorState();
        this.renderActivePart();
        this.onIndicatorsUpdate?.();
        return true;
    }

    _handleCaptainCrawlEnd(summary) {
        if (!this.isPlayingCaptainCrawl() || !this.playState) return;
        this.playState.completed = true;
        this.onIndicatorsUpdate?.();

        const showResultModal = () => {
            if (!this.isPlayingCaptainCrawl() || !this.storyCompleteModal) return;
            const gp = this.gamepadManager?.getActiveGamepad?.();
            const currentInput = (gp && this.typingEngine?.mapper) ? this.typingEngine.mapper.map(gp) : null;
            this.storyCompleteModal.setSummary(summary);
            this.storyCompleteModal.open(currentInput);
            this.focusManager.setMode('GAME_MODAL');
        };

        if (this.victoryModalDelayMs <= 0) {
            showResultModal();
        } else {
            this._clearVictoryTimer();
            const modalDelay = Math.min(this.victoryModalDelayMs, 350);
            this._victoryTimer = setTimeout(showResultModal, modalDelay);
        }
    }

    stepSimulation(nowMs, gamepad = null) {
        if (this.isPlayingCaptainCrawl()) {
            this.captainCrawl.tickFrame(nowMs, gamepad);
        }
    }

    _getPlayerWritingSystem() {
        return this.bookManager?.metadata?.writingSystem || this.typingEngine?.currentMappingName || 'Latin';
    }

    _getLevelWritingSystem() {
        return (
            this.playState?.levelWritingSystem ||
            getGameLevelsBook(this.settings?.writingSystem).metadata?.writingSystem ||
            'Latin'
        );
    }

    _normalizeForScript(text, scriptName = this._getPlayerWritingSystem()) {
        if (!scriptName || scriptName === 'Latin') return text;
        try {
            return toLatin(text, scriptName);
        } catch {
            return text;
        }
    }

    _ghostTextForBlank(blank) {
        const mode = this.settings.blanks;
        if (mode === 'Empty') return '';
        if (mode === 'Clue') return blank.clue || '';
        const levelWs = this._getLevelWritingSystem();
        const playerWs = this._getPlayerWritingSystem();
        const canonicalLatin = this._normalizeForScript(blank.answer, levelWs);
        if (playerWs && playerWs !== 'Latin') {
            try {
                return fromLatin(canonicalLatin, playerWs);
            } catch {
                return blank.answer;
            }
        }
        return canonicalLatin;
    }

    _evalBlank(blank) {
        const playerWs = this._getPlayerWritingSystem();
        const levelWs = this._getLevelWritingSystem();
        return evaluateBlankState(blank, {
            spellChecker: this.spellChecker,
            normalizeScript: (t) => this._normalizeForScript(t, playerWs),
            normalizeExpected: (t) => this._normalizeForScript(t, levelWs),
        });
    }

    _formatThumbnailBlank(blank) {
        if (blank.entered && blank.entered.length > 0) return blank.entered;
        if (this.settings.blanks === 'Answer') return `(${blank.answer})`;
        if (this.settings.blanks === 'Clue' && blank.clue) return `[${blank.clue}]`;
        return '____';
    }

    _syncBookPartContent(partKey) {
        const ps = this.partStates.get(partKey);
        const bookPart = this.bookManager?.book?.[partKey];
        if (!ps || !bookPart) return;

        const chunks = [];
        const arriving = ps.slots.find((s) => s.kind === 'citation_arriving');
        if (arriving) {
            chunks.push(arriving.cite ? `{{cite:${arriving.cite.x},${arriving.cite.y}}}` : '[← ?]');
        }

        let bodyStr = '';
        for (const seg of ps.segments) {
            if (seg.type === 'text') {
                bodyStr += seg.text;
            } else {
                const blankSlot = ps.slots.find(
                    (s) => s.kind === 'blank' && s.blankIndex === seg.blankIndex
                );
                bodyStr += blankSlot ? this._formatThumbnailBlank(blankSlot) : '____';
            }
        }
        chunks.push(bodyStr);

        const leaving = ps.slots.find((s) => s.kind === 'citation_leaving');
        if (leaving) {
            chunks.push(leaving.cite ? `{{cite:${leaving.cite.x},${leaving.cite.y}}}` : '[→ ?]');
        }

        bookPart.content = chunks.join('\n');
    }

    countPartBlankErrors(partKey) {
        const ps = this.partStates.get(partKey);
        if (!ps) return 0;
        let count = 0;
        for (const slot of ps.slots) {
            if (slot.kind === 'blank') {
                if (!this._evalBlank(slot).valid) count++;
            }
        }
        return count;
    }

    countTotalBlankErrors() {
        if (this.isPlayingCaptainCrawl()) {
            return this.captainCrawl?.playState?.errors || 0;
        }
        let total = 0;
        for (const key of this.partStates.keys()) {
            total += this.countPartBlankErrors(key);
        }
        return total;
    }

    getConnectionsStatus() {
        if (!this.isPlaying() || !this.playState) {
            return { correctCount: 0, totalCount: 0, colorState: 'red', edges: [] };
        }

        const n = this.playState.partCount;
        const coords = this.playState.storyCoords;
        const totalCount = n >= 2 ? 2 * (n - 1) : 0;
        let correctCount = 0;

        const edgeMap = new Map();
        const addEdge = (fromKey, toKey, fromCoord, toCoord) => {
            const edgeKey = `${fromKey}->${toKey}`;
            if (!edgeMap.has(edgeKey)) {
                edgeMap.set(edgeKey, {
                    fromKey,
                    toKey,
                    from: { x: fromCoord.x, y: fromCoord.y },
                    to: { x: toCoord.x, y: toCoord.y },
                });
            }
        };

        for (const ps of this.partStates.values()) {
            const idx = ps.storyIndex;
            const arriving = ps.slots.find((s) => s.kind === 'citation_arriving');
            if (arriving && arriving.cite) {
                const expected = coords[idx - 1];
                if (expected && arriving.cite.x === expected.x && arriving.cite.y === expected.y) {
                    correctCount++;
                }
                const fromKey = `${arriving.cite.x},${arriving.cite.y}`;
                addEdge(fromKey, ps.partKey, arriving.cite, { x: ps.x, y: ps.y });
            }

            const leaving = ps.slots.find((s) => s.kind === 'citation_leaving');
            if (leaving && leaving.cite) {
                const expected = coords[idx + 1];
                if (expected && leaving.cite.x === expected.x && leaving.cite.y === expected.y) {
                    correctCount++;
                }
                const toKey = `${leaving.cite.x},${leaving.cite.y}`;
                addEdge(ps.partKey, toKey, { x: ps.x, y: ps.y }, leaving.cite);
            }
        }

        let colorState = 'red';
        if (correctCount >= totalCount && totalCount > 0) {
            colorState = 'green';
        } else if (totalCount === 0) {
            colorState = 'green';
        } else if (correctCount > 0) {
            colorState = 'yellow';
        }

        const edges = Array.from(edgeMap.values());
        if (this.playState.completed) {
            const storyEdgeStepMap = new Map();
            for (let i = 0; i < n - 1; i++) {
                const a = coords[i];
                const b = coords[i + 1];
                storyEdgeStepMap.set(`${a.x},${a.y}->${b.x},${b.y}`, i);
            }
            for (const edge of edges) {
                const stepIdx = storyEdgeStepMap.get(`${edge.fromKey}->${edge.toKey}`);
                if (stepIdx !== undefined) {
                    edge.sparkOrder = stepIdx;
                    edge.sparkTotal = Math.max(1, n - 1);
                }
            }
        }

        return {
            correctCount,
            totalCount,
            colorState,
            edges,
        };
    }

    getValidCiteNeighborKeys() {
        if (!this.isPlaying() || !this.pendingCitationSlot) return null;
        const srcKey = this.pendingCitationSlot.partKey;
        const ps = this.partStates.get(srcKey);
        if (!ps) return null;

        const allowDiagonal = this.playState?.allowDiagonal || false;
        const validKeys = new Set();

        for (const [key, other] of this.partStates.entries()) {
            if (isNeighborCoord({ x: ps.x, y: ps.y }, { x: other.x, y: other.y }, allowDiagonal)) {
                validKeys.add(key);
            }
        }
        return validKeys;
    }

    getEditorRenderOptions(partKey = this.bookManager?.currentPartKey) {
        if (!this.isPlaying()) return {};
        if (this.isPlayingCaptainCrawl()) {
            return {
                disableSpellcheck: true,
                captainCrawlRender: (container, pendingHtml) =>
                    this.captainCrawl.renderIntoContainer(container, pendingHtml),
            };
        }
        const ps = this.partStates.get(partKey);
        if (!ps) return {};

        let blankSlotLookup = new Map();
        let arrivingSlot = null;
        let leavingSlot = null;
        let arrivingIndex = -1;
        let leavingIndex = -1;

        ps.slots.forEach((slot, idx) => {
            if (slot.kind === 'citation_arriving') {
                arrivingSlot = slot;
                arrivingIndex = idx;
            } else if (slot.kind === 'citation_leaving') {
                leavingSlot = slot;
                leavingIndex = idx;
            } else if (slot.kind === 'blank') {
                blankSlotLookup.set(slot.blankIndex, { slot, slotIndex: idx });
            }
        });

        const segments = ps.segments.map((seg) => {
            if (seg.type === 'text') return seg;
            const info = blankSlotLookup.get(seg.blankIndex);
            const blank = info.slot;
            return {
                type: 'blank',
                blankIndex: seg.blankIndex,
                slotIndex: info.slotIndex,
                entered: blank.entered,
                ghostText: blank.entered.length === 0 ? this._ghostTextForBlank(blank) : '',
                active: info.slotIndex === ps.activeSlotIndex,
                cursor: info.slotIndex === ps.activeSlotIndex ? ps.blankCursor : 0,
                evalState: this._evalBlank(blank),
            };
        });

        return {
            disableSpellcheck: true,
            gamePartView: {
                title: ps.title,
                arriving: arrivingSlot
                    ? {
                        cite: arrivingSlot.cite,
                        active: arrivingIndex === ps.activeSlotIndex,
                    }
                    : null,
                leaving: leavingSlot
                    ? {
                        cite: leavingSlot.cite,
                        active: leavingIndex === ps.activeSlotIndex,
                    }
                    : null,
                segments,
            },
        };
    }

    renderActivePart() {
        if (this.isPlayingCaptainCrawl()) {
            this.captainCrawl?.renderActivePart?.();
            return;
        }
        const part = this.bookManager?.getCurrentPart?.();
        if (!part || !this.renderer) return;
        this.renderer.render(part, null, this.isModifierHeld, this.getEditorRenderOptions());
    }

    resetEditorState() {
        if (this.isPlayingCaptainCrawl()) {
            this.isModifierHeld = false;
            this.captainCrawl?._syncEnginePrefix?.();
            this.captainCrawl?.resetTickClock?.();
            const gp = this.gamepadManager?.getActiveGamepad?.();
            if (gp && this.typingEngine) this.typingEngine.resetInputState(gp);
            return;
        }
        const ps = this.partStates.get(this.bookManager?.currentPartKey);
        this.lastButtons = {};
        this.lastDpad = { up: false, down: false, left: false, right: false };
        this.isModifierHeld = false;

        if (ps && this.typingEngine) {
            ps.activeSlotIndex = Math.max(0, Math.min(ps.activeSlotIndex, Math.max(0, ps.slots.length - 1)));
            const slot = ps.slots[ps.activeSlotIndex];
            if (slot && slot.kind === 'blank') {
                ps.blankCursor = Math.max(0, Math.min(ps.blankCursor, slot.entered.length));
                this.typingEngine.reset(slot.entered);
                this.typingEngine.state.cursor = ps.blankCursor;
                this.lastEngineTextLength = slot.entered.length;
            } else {
                ps.blankCursor = 0;
                this.typingEngine.reset('');
                this.typingEngine.state.cursor = 0;
                this.lastEngineTextLength = 0;
            }
            const gp = this.gamepadManager?.getActiveGamepad?.();
            if (gp) this.typingEngine.resetInputState(gp);
        }
    }

    _commitBlankLeaveMistakeCheck(slot) {
        if (!slot || slot.kind !== 'blank' || !this.playState || this.playState.completed) return;

        const evalRes = this._evalBlank(slot);
        if (evalRes.valid) {
            slot.wasSolvedOnce = true;
            slot.lastWrongSubmission = null;
            return;
        }

        const entered = slot.entered.trim();
        if (entered.length > 0 && entered !== slot.lastWrongSubmission) {
            this.playState.mistakes.blankErrors += 1;
            slot.lastWrongSubmission = entered;
        } else if (entered.length === 0 && slot.wasSolvedOnce && slot.lastWrongSubmission !== '__CLEARED_AFTER_SOLVE__') {
            this.playState.mistakes.blankErrors += 1;
            slot.lastWrongSubmission = '__CLEARED_AFTER_SOLVE__';
        }
    }

    prepareOverviewFromEditor() {
        if (!this.isPlaying()) return false;
        if (this.isPlayingCaptainCrawl()) {
            this.enterLevelBrowser(null, 'captain_crawl');
            return true;
        }
        const ps = this.partStates.get(this.bookManager?.currentPartKey);
        if (!ps) return false;

        const slot = ps.slots[ps.activeSlotIndex];
        if (slot && slot.kind === 'blank') {
            this._commitBlankLeaveMistakeCheck(slot);
            this.pendingCitationSlot = null;
            this.gridOverview?.setLinkTarget?.(null);
        } else if (slot && (slot.kind === 'citation_arriving' || slot.kind === 'citation_leaving')) {
            this.pendingCitationSlot = {
                partKey: ps.partKey,
                slotType: slot.kind,
            };
            this.gridOverview?.setLinkTarget?.(slot.cite ? { ...slot.cite } : null);
        }
    }

    switchAdjacentPart(dx, dy) {
        if (!this.isPlaying() || this.isPlayingCaptainCrawl()) return false;
        const cur = this.bookManager?.getCurrentPart?.();
        if (!cur) return false;

        const tx = cur.x + dx;
        const ty = cur.y + dy;
        const targetPart = this.bookManager.getPart(tx, ty);
        if (!targetPart) {
            this.showNotification?.('No story part there');
            return false;
        }

        const prevPs = this.partStates.get(this.bookManager.currentPartKey);
        if (prevPs) {
            this._commitBlankLeaveMistakeCheck(prevPs.slots[prevPs.activeSlotIndex]);
        }

        this.bookManager.selectPart(tx, ty);
        if (this.overviewMode?.cursor) {
            this.overviewMode.cursor.x = tx;
            this.overviewMode.cursor.y = ty;
        }
        if (this.gridOverview?.setCursor) {
            this.gridOverview.setCursor(tx, ty);
        }

        this.resetEditorState();
        this.renderActivePart();
        this.onIndicatorsUpdate?.();
        this.showNotification?.(`Part: ${targetPart.name} (${tx}, ${ty})`);
        return true;
    }

    _clearReciprocalLink(sourcePs, sourceSlot) {
        if (!sourcePs || !sourceSlot?.cite) return;
        const oldTargetKey = `${sourceSlot.cite.x},${sourceSlot.cite.y}`;
        const targetPs = this.partStates.get(oldTargetKey);
        if (!targetPs) return;

        const reciprocalKind = sourceSlot.kind === 'citation_leaving'
            ? 'citation_arriving'
            : 'citation_leaving';
        const recSlot = targetPs.slots.find((s) => s.kind === reciprocalKind);
        if (recSlot && recSlot.cite && recSlot.cite.x === sourcePs.x && recSlot.cite.y === sourcePs.y) {
            recSlot.cite = null;
            this._syncBookPartContent(oldTargetKey);
        }
    }

    handleCitationInsert(targetX, targetY) {
        if (!this.isPlaying()) return false;

        const pending = this.pendingCitationSlot;
        if (!pending) {
            this.showNotification?.('Jump to a citation slot before citing');
            return false;
        }

        const ps = this.partStates.get(pending.partKey);
        if (!ps) return false;

        const targetKey = `${targetX},${targetY}`;
        if (!this.bookManager.getPart(targetX, targetY)) {
            this.showNotification?.('Select an existing part to cite');
            return false;
        }

        const allowDiagonal = this.playState?.allowDiagonal || false;
        if (!isNeighborCoord({ x: ps.x, y: ps.y }, { x: targetX, y: targetY }, allowDiagonal)) {
            this.showNotification?.(
                allowDiagonal
                    ? 'Only orthogonal or diagonal neighbors can be cited'
                    : 'Only orthogonal neighbors can be cited'
            );
            return false;
        }

        const slot = ps.slots.find((s) => s.kind === pending.slotType);
        if (!slot) return false;

        const prevCite = slot.cite;
        const changedCite = !prevCite || prevCite.x !== targetX || prevCite.y !== targetY;
        if (prevCite && changedCite) {
            this._clearReciprocalLink(ps, slot);
        }

        slot.cite = { x: targetX, y: targetY };

        // Automatically sync reciprocal arriving/leaving citation on the connected part
        const targetPs = this.partStates.get(targetKey);
        if (targetPs) {
            const reciprocalKind = pending.slotType === 'citation_leaving'
                ? 'citation_arriving'
                : 'citation_leaving';
            const recSlot = targetPs.slots.find((s) => s.kind === reciprocalKind);
            if (recSlot) {
                if (recSlot.cite && (recSlot.cite.x !== ps.x || recSlot.cite.y !== ps.y)) {
                    this._clearReciprocalLink(targetPs, recSlot);
                }
                recSlot.cite = { x: ps.x, y: ps.y };
                this._syncBookPartContent(targetKey);
            }
        }

        const coords = this.playState.storyCoords;
        const expected =
            pending.slotType === 'citation_arriving'
                ? coords[ps.storyIndex - 1]
                : coords[ps.storyIndex + 1];

        const isCorrectCite = expected && targetX === expected.x && targetY === expected.y;

        if (!isCorrectCite && changedCite) {
            this.playState.mistakes.badCitations += 1;
        }

        this._syncBookPartContent(ps.partKey);
        this.bookManager.selectPart(ps.x, ps.y);
        if (this.overviewMode?.cursor) {
            this.overviewMode.cursor.x = ps.x;
            this.overviewMode.cursor.y = ps.y;
        }
        this.gridOverview?.setCursor?.(ps.x, ps.y);

        this.pendingCitationSlot = null;
        this.gridOverview?.setLinkTarget?.(null);

        const gp = this.gamepadManager?.getActiveGamepad?.();
        if (gp) this.typingEngine?.resetInputState?.(gp);

        this.onIndicatorsUpdate?.();

        if (this.checkCompletion()) {
            return true;
        }

        this.focusManager.setMode('EDITOR');
        this.resetEditorState();
        this.renderActivePart();
        this.showNotification?.(`Cited (${targetX}, ${targetY})`);
        return true;
    }

    _moveToSlot(ps, nextSlotIdx, fromRightSide = false) {
        const clamped = Math.max(0, Math.min(nextSlotIdx, ps.slots.length - 1));
        if (clamped === ps.activeSlotIndex) return false;

        const prevSlot = ps.slots[ps.activeSlotIndex];
        this._commitBlankLeaveMistakeCheck(prevSlot);

        ps.activeSlotIndex = clamped;
        const nextSlot = ps.slots[clamped];

        if (nextSlot && nextSlot.kind === 'blank') {
            ps.blankCursor = fromRightSide ? nextSlot.entered.length : 0;
            this.typingEngine?.reset?.(nextSlot.entered);
            if (this.typingEngine?.state) {
                this.typingEngine.state.cursor = ps.blankCursor;
            }
            this.lastEngineTextLength = nextSlot.entered.length;
        } else {
            ps.blankCursor = 0;
            this.typingEngine?.reset?.('');
            if (this.typingEngine?.state) {
                this.typingEngine.state.cursor = 0;
            }
            this.lastEngineTextLength = 0;
        }
        return true;
    }

    handleEditorInput(frameInput, gamepad) {
        if (!this.isPlaying() || !frameInput) return;
        if (this.isPlayingCaptainCrawl()) {
            this.captainCrawl.handleEditorInput(frameInput, gamepad);
            return;
        }
        const ps = this.partStates.get(this.bookManager?.currentPartKey);
        const part = this.bookManager?.getCurrentPart?.();
        if (!ps || !part || ps.slots.length === 0) return;

        const buttons = frameInput.buttons || {};
        const dpad = buttons.dpad || {};

        if (!this.gamepadManager.lastButtons) {
            this.gamepadManager.lastButtons = { ...buttons };
            this.lastDpad = { ...dpad };
            return;
        }

        const prevNorth = this.gamepadManager.lastButtons?.north;
        this.isModifierHeld = Boolean(buttons.north);

        if (prevNorth !== buttons.north) {
            const isJoy = frameInput.sticks?.left?.active || false;
            this.focusManager.updateModeIcon(this.typingEngine?.state?.mode || 'BASE', this.isModifierHeld, isJoy);
            this.renderActivePart();
        }

        // Rotate punctuation layer if Both Triggers + Y
        if (frameInput.mode?.bothTriggers && buttons.north && !this.gamepadManager.lastButtons?.north) {
            this.typingEngine?.rotatePunctuationLayer?.();
            this.visualizer?.update?.(
                frameInput,
                'PUNCTUATION',
                this.typingEngine?.mappings,
                this.typingEngine?.state?.punctuationLayer
            );
            this.gamepadManager.lastButtons = { ...buttons };
            return;
        }

        const slot = ps.slots[ps.activeSlotIndex];

        // Y + B -> Follow citation from a citation slot
        if (this.isModifierHeld && buttons.east && !this.gamepadManager.lastButtons?.east) {
            if (slot && (slot.kind === 'citation_arriving' || slot.kind === 'citation_leaving')) {
                if (slot.cite) {
                    const { x: tx, y: ty } = slot.cite;
                    this.pendingCitationSlot = {
                        partKey: ps.partKey,
                        slotType: slot.kind,
                    };
                    this.focusManager.setMode('OVERVIEW');
                    this.overviewMode?.syncInputState?.(frameInput);
                    this.gridOverview?.setLinkTarget?.({ x: tx, y: ty });
                    if (this.overviewMode?.cursor) {
                        this.overviewMode.cursor.x = tx;
                        this.overviewMode.cursor.y = ty;
                    }
                    this.gridOverview?.setCursor?.(part.x, part.y);
                    this.gridOverview?.updateView?.(true);

                    if (typeof requestAnimationFrame === 'function') {
                        requestAnimationFrame(() => {
                            requestAnimationFrame(() => {
                                this.gridOverview?.setCursor?.(tx, ty);
                            });
                        });
                    } else {
                        this.gridOverview?.setCursor?.(tx, ty);
                    }
                    this.showNotification?.(`Following Link to (${tx}, ${ty})`);
                } else {
                    this.showNotification?.('No citation set at this slot');
                }
            } else {
                this.showNotification?.('Move cursor to a citation slot to follow');
            }
            this.gamepadManager.lastButtons = { ...buttons };
            return;
        }

        // D-Pad navigation across editable locations
        const justPressed = (dir) => Boolean(dpad[dir] && !this.lastDpad[dir]);
        let stateChanged = false;

        if (slot && slot.kind === 'blank') {
            if (justPressed('up')) {
                stateChanged = this._moveToSlot(ps, ps.activeSlotIndex - 1, true);
            } else if (justPressed('down')) {
                stateChanged = this._moveToSlot(ps, ps.activeSlotIndex + 1, false);
            } else if (justPressed('left')) {
                if (ps.blankCursor > 0) {
                    ps.blankCursor = stepClusterLeft(slot.entered, ps.blankCursor);
                    stateChanged = true;
                } else {
                    stateChanged = this._moveToSlot(ps, ps.activeSlotIndex - 1, true);
                }
            } else if (justPressed('right')) {
                if (ps.blankCursor < slot.entered.length) {
                    ps.blankCursor = stepClusterRight(slot.entered, ps.blankCursor);
                    stateChanged = true;
                } else {
                    stateChanged = this._moveToSlot(ps, ps.activeSlotIndex + 1, false);
                }
            }
        } else {
            // Citation slot: left/up = previous slot, right/down = next slot
            if (justPressed('left') || justPressed('up')) {
                stateChanged = this._moveToSlot(ps, ps.activeSlotIndex - 1, true);
            } else if (justPressed('right') || justPressed('down')) {
                stateChanged = this._moveToSlot(ps, ps.activeSlotIndex + 1, false);
            }
        }

        this.lastDpad = { ...dpad };

        const activeSlot = ps.slots[ps.activeSlotIndex];

        // Citation slot: allow deleting/backspacing citation (clears both sides), block typing
        if (!activeSlot || activeSlot.kind !== 'blank') {
            if (!this.isModifierHeld && activeSlot && activeSlot.cite) {
                const delCitePressed =
                    (buttons.west && !this.gamepadManager.lastButtons?.west) ||
                    (buttons.lb && !this.gamepadManager.lastButtons?.lb);
                if (delCitePressed) {
                    this._clearReciprocalLink(ps, activeSlot);
                    activeSlot.cite = null;
                    this._syncBookPartContent(ps.partKey);
                    stateChanged = true;
                    this.onIndicatorsUpdate?.();
                    this.showNotification?.('Citation removed');
                }
            }
            if (stateChanged) {
                this.renderActivePart();
            }
            this.visualizer?.update?.(
                frameInput,
                this.typingEngine?.state?.mode || 'BASE',
                this.typingEngine?.mappings,
                this.typingEngine?.state?.punctuationLayer
            );
            this.gamepadManager.lastButtons = { ...buttons };
            return;
        }

        // Blank slot: Y + LB -> Delete word backwards
        if (buttons.lb && this.isModifierHeld && !this.gamepadManager.lastButtons?.lb) {
            const content = activeSlot.entered;
            const cur = ps.blankCursor;
            let target = cur - 1;
            while (target > 0 && /\s/.test(content[target - 1])) target--;
            while (target > 0 && !/\s/.test(content[target - 1])) target--;
            if (target < cur) {
                activeSlot.entered = content.slice(0, target) + content.slice(cur);
                ps.blankCursor = target;
                this._syncAfterBlankEdit(ps, activeSlot);
                stateChanged = true;
            }
            this.gamepadManager.lastButtons = { ...buttons };
            if (stateChanged) {
                this.renderActivePart();
                this.onIndicatorsUpdate?.();
            }
            return;
        }

        // Command Layer Guard (when Y modifier held alone)
        if (this.isModifierHeld) {
            if (stateChanged) this.renderActivePart();
            this.gamepadManager.lastButtons = { ...buttons };
            return;
        }

        // Typing inside active blank
        if (this.typingEngine) {
            if (this.typingEngine.state) {
                this.typingEngine.state.cursor = ps.blankCursor;
            }
            const engineState = this.typingEngine.processFrame(gamepad);
            if (engineState) {
                if (engineState.action === 'DELETE_FORWARD') {
                    if (ps.blankCursor < activeSlot.entered.length) {
                        const deleteEnd = stepClusterRight(activeSlot.entered, ps.blankCursor);
                        activeSlot.entered =
                            activeSlot.entered.slice(0, ps.blankCursor) +
                            activeSlot.entered.slice(deleteEnd);
                        this._syncAfterBlankEdit(ps, activeSlot);
                        stateChanged = true;
                    }
                } else {
                    const result = this.processTextChange(
                        activeSlot.entered,
                        ps.blankCursor,
                        engineState.text,
                        this.lastEngineTextLength,
                        null
                    );

                    if (result.diff !== 0) {
                        // Prevent newlines / tabs from corrupting inline blanks
                        const cleaned = result.newContent.replace(/[\r\n\t]/g, '');
                        const deltaRemoved = result.newContent.length - cleaned.length;
                        activeSlot.entered = cleaned;
                        ps.blankCursor = Math.max(0, Math.min(cleaned.length, result.newCursor - deltaRemoved));
                        this._syncAfterBlankEdit(ps, activeSlot);
                        stateChanged = true;
                    }
                }

                this.visualizer?.update?.(
                    frameInput,
                    engineState.mode,
                    this.typingEngine.mappings,
                    this.typingEngine.state?.punctuationLayer
                );
                const isJoy = frameInput.sticks?.left?.active || false;
                this.focusManager.updateModeIcon(engineState.mode, this.isModifierHeld, isJoy);
            }
        }

        if (stateChanged) {
            this._syncBookPartContent(ps.partKey);
            const isWin = this.checkCompletion();
            if (!isWin) {
                this.renderActivePart();
                this.onIndicatorsUpdate?.();
            }
        } else {
            // Re-render if pending syllable changed while holding joystick
            const pending = this.typingEngine?.getFormattedSyllable?.() || '';
            if (pending !== (this._lastPendingSyl || '')) {
                this._lastPendingSyl = pending;
                this.renderActivePart();
            }
        }

        this.gamepadManager.lastButtons = { ...buttons };
    }

    _syncAfterBlankEdit(ps, activeSlot) {
        if (this._evalBlank(activeSlot).valid) {
            activeSlot.wasSolvedOnce = true;
            activeSlot.lastWrongSubmission = null;
        }
        this.typingEngine?.reset?.(activeSlot.entered);
        if (this.typingEngine?.state) {
            this.typingEngine.state.cursor = ps.blankCursor;
        }
        this.lastEngineTextLength = activeSlot.entered.length;
    }

    checkCompletion() {
        if (!this.isPlaying() || !this.playState || this.playState.completed) {
            return false;
        }

        const connStatus = this.getConnectionsStatus();
        const blankErrors = this.countTotalBlankErrors();

        if (connStatus.correctCount === connStatus.totalCount && blankErrors === 0) {
            this._handleVictory();
            return true;
        }
        return false;
    }

    _computeFitView() {
        const coords = this.playState?.storyCoords || [];
        if (coords.length === 0) {
            return { cx: 0, cy: 0, zoom: 1.0 };
        }
        let minX = Infinity;
        let maxX = -Infinity;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const c of coords) {
            if (c.x < minX) minX = c.x;
            if (c.x > maxX) maxX = c.x;
            if (c.y < minY) minY = c.y;
            if (c.y > maxY) maxY = c.y;
        }

        const cx = Math.round((minX + maxX) / 2);
        const cy = Math.round((minY + maxY) / 2);

        const partW = this.gridOverview?.PART_WIDTH || 200;
        const partH = this.gridOverview?.PART_HEIGHT || 250;
        const gap = this.gridOverview?.GAP || 50;

        const spanW = (maxX - minX + 1.5) * (partW + gap);
        const spanH = (maxY - minY + 1.5) * (partH + gap);

        const vw = (typeof window !== 'undefined' && window.innerWidth) || 1280;
        const vh = (typeof window !== 'undefined' && window.innerHeight) || 800;

        const zoom = Math.max(0.2, Math.min(1.0, Number(Math.min(vw / spanW, vh / spanH).toFixed(2))));
        return { cx, cy, zoom };
    }

    _handleVictory() {
        this.playState.completed = true;
        this.playState.elapsedMs = Math.max(0, Date.now() - this.playState.startTime);

        const isDiagonal = this.playState.allowDiagonal;
        const levelKey = this.playState.levelKey;
        const levelWs = this.playState.writingSystem || this.playState.levelWritingSystem || this.settings.writingSystem || 'Latin';
        const progressKey = this._getProgressKey(levelKey, levelWs);
        const prev = this.progress[progressKey] || {};
        this.progress[progressKey] = {
            ortho: Boolean(prev.ortho || !isDiagonal),
            diagonal: Boolean(prev.diagonal || isDiagonal),
        };
        this._saveProgress();

        const { cx, cy, zoom } = this._computeFitView();

        this.pendingCitationSlot = null;
        this.gridOverview?.setLinkTarget?.(null);

        if (this.overviewMode) {
            this.overviewMode.zoomLevel = zoom;
            this.overviewMode.cursor.x = cx;
            this.overviewMode.cursor.y = cy;
        }
        if (this.gridOverview) {
            this.gridOverview.setZoom(zoom);
            this.gridOverview.setCursor(cx, cy);
        }

        this.focusManager.setMode('OVERVIEW');
        this.gridOverview?.updateView?.(true);
        this.onIndicatorsUpdate?.();

        const summary = {
            levelName: this.playState.levelName,
            elapsedMs: this.playState.elapsedMs,
            badCitations: this.playState.mistakes.badCitations,
            blankErrors: this.playState.mistakes.blankErrors,
            totalMistakes: this.playState.mistakes.badCitations + this.playState.mistakes.blankErrors,
            connections: this.playState.connections,
            isDiagonal,
        };

        const showVictoryModal = () => {
            if (!this.isPlaying() || !this.playState?.completed || !this.storyCompleteModal) return;
            const gp = this.gamepadManager?.getActiveGamepad?.();
            const currentInput = (gp && this.typingEngine?.mapper) ? this.typingEngine.mapper.map(gp) : null;
            this.storyCompleteModal.setSummary(summary);
            this.storyCompleteModal.open(currentInput);
            this.focusManager.setMode('GAME_MODAL');
        };

        if (this.victoryModalDelayMs <= 0) {
            showVictoryModal();
        } else {
            this._clearVictoryTimer();
            this._victoryTimer = setTimeout(showVictoryModal, this.victoryModalDelayMs);
        }
    }
}
