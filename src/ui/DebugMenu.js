import { SubMenu } from './SubMenu.js';
import { GITHUB_REPO_URL } from './LevelSubmitModal.js';
import { logger } from '../utils/DebugLogger.js';

export const MAX_ISSUE_URL_LENGTH = 6500;

export class DebugMenu extends SubMenu {
    constructor({ settingsManager = null } = {}) {
        super('debug-menu-modal', 'Debug Menu');
        this.settingsManager = settingsManager;
        this.debugEnabled = settingsManager?.config?.debug ?? true;
        this.onActionCallback = null;
        this.onToggleDebugCallback = null;

        this.options = [
            {
                key: 'debug',
                label: 'Developer Mode',
                type: 'toggle',
                icon: '<i class="fa-solid fa-bug"></i>',
            },
            {
                key: 'copy_logs',
                label: 'Copy to Clipboard',
                type: 'action',
                icon: '<i class="fa-regular fa-copy"></i>',
            },
            {
                key: 'submit_issue',
                label: 'Submit issue ticket',
                type: 'action',
                icon: '<i class="fa-solid fa-ticket"></i>',
            },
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

    set onToggleDebug(cb) {
        this.onToggleDebugCallback = cb;
    }

    get onToggleDebug() {
        return this.onToggleDebugCallback;
    }

    getDebugEnabled() {
        if (this.settingsManager?.config) {
            return Boolean(this.settingsManager.config.debug);
        }
        return Boolean(this.debugEnabled);
    }

    toggleDebugMode() {
        if (this.settingsManager?.config) {
            const next = !this.settingsManager.config.debug;
            this.settingsManager.config.debug = next;
            this.debugEnabled = next;
            this.render();
            this.settingsManager.onUpdate?.(this.settingsManager.config);
            this.settingsManager.saveSettings?.();
            this.onToggleDebugCallback?.(next);
            return next;
        }

        this.debugEnabled = !this.debugEnabled;
        this.render();
        this.onToggleDebugCallback?.(this.debugEnabled);
        return this.debugEnabled;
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

    onLeft(option) {
        if (option?.type === 'toggle') {
            this.toggleDebugMode();
        }
    }

    onRight(option) {
        if (option?.type === 'toggle') {
            this.toggleDebugMode();
        }
    }

    onConfirm(item) {
        if (!item) return;
        if (item.key === 'done') {
            this.close();
            return;
        }
        if (item.key === 'debug' || item.type === 'toggle') {
            this.toggleDebugMode();
            return;
        }
        this.close();
        this.onActionCallback?.(item.key);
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
        if (opt.type === 'toggle') {
            const val = this.getDebugEnabled();
            const valueDisplay = val
                ? '<i class="fa-solid fa-toggle-on" style="color:var(--color-accent)"></i>'
                : '<i class="fa-solid fa-toggle-off" style="color:#666"></i>';
            return `
                <span class="settings-label">${opt.icon ? `${opt.icon} ` : ''}${opt.label}</span>
                <span style="flex:1;"></span>
                ${valueDisplay}
            `;
        }
        return super.renderItemContent(opt);
    }

    getFooter() {
        return `<div class="modal-footer"><i class="fa-solid fa-arrows-up-down icon-purple"></i> Select&emsp;<i class="fa-solid fa-a icon-green"></i> Confirm&emsp;<i class="fa-solid fa-square-caret-right icon-grey"></i> Start</div>`;
    }

    buildIssueUrl({
        loggerInstance = logger,
        title = '[Bug Report] Debug Logs',
        context = {},
        maxUrlLength = MAX_ISSUE_URL_LENGTH,
    } = {}) {
        const activeGp = context.activeGamepad
            ? `${context.activeGamepad.id} [index: ${context.activeGamepad.index}, mapping: ${context.activeGamepad.mapping || 'none'}]`
            : 'None';
        const connectedList = Array.isArray(context.connectedGamepads) && context.connectedGamepads.length > 0
            ? context.connectedGamepads
                .map((gp) => `[${gp.index}] ${gp.id} (mapping: ${gp.mapping || 'none'})`)
                .join('; ')
            : 'None';

        const headerLines = [
            '### Description',
            '<!-- Describe what happened here -->',
            '',
            '### Environment & Controller State',
            `- **Timestamp:** ${new Date().toISOString()}`,
            `- **Active Gamepad:** ${activeGp}`,
            `- **Connected Gamepads:** ${connectedList}`,
            `- **Locked Index:** ${context.lockedIndex ?? 'null'}`,
            `- **Developer Mode:** ${context.developerMode ? 'On' : 'Off'}`,
            `- **User Agent:** ${context.userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown')}`,
            '',
            '### Recent Devlogs',
            '```text',
        ];
        const footerLines = ['```'];

        const buildUrlForLogsText = (logsText) => {
            const body = [...headerLines, logsText, ...footerLines].join('\n');
            return `${GITHUB_REPO_URL}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
        };

        const entries = loggerInstance?.getFormattedEntries
            ? loggerInstance.getFormattedEntries()
            : (loggerInstance?.export ? loggerInstance.export().split('\n').filter(Boolean) : []);

        if (entries.length === 0) {
            return buildUrlForLogsText('(no devlogs recorded yet)');
        }

        const kept = [];
        for (let i = entries.length - 1; i >= 0; i--) {
            const candidate = [entries[i], ...kept];
            const remaining = entries.length - candidate.length;
            const prefix = remaining > 0
                ? `... (showing last ${candidate.length} of ${entries.length} devlog entries)\n`
                : '';
            const candidateUrl = buildUrlForLogsText(prefix + candidate.join('\n'));
            if (candidateUrl.length > maxUrlLength) {
                if (kept.length === 0) {
                    const fallbackLine = entries[i].slice(0, 300) + '...';
                    return buildUrlForLogsText(fallbackLine);
                }
                break;
            }
            kept.unshift(entries[i]);
        }

        const omitted = entries.length - kept.length;
        const prefix = omitted > 0
            ? `... (showing last ${kept.length} of ${entries.length} devlog entries)\n`
            : '';
        return buildUrlForLogsText(prefix + kept.join('\n'));
    }
}
