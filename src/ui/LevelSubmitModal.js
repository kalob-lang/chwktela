import { SubMenu } from './SubMenu.js';

export const GITHUB_REPO_URL = 'https://github.com/kalob-lang/chwktela';

export class LevelSubmitModal extends SubMenu {
    constructor() {
        super('level-submit-modal', 'Submit Level');
        this.levelData = null;
        this.onActionCallback = null;

        this.options = [
            {
                key: 'github_issue',
                label: 'Open GitHub Issue Ticket',
                icon: '<i class="fa-solid fa-ticket"></i>',
            },
            {
                key: 'github_pr',
                label: 'Open GitHub PR (Edit Levels JSON)',
                icon: '<i class="fa-solid fa-code-pull-request"></i>',
            },
            {
                key: 'copy_json',
                label: 'Copy Level Payload',
                icon: '<i class="fa-regular fa-copy"></i>',
            },
            {
                key: 'done',
                label: 'Cancel',
                className: 'done-btn',
                icon: '<i class="fa-solid fa-xmark"></i>',
            },
        ];
    }

    setLevelData(data) {
        this.levelData = data;
    }

    set onAction(cb) {
        this.onActionCallback = cb;
    }

    get onAction() {
        return this.onActionCallback;
    }

    buildIssueUrl() {
        const name = this.levelData?.name || 'New Story Solver Level';
        const key = this.levelData?.partKey || '0,0';
        const content = this.levelData?.content || '';
        const writingSystem = this.levelData?.writingSystem || 'Latin';
        const levelsFileName = this.levelData?.levelsFileName || 'storySolverLevels.json';
        const title = `[Story Solver Level] ${name}`;
        const jsonSnippet = JSON.stringify({
            [key]: {
                name,
                cursor: 0,
                content,
            },
        }, null, 2);

        const body = [
            `### Story Solver Level Submission`,
            ``,
            `**Level Name:** ${name}`,
            `**Writing System:** ${writingSystem}`,
            `**Suggested Coordinate:** \`${key}\``,
            ``,
            `#### Raw Level Syntax`,
            '```text',
            content,
            '```',
            ``,
            `#### \`${levelsFileName}\` Entry`,
            '```json',
            jsonSnippet,
            '```',
        ].join('\n');

        return `${GITHUB_REPO_URL}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}&labels=${encodeURIComponent('story-solver-level')}`;
    }

    buildPrUrl() {
        const levelsFileName = this.levelData?.levelsFileName || 'storySolverLevels.json';
        return `${GITHUB_REPO_URL}/edit/main/src/games/${levelsFileName}`;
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
        if (item.key === 'done') {
            this.close();
            return;
        }
        this.close(false);
        this.onActionCallback?.(item.key, this.levelData, {
            issueUrl: this.buildIssueUrl(),
            prUrl: this.buildPrUrl(),
        });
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
        const name = this.levelData?.name ? `"${this.levelData.name}"` : '';
        return `<div class="modal-footer">Level ${name} &mdash; <i class="fa-solid fa-a icon-green"></i> Select&emsp;<i class="fa-solid fa-square-caret-right icon-grey"></i> Close</div>`;
    }
}
