import { TextEntryMode } from './TextEntryMode.js';
import { getOrderedPartEntries } from '../book/partOrder.js';

const CITATION_REGEX = /\{\{cite:-?\d+,-?\d+\}\}/g;

export class FindingMode extends TextEntryMode {
    constructor(deps) {
        super(deps);
        this.bookManager = deps.bookManager;
        this.focusManager = deps.focusManager;
        this.gridOverview = deps.gridOverview;
        this.overviewMode = deps.overviewMode;
        this.gamepadManager = deps.gamepadManager;
        this.renderer = deps.renderer;
        this.visualSelectMode = deps.visualSelectMode;
        this.showNotification = deps.showNotification;
        this.onReturnToSearchMenu = deps.onReturnToSearchMenu;
        this.onIndicatorsUpdate = deps.onIndicatorsUpdate;

        this.scope = 'part'; // 'part' | 'book'
        this.query = '';
        this.queryCursor = 0;
        this.results = [];
        this.currentResultIndex = -1;
        this.hasSearched = false;
        this.activeMatch = null; // { partKey, x, y, from, to }

        this.lastEngineTextLength = 0;
        this.lastButtons = {};
        this.lastDpad = { up: false, down: false, left: false, right: false };
        this._lastGutterSignature = null;
    }

    _getGutterElement() {
        return typeof document !== 'undefined' ? document.getElementById('finding-gutter') : null;
    }

    _escapeHtml(str) {
        return (str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/ /g, '&nbsp;');
    }

    _consumeVisualSelectionText() {
        if (!this.visualSelectMode || this.visualSelectMode.anchor === null || this.visualSelectMode.anchor === undefined) {
            return '';
        }
        const part = this.bookManager?.getCurrentPart?.();
        if (!part) return '';

        const currentCursor = part.cursor ?? (part.content?.length || 0);
        const selected = this.visualSelectMode._getSelectionText
            ? this.visualSelectMode._getSelectionText(part, currentCursor)
            : '';

        if (selected && selected.length > 0) {
            this.visualSelectMode.anchor = null;
            return selected;
        }
        return '';
    }

    _syncTypingEngineToQuery() {
        if (!this.typingEngine) return;
        this.typingEngine.reset?.(this.query);
        if (this.typingEngine.state) {
            this.typingEngine.state.cursor = this.queryCursor;
        }
        this.lastEngineTextLength = this.query.length;
    }

    enter(scope = 'part', initialInput = null) {
        this.scope = scope === 'book' ? 'book' : 'part';

        const selectedText = this._consumeVisualSelectionText();
        if (selectedText) {
            this.query = selectedText;
            this.queryCursor = selectedText.length;
        } else {
            this.queryCursor = Math.max(0, Math.min(this.queryCursor, this.query.length));
        }

        this.results = [];
        this.currentResultIndex = -1;
        this.hasSearched = false;
        this.activeMatch = null;
        this._lastGutterSignature = null;

        this.lastButtons = { ...(initialInput?.buttons || {}) };
        this.lastDpad = { ...(initialInput?.buttons?.dpad || {}) };

        const gp = this.gamepadManager?.getActiveGamepad?.();
        if (gp) this.typingEngine?.resetInputState?.(gp);
        this._syncTypingEngineToQuery();

        this.focusManager.setMode('FINDING');
        this._renderCurrentState(true);
    }

    setScope(newScope) {
        const normalized = newScope === 'book' ? 'book' : 'part';
        if (this.scope === normalized) return;
        this.scope = normalized;
        this._lastGutterSignature = null;

        if (this.hasSearched && this.query) {
            this.performSearch('forward');
        } else {
            this.results = [];
            this.currentResultIndex = -1;
            this.activeMatch = null;
            this._renderCurrentState(true);
        }
    }

    clearSearch() {
        this.query = '';
        this.queryCursor = 0;
        this.results = [];
        this.currentResultIndex = -1;
        this.hasSearched = false;
        this.activeMatch = null;
        this._lastGutterSignature = null;
        this._syncTypingEngineToQuery();
        this._renderCurrentState(true);
    }

