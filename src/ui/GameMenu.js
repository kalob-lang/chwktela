import { SubMenu } from './SubMenu.js';
import { getAvailableGameWritingSystems } from '../games/gameLevels.js';

export const GAME_SETTINGS_STORAGE_KEY = 'chwktela_game_settings';

export const CAPTAIN_CRAWL_TARGET_WPM = {
    Easy: 8,
    Medium: 16,
    Hard: 26,
};

export class GameMenu extends SubMenu {
    constructor() {
        super('game-menu-modal', 'Games');
        this.onActionCallback = null;
        this.onConfigChangeCallback = null;
        this.isInGame = false;
        this.isPlayingLevel = false;
        this.activeGame = 'story_solver';
        this.availableWritingSystems = getAvailableGameWritingSystems();

        this.config = {
            connections: 'Orthogonal Only', // 'Orthogonal Only' | 'Orthogonal & Diagonal'
            difficulty: 'Easy', // 'Easy' | 'Medium' | 'Hard'
            blanks: 'Answer', // 'Answer' | 'Clue' | 'Empty'
            writingSystem: this.availableWritingSystems[0] || 'Latin',
        };

        this.loadConfig();
        this._buildOptions();
    }

    loadConfig() {
        try {
            if (typeof localStorage === 'undefined') return;
            const raw = localStorage.getItem(GAME_SETTINGS_STORAGE_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (['Orthogonal Only', 'Orthogonal & Diagonal'].includes(parsed.connections)) {
                this.config.connections = parsed.connections;
            }
            if (['Easy', 'Medium', 'Hard'].includes(parsed.difficulty)) {
                this.config.difficulty = parsed.difficulty;
            }
            if (['Answer', 'Clue', 'Empty'].includes(parsed.blanks)) {
                this.config.blanks = parsed.blanks;
            }
            if (this.availableWritingSystems.includes(parsed.writingSystem)) {
                this.config.writingSystem = parsed.writingSystem;
            }
        } catch (e) {
            console.warn('[GameMenu] Failed to load config:', e);
        }
    }

    saveConfig() {
        try {
            if (typeof localStorage === 'undefined') return;
            localStorage.setItem(GAME_SETTINGS_STORAGE_KEY, JSON.stringify(this.config));
        } catch (e) {
            console.warn('[GameMenu] Failed to save config:', e);
        }
    }

    setInGame(inGame) {
        this.setGameState({ isActive: inGame, isPlaying: this.isPlayingLevel });
    }

    setGameState({ isActive = false, isPlaying = false, gameType = null } = {}) {
        this.isInGame = Boolean(isActive);
        this.isPlayingLevel = Boolean(isPlaying);
        if (gameType) {
            this.activeGame = gameType;
        } else if (!isActive) {
            this.activeGame = 'story_solver';
        }
        this._buildOptions();
        if (this.isOpen) this.render();
    }

    _buildOptions() {
        const primaryActions = this.isPlayingLevel
            ? [
                {
                    key: 'exit_level',
                    label: 'Exit Level',
                    type: 'action',
                    icon: '<i class="fa-solid fa-arrow-left"></i>',
                },
            ]
            : [
                {
                    key: 'story_solver',
                    label: 'Play Story Solver',
                    type: 'action',
                    icon: '<i class="fa-brands fa-space-awesome"></i>',
                },
                {
                    key: 'captain_crawl',
                    label: 'Play Captain Crawl',
                    type: 'action',
                    icon: '<i class="fa-solid fa-scroll"></i>',
                },
            ];

        this.options = [
            {
                key: 'connections',
                label: 'Connections',
                type: 'select',
                values: ['Orthogonal Only', 'Orthogonal & Diagonal'],
            },
            {
                key: 'difficulty',
                label: 'Crawl Difficulty',
                type: 'select',
                values: ['Easy', 'Medium', 'Hard'],
            },
            {
                key: 'blanks',
                label: 'Blanks',
                type: 'select',
                values: ['Answer', 'Clue', 'Empty'],
            },
            {
                key: 'writingSystem',
                label: 'Writing System',
                type: 'select',
                values: this.availableWritingSystems,
            },
            ...primaryActions,
            ...(this.isInGame
                ? [
                    {
                        key: 'exit_game',
                        label: this.activeGame === 'captain_crawl' ? 'Exit Captain Crawl' : 'Exit Story Solver',
                        type: 'action',
                        icon: '<i class="fa-solid fa-door-open"></i>',
                    },
                ]
                : []),
            {
                key: 'done',
                label: 'Done',
                type: 'action',
                className: 'done-btn',
                icon: '<i class="fa-solid fa-check"></i>',
            },
        ];
    }

    set onAction(cb) {
        this.onActionCallback = cb;
    }

    get onAction() {
        return this.onActionCallback;
    }

    set onConfigChange(cb) {
        this.onConfigChangeCallback = cb;
    }

    get onConfigChange() {
        return this.onConfigChangeCallback;
    }

    open(initialInput) {
        this._buildOptions();
        if (!this.isOpen) {
            this.toggle(initialInput);
        } else if (initialInput && initialInput.buttons) {
            this.debounceCounter = 15;
            this.lastButtons = { ...initialInput.buttons };
            this.lastDpad = { ...(initialInput.buttons.dpad || {}) };
        }
    }

    onOpen() {
        this.selectedIndex = 0;
    }

    onLeft(option) {
        if (option?.type === 'select') {
            this.adjustSelect(option, -1);
        }
    }

    onRight(option) {
        if (option?.type === 'select') {
            this.adjustSelect(option, 1);
        }
    }

    adjustSelect(option, dir) {
        const currIdx = option.values.indexOf(this.config[option.key]);
        const nextIdx = (currIdx + dir + option.values.length) % option.values.length;
        this.config[option.key] = option.values[nextIdx];
        this.saveConfig();
        this.render();
        this.onConfigChangeCallback?.({ ...this.config });
    }

    onConfirm(item) {
        if (!item) return;
        if (item.key === 'done') {
            this.close();
            return;
        }
        if (item.type === 'select') {
            this.adjustSelect(item, 1);
            return;
        }
        this.close(false);
        this.onActionCallback?.(item.key, { ...this.config });
    }

    close(triggerOnClose = true) {
        if (!this.isOpen) return;
        this.isOpen = false;
        if (triggerOnClose) {
            this.onClose();
        }
        this.render();
    }

    renderItemContent(opt) {
        if (opt.type === 'select') {
            const val = this.config[opt.key];
            const displayVal =
                opt.key === 'difficulty' && CAPTAIN_CRAWL_TARGET_WPM[val]
                    ? `${val} (${CAPTAIN_CRAWL_TARGET_WPM[val]} WPM)`
                    : val;
            return `
                <span class="settings-label">${opt.label}</span>
                <span style="flex:1;"></span>
                <span class="settings-value">${displayVal}</span>
            `;
        }
        return super.renderItemContent(opt);
    }

    getFooter() {
        return `<div class="modal-footer"><i class="fa-solid fa-arrows-up-down icon-purple"></i> Select&emsp;<i class="fa-solid fa-arrows-left-right icon-purple"></i> Toggle&emsp;<i class="fa-solid fa-a icon-green"></i> Confirm&emsp;<i class="fa-solid fa-square-caret-right icon-grey"></i> Start</div>`;
    }
}
