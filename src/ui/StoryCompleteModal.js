import { SubMenu } from './SubMenu.js';

export function formatDuration(ms) {
    const totalSeconds = Math.max(0, Math.round((ms || 0) / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    const secsStr = String(seconds).padStart(2, '0');
    if (minutes >= 60) {
        const hours = Math.floor(minutes / 60);
        const minsRem = String(minutes % 60).padStart(2, '0');
        return `${hours}:${minsRem}:${secsStr}`;
    }
    return `${minutes}:${secsStr}`;
}

export class StoryCompleteModal extends SubMenu {
    constructor() {
        super('story-complete-modal', 'Story Solved!');
        this.summary = null;
        this.onActionCallback = null;

        this.options = [
            {
                key: 'play_again',
                label: 'Play Again (New Knot)',
                icon: '<i class="fa-solid fa-rotate-right"></i>',
            },
            {
                key: 'level_browser',
                label: 'Back to Level Browser',
                icon: '<i class="fa-solid fa-table-cells"></i>',
            },
            {
                key: 'exit_game',
                label: 'Exit Games',
                className: 'done-btn',
                icon: '<i class="fa-solid fa-door-open"></i>',
            },
        ];
    }

    set onAction(cb) {
        this.onActionCallback = cb;
    }

    get onAction() {
        return this.onActionCallback;
    }

    setSummary(summary) {
        this.summary = summary;
        if (summary?.gameType === 'captain_crawl') {
            this.title = summary.outcome === 'gameover' ? 'Game Over — Scrolled Off!' : 'Crawl Complete!';
            if (this.options[0]) {
                this.options[0].label = 'Play Again';
            }
        } else {
            this.title = 'Story Solved!';
            if (this.options[0]) {
                this.options[0].label = 'Play Again (New Knot)';
            }
        }
    }

    open(initialInput) {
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

    onConfirm(item) {
        if (!item) return;
        this.close(false);
        this.onActionCallback?.(item.key);
    }

    close(triggerOnClose = true) {
        if (!this.isOpen) return;
        this.isOpen = false;
        if (triggerOnClose) {
            this.onClose(this.lastInput || null);
        }
        this.render();
    }

    getFooter() {
        if (!this.summary) return '';

        if (this.summary.gameType === 'captain_crawl') {
            const {
                levelName = 'Crawl',
                outcome = 'completed',
                difficulty = 'Easy',
                targetWpm = 8,
                blanks = 'Answer',
                wpm = 0,
                elapsedMs = 0,
                errors = 0,
                accuracy = 100,
                score = 0,
                surgeCount = 0,
                trophy = null,
            } = this.summary;

            let badgeIcon = '<i class="fa-solid fa-scroll" style="color: #94a3b8;"></i>';
            let trophyText = `No trophy (need ${8}+ WPM)`;
            if (outcome === 'gameover') {
                badgeIcon = '<i class="fa-solid fa-triangle-exclamation" style="color: #ff5577;"></i>';
                trophyText = 'Failed (Prompt truncated at top)';
            } else if (trophy === 'gold') {
                badgeIcon = '<i class="fa-solid fa-trophy" style="color: #ffd700;"></i>';
                trophyText = 'Gold Trophy';
            } else if (trophy === 'silver') {
                badgeIcon = '<i class="fa-solid fa-trophy" style="color: #d8dee9;"></i>';
                trophyText = 'Silver Trophy';
            } else if (trophy === 'bronze') {
                badgeIcon = '<i class="fa-solid fa-trophy" style="color: #cd7f32;"></i>';
                trophyText = 'Bronze Trophy';
            }

            const roundedWpm = Number(wpm || 0).toFixed(1);
            const surgeText = surgeCount > 0 ? ` (${surgeCount} Surge${surgeCount === 1 ? '' : 's'})` : '';

            return `
                <div class="story-complete-stats">
                    <div class="story-stat-row">
                        <span>Level</span>
                        <strong>${badgeIcon} ${levelName}</strong>
                    </div>
                    <div class="story-stat-row">
                        <span>Result</span>
                        <strong>${trophyText}</strong>
                    </div>
                    <div class="story-stat-row">
                        <span>WPM &amp; Time</span>
                        <strong>${roundedWpm} WPM &middot; ${formatDuration(elapsedMs)}</strong>
                    </div>
                    <div class="story-stat-row">
                        <span>Errors &amp; Accuracy</span>
                        <strong>${errors} error${errors === 1 ? '' : 's'} (${accuracy}%)</strong>
                    </div>
                    <div class="story-stat-row">
                        <span>Score &amp; Mode</span>
                        <strong>${score}${surgeText} &middot; ${difficulty} (${targetWpm} WPM) / ${blanks}</strong>
                    </div>
                </div>
            `;
        }

        const {
            levelName = 'Story',
            elapsedMs = 0,
            totalMistakes = 0,
            badCitations = 0,
            blankErrors = 0,
            connections = 'Orthogonal Only',
            isDiagonal = false,
        } = this.summary;

        const badgeIcon = isDiagonal
            ? '<i class="fa-solid fa-asterisk" style="color: #ffd700;"></i>'
            : '<i class="fa-solid fa-plus" style="color: #d8dee9;"></i>';

        return `
            <div class="story-complete-stats">
                <div class="story-stat-row">
                    <span>Level</span>
                    <strong>${badgeIcon} ${levelName}</strong>
                </div>
                <div class="story-stat-row">
                    <span>Connections</span>
                    <strong>${connections}</strong>
                </div>
                <div class="story-stat-row">
                    <span>Time</span>
                    <strong>${formatDuration(elapsedMs)}</strong>
                </div>
                <div class="story-stat-row">
                    <span>Mistakes</span>
                    <strong>${totalMistakes} (${badCitations} citations, ${blankErrors} blanks)</strong>
                </div>
            </div>
        `;
    }
}