    _findMatchesInContent(content, query) {
        if (!content || !query) return [];

        const fold = (s) => s.toLowerCase();
        const foldedContent = fold(content);
        const foldedQuery = fold(query);
        const useFolded = foldedContent.length === content.length && foldedQuery.length === query.length;

        const haystack = useFolded ? foldedContent : content;
        const needle = useFolded ? foldedQuery : query;
        const skipCitations = !query.includes('{') && !query.includes('}');

        const citationSpans = [];
        if (skipCitations) {
            CITATION_REGEX.lastIndex = 0;
            let citeMatch;
            while ((citeMatch = CITATION_REGEX.exec(content)) !== null) {
                citationSpans.push({
                    from: citeMatch.index,
                    to: citeMatch.index + citeMatch[0].length,
                });
            }
        }

        const matches = [];
        let pos = 0;
        while (pos <= haystack.length - needle.length) {
            const idx = haystack.indexOf(needle, pos);
            if (idx === -1) break;

            const from = idx;
            const to = idx + needle.length;
            const overlapsCitation = citationSpans.some((c) => from < c.to && to > c.from);

            if (!overlapsCitation) {
                matches.push({ from, to });
            }
            pos = Math.max(to, idx + 1);
        }

        return matches;
    }

    _collectResults() {
        if (!this.bookManager || !this.query) return [];

        if (this.scope === 'part') {
            const part = this.bookManager.getCurrentPart();
            const partKey = this.bookManager.currentPartKey;
            if (!part) return [];

            return this._findMatchesInContent(part.content || '', this.query).map((m) => ({
                ...m,
                partKey,
                x: part.x,
                y: part.y,
            }));
        }

        const entries = getOrderedPartEntries(this.bookManager);
        const all = [];
        for (const entry of entries) {
            const partMatches = this._findMatchesInContent(entry.part?.content || '', this.query);
            for (const m of partMatches) {
                all.push({
                    ...m,
                    partKey: entry.key,
                    x: entry.x,
                    y: entry.y,
                });
            }
        }
        return all;
    }

    performSearch(direction = 'forward') {
        if (!this.query) {
            this.showNotification?.('Enter search text');
            return false;
        }

        this.results = this._collectResults();
        this.hasSearched = true;
        this._lastGutterSignature = null;

        if (this.results.length === 0) {
            this.currentResultIndex = -1;
            this.activeMatch = null;
            this._renderCurrentState(true);
            this.showNotification?.('No results found');
            return false;
        }

        const curPartKey = this.bookManager?.currentPartKey;
        const curPart = this.bookManager?.getCurrentPart?.();
        const curCursor = curPart?.cursor ?? 0;

        const orderedKeys =
            this.scope === 'part'
                ? [curPartKey]
                : getOrderedPartEntries(this.bookManager).map((e) => e.key);
        const curPartRank = orderedKeys.indexOf(curPartKey);

        let targetIdx = -1;

        if (direction === 'forward') {
            const isAtActiveStart =
                this.activeMatch &&
                curPartKey === this.activeMatch.partKey &&
                curCursor === this.activeMatch.from;
            const minSamePartFrom = isAtActiveStart ? this.activeMatch.from + 1 : curCursor;

            targetIdx = this.results.findIndex((m) => {
                if (m.partKey === curPartKey) {
                    return m.from >= minSamePartFrom;
                }
                if (this.scope === 'book') {
                    return orderedKeys.indexOf(m.partKey) > curPartRank;
                }
                return false;
            });

            if (targetIdx === -1) {
                targetIdx = 0;
            }
        } else {
            const isAtActiveEnd =
                this.activeMatch &&
                curPartKey === this.activeMatch.partKey &&
                curCursor === this.activeMatch.to;
            const maxSamePartEnd = isAtActiveEnd ? this.activeMatch.from : curCursor;

            for (let i = this.results.length - 1; i >= 0; i--) {
                const m = this.results[i];
                if (m.partKey === curPartKey) {
                    if (m.from < maxSamePartEnd) {
                        targetIdx = i;
                        break;
                    }
                } else if (this.scope === 'book') {
                    const rank = orderedKeys.indexOf(m.partKey);
                    if (rank !== -1 && (curPartRank === -1 || rank < curPartRank)) {
                        targetIdx = i;
                        break;
                    }
                }
            }

            if (targetIdx === -1) {
                targetIdx = this.results.length - 1;
            }
        }

        this.currentResultIndex = targetIdx;
        const match = this.results[targetIdx];
        this.activeMatch = match;

        const targetCursor = direction === 'forward' ? match.to : match.from;

        if (this.bookManager.currentPartKey !== match.partKey && match.x !== undefined && match.y !== undefined) {
            this.bookManager.selectPart(match.x, match.y);
            if (this.overviewMode?.cursor) {
                this.overviewMode.cursor.x = match.x;
                this.overviewMode.cursor.y = match.y;
            }
            if (this.gridOverview?.setCursor) {
                this.gridOverview.setCursor(match.x, match.y);
            }
        }

        this.bookManager.setPartCursor(targetCursor);
        const updatedPart = this.bookManager.getCurrentPart();
        if (updatedPart) {
            updatedPart.cursor = targetCursor;
        }

        this._renderCurrentState(true);
        return true;
    }

    _getPendingHtml() {
        const pending = this.typingEngine?.getFormattedSyllable?.() || '';
        if (!pending) return '';
        const brackets = this.typingEngine?.mappings?.STAGING_BRACKETS || '';
        const open = brackets.length >= 1 ? brackets[0] : '';
        const close = brackets.length >= 2 ? brackets[1] : '';
        return `<span class="pending-text">${this._escapeHtml(open + pending + close)}</span>`;
    }

    _renderSearchFieldHtml() {
        const safeCursor = Math.max(0, Math.min(this.queryCursor, this.query.length));
        const before = this.query.slice(0, safeCursor);
        const after = this.query.slice(safeCursor);
        const pendingHtml = this._getPendingHtml();
        const cursorSpan = '<span class="finding-cursor"></span>';

        if (!this.query && !pendingHtml) {
            return `${cursorSpan}<span class="finding-placeholder">Type search...</span>`;
        }
        return `${this._escapeHtml(before)}${pendingHtml}${cursorSpan}${this._escapeHtml(after)}`;
    }

    renderGutter(force = false) {
        const gutterEl = this._getGutterElement();
        if (!gutterEl) return;

        if (this.focusManager?.mode !== 'FINDING') {
            gutterEl.style.display = 'none';
            this._lastGutterSignature = null;
            return;
        }

        gutterEl.style.display = 'flex';

        const pending = this.typingEngine?.getFormattedSyllable?.() || '';
        const total = this.results.length;
        const current = total > 0 && this.currentResultIndex >= 0 ? this.currentResultIndex + 1 : 0;
        const counterText = this.hasSearched ? `${current} / ${total}` : '';
        const sig = `${this.scope}|${this.query}|${this.queryCursor}|${pending}|${counterText}`;

        if (!force && sig === this._lastGutterSignature) {
            return;
        }
        this._lastGutterSignature = sig;

        gutterEl.innerHTML = `
            <div class="checking-scope-toggle">
                <button type="button" id="finding-scope-part" class="checking-scope-btn ${this.scope === 'part' ? 'active' : ''}">Part</button>
                <button type="button" id="finding-scope-book" class="checking-scope-btn ${this.scope === 'book' ? 'active' : ''}">Book</button>
            </div>
            <div id="finding-search-field" class="finding-search-field">${this._renderSearchFieldHtml()}</div>
            ${this.hasSearched ? `<span id="finding-result-counter" class="checking-error-counter">${counterText}</span>` : ''}
        `;

        const partBtn = gutterEl.querySelector('#finding-scope-part');
        const bookBtn = gutterEl.querySelector('#finding-scope-book');
        if (partBtn) partBtn.onclick = () => this.setScope('part');
        if (bookBtn) bookBtn.onclick = () => this.setScope('book');
    }

    _renderCurrentState(forceGutter = false) {
        const part = this.bookManager?.getCurrentPart?.();
        if (part && this.renderer) {
            const matchForPart =
                this.activeMatch && this.activeMatch.partKey === this.bookManager.currentPartKey
                    ? { from: this.activeMatch.from, to: this.activeMatch.to }
                    : null;
            this.renderer.render(part, null, false, {
                searchMatch: matchForPart,
            });
        }

        this.renderGutter(forceGutter);
        this.onIndicatorsUpdate?.();
    }

    hideUI() {
        const gutterEl = this._getGutterElement();
        if (gutterEl) gutterEl.style.display = 'none';
        this._lastGutterSignature = null;
    }

    returnToMenu(frameInput = null) {
        this.hideUI();
        const gp = this.gamepadManager?.getActiveGamepad?.();
        if (gp) this.typingEngine?.resetInputState?.(gp);

        if (this.onReturnToSearchMenu) {
            this.onReturnToSearchMenu(frameInput);
        } else {
            this.focusManager.setMode('SEARCH_MENU');
        }
    }

    exitToEditor() {
        this.hideUI();
        if (this.visualSelectMode) {
            this.visualSelectMode.anchor = null;
        }
        const gp = this.gamepadManager?.getActiveGamepad?.();
        if (gp) this.typingEngine?.resetInputState?.(gp);

        this.focusManager.setMode('EDITOR');
        const part = this.bookManager?.getCurrentPart?.();
        if (part && this.renderer) {
            this.renderer.render(part);
        }
        this.onIndicatorsUpdate?.();
    }

    handleInput(frameInput, gamepad = null) {
        if (!frameInput) return;

        const buttons = frameInput.buttons || {};
        const dpad = buttons.dpad || {};
        const pressed = (btn) => Boolean(buttons[btn] && !this.lastButtons[btn]);

        // Start -> Return to SEARCH_MENU
        if (pressed('start')) {
            this.returnToMenu(frameInput);
            this.lastButtons = { ...buttons };
            this.lastDpad = { ...dpad };
            return;
        }

        // A (South) -> Exit FINDING mode directly into EDITOR at target location
        if (pressed('south')) {
            this.exitToEditor();
            this.lastButtons = { ...buttons };
            this.lastDpad = { ...dpad };
            return;
        }

        // B (East) or RB -> Perform forward search / next result
        if (pressed('east') || pressed('rb')) {
            this.performSearch('forward');
            this.lastButtons = { ...buttons };
            this.lastDpad = { ...dpad };
            return;
        }

        // X (West) or LB -> Perform reverse search / previous result
        if (pressed('west') || pressed('lb')) {
            this.performSearch('reverse');
            this.lastButtons = { ...buttons };
            this.lastDpad = { ...dpad };
            return;
        }

        // Y (North) -> Clear search field and counters (except when BothTriggers + Y rotates punctuation layer)
        if (pressed('north') && !frameInput.mode?.bothTriggers) {
            this.clearSearch();
            this.lastButtons = { ...buttons };
            this.lastDpad = { ...dpad };
            return;
        }

        // D-Pad Left / Right -> Move cursor inside search field
        const nextQueryCursor = this.navigate(dpad, this.queryCursor, this.query, true);
        let stateChanged = nextQueryCursor !== this.queryCursor;
        this.queryCursor = nextQueryCursor;

        // Analog stick typing (and trigger layers / L3/R3 case switch / BothTriggers+Y punctuation layer)
        if (this.typingEngine) {
            if (this.typingEngine.state) {
                this.typingEngine.state.cursor = this.queryCursor;
            }
            const state = gamepad
                ? this.typingEngine.processFrame(gamepad, { allowEditingButtons: false })
                : this.typingEngine.state;

            if (state) {
                const change = this.processTextChange(
                    this.query,
                    this.queryCursor,
                    state.text,
                    this.lastEngineTextLength,
                    null
                );

                if (change.diff !== 0) {
                    this.query = change.newContent;
                    this.queryCursor = change.newCursor;
                    this.results = [];
                    this.currentResultIndex = -1;
                    this.hasSearched = false;
                    this.activeMatch = null;
                    this._syncTypingEngineToQuery();
                    stateChanged = true;
                }
            }
        }

        if (stateChanged) {
            this._renderCurrentState();
        } else {
            // Re-check pending syllable preview in search field
            this.renderGutter();
        }

        this.lastButtons = { ...buttons };
        this.lastDpad = { ...dpad };
    }
}
