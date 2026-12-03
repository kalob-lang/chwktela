import { parseStoryLevel } from './storyParser.js';
import { matchEquivalentPrefix } from './inputEquivalence.js';
import { COMBINING_MARK_RE, nextCodePoint, stepClusterRight } from '../utils/textClusters.js';

export const CAPTAIN_CRAWL_PROGRESS_STORAGE_KEY = 'captain_crawl_progress';

export const CAPTAIN_CRAWL_TARGETS_WPM = {
    Easy: 8,
    Medium: 16,
    Hard: 26,
};

export const CAPTAIN_CRAWL_MAX_LINE_CHARS = 32;
export const CAPTAIN_CRAWL_LINE_PAIR_HEIGHT = 76;
export const CAPTAIN_CRAWL_TOP_DANGER_RATIO = 0.2;
export const CAPTAIN_CRAWL_ZONE_2X_RATIO = 0.5;
export const CAPTAIN_CRAWL_ZONE_3X_RATIO = 0.75;
export const CAPTAIN_CRAWL_DEFAULT_VIEWPORT_HEIGHT = 420;

const TROPHY_RANK = {
    none: 0,
    bronze: 1,
    silver: 2,
    gold: 3,
};

export function countClusters(text) {
    if (!text) return 0;
    let count = 0;
    let i = 0;
    while (i < text.length) {
        const next = stepClusterRight(text, i);
        if (next <= i) break;
        count += 1;
        i = next;
    }
    return count;
}

export function countCodePoints(text) {
    if (!text) return 0;
    return [...text].length;
}

export function getTrophyTierForWpm(wpm) {
    const speed = Number(wpm) || 0;
    if (speed >= CAPTAIN_CRAWL_TARGETS_WPM.Hard) return 'gold';
    if (speed >= CAPTAIN_CRAWL_TARGETS_WPM.Medium) return 'silver';
    if (speed >= CAPTAIN_CRAWL_TARGETS_WPM.Easy) return 'bronze';
    return null;
}

export function getMaxTrophy(a, b) {
    const ra = TROPHY_RANK[a || 'none'] || 0;
    const rb = TROPHY_RANK[b || 'none'] || 0;
    if (rb > ra) return b || null;
    return a || null;
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * Extract continuous story tokens across all level parts (stripping part titles and `---`),
 * honoring the active Blanks mode (`Answer`, `Clue`, `Empty`), and wrap to uniform width lines.
 */
export function buildCaptainCrawlStoryLines(
    rawLevelText,
    { blanks = 'Answer', maxChars = CAPTAIN_CRAWL_MAX_LINE_CHARS, fallbackPrefix = 'Part' } = {}
) {
    const { parts } = parseStoryLevel(rawLevelText || '', fallbackPrefix);
    const stream = [];

    const pushSpace = () => {
        if (stream.length === 0) return;
        if (stream[stream.length - 1].kind !== 'space') {
            stream.push({ kind: 'space', displayText: ' ', targetText: ' ' });
        }
    };

    const pushPlainText = (rawText) => {
        const normalized = String(rawText || '').replace(/\s+/g, ' ');
        if (!normalized) return;
        const pieces = normalized.split(/( )/);
        for (const piece of pieces) {
            if (!piece) continue;
            if (piece === ' ') {
                pushSpace();
            } else {
                stream.push({ kind: 'text', displayText: piece, targetText: piece });
            }
        }
    };

    parts.forEach((part, partIdx) => {
        if (partIdx > 0) {
            pushSpace();
        }
        for (const seg of part.segments || []) {
            if (seg.type === 'text') {
                pushPlainText(seg.text);
                continue;
            }
            const answer = (seg.answer || '').trim();
            if (!answer) continue;
            const clue = (seg.clue || '').trim();

            if (blanks === 'Clue') {
                const display = clue || answer;
                stream.push({
                    kind: 'blank',
                    blankMode: 'Clue',
                    clue,
                    answer,
                    displayText: display,
                    targetText: answer,
                });
            } else if (blanks === 'Empty') {
                const underline = '_'.repeat(Math.max(3, countClusters(answer)));
                stream.push({
                    kind: 'blank',
                    blankMode: 'Empty',
                    clue,
                    answer,
                    displayText: underline,
                    targetText: answer,
                });
            } else {
                stream.push({
                    kind: 'text',
                    displayText: answer,
                    targetText: answer,
                });
            }
        }
    });

    while (stream.length > 0 && stream[stream.length - 1].kind === 'space') {
        stream.pop();
    }

    // Group contiguous non-space tokens into atomic words so punctuation stays attached to blanks/words
    const words = [];
    let currentWord = [];
    for (const tok of stream) {
        if (tok.kind === 'space') {
            if (currentWord.length > 0) {
                words.push(currentWord);
                currentWord = [];
            }
        } else {
            currentWord.push(tok);
        }
    }
    if (currentWord.length > 0) {
        words.push(currentWord);
    }

    const lines = [];
    let lineTokens = [];
    let lineVisualWidth = 0;

    const flushLine = () => {
        if (lineTokens.length === 0) return;
        const promptText = lineTokens.map((t) => t.displayText).join('');
        const targetText = lineTokens.map((t) => t.targetText).join('').normalize('NFD');
        if (targetText.length > 0) {
            lines.push({
                lineIndex: lines.length,
                tokens: lineTokens,
                promptText,
                targetText,
                typedLen: 0,
                completed: false,
            });
        }
        lineTokens = [];
        lineVisualWidth = 0;
    };

    for (const word of words) {
        const wordWidth = word.reduce((acc, t) => acc + countClusters(t.displayText), 0);
        const spaceCost = lineTokens.length > 0 ? 1 : 0;

        if (lineTokens.length > 0 && lineVisualWidth + spaceCost + wordWidth > maxChars) {
            flushLine();
        }

        if (lineTokens.length > 0) {
            lineTokens.push({ kind: 'space', displayText: ' ', targetText: ' ' });
            lineVisualWidth += 1;
        }
        lineTokens.push(...word);
        lineVisualWidth += wordWidth;
    }
    flushLine();

    return lines;
}

export class CaptainCrawlGame {
    constructor(deps = {}) {
        this.bookManager = deps.bookManager || null;
        this.focusManager = deps.focusManager || null;
        this.gamepadManager = deps.gamepadManager || null;
        this.renderer = deps.renderer || null;
        this.typingEngine = deps.typingEngine || null;
        this.visualizer = deps.visualizer || null;
        this.showNotification = deps.showNotification || null;
        this.updateStatusText = deps.updateStatusText || null;
        this.onComplete = deps.onComplete || null;
        this.onGameOver = deps.onGameOver || null;
        this.onIndicatorsUpdate = deps.onIndicatorsUpdate || null;
        this.viewportHeightFallback = deps.viewportHeightFallback || CAPTAIN_CRAWL_DEFAULT_VIEWPORT_HEIGHT;

        this.playState = null;
        this.progress = this._loadProgress();
        this.lastEngineTextLength = 0;
        this._lastPendingSyl = '';
        this._lastTickMs = null;
        this._gutterFlashTimer = null;
        this._gutterFlashState = null;
        this._dirtyDom = false;
    }

    _loadProgress() {
        try {
            if (typeof localStorage === 'undefined') return {};
            const raw = localStorage.getItem(CAPTAIN_CRAWL_PROGRESS_STORAGE_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch (e) {
            console.warn('[CaptainCrawl] Failed to load progress:', e);
            return {};
        }
    }

    _saveProgress() {
        try {
            if (typeof localStorage === 'undefined') return;
            localStorage.setItem(CAPTAIN_CRAWL_PROGRESS_STORAGE_KEY, JSON.stringify(this.progress));
        } catch (e) {
            console.warn('[CaptainCrawl] Failed to save progress:', e);
        }
    }

    _getProgressKey(levelKey, writingSystem = 'Latin') {
        if (!writingSystem || writingSystem === 'Latin') {
            return levelKey;
        }
        return `${writingSystem}:${levelKey}`;
    }

    getLevelProgress(levelKey, writingSystem = 'Latin') {
        const key = this._getProgressKey(levelKey, writingSystem);
        const rec = this.progress?.[key];
        if (!rec) return null;
        return {
            gameType: 'captain_crawl',
            ...rec,
        };
    }

    isPlaying() {
        return Boolean(this.playState && !this.playState.completed && !this.playState.failed);
    }

    hasActiveRun() {
        return Boolean(this.playState);
    }

    stop() {
        this._clearGutterFlash();
        this.playState = null;
        this._lastTickMs = null;
        this._dirtyDom = false;
    }

    _clearGutterFlash() {
        if (this._gutterFlashTimer) {
            clearTimeout(this._gutterFlashTimer);
            this._gutterFlashTimer = null;
        }
        this._gutterFlashState = null;
    }

    startLevel({
        levelKey,
        levelName,
        writingSystem = 'Latin',
        rawContent = '',
        settings = {},
        nowMs = this._now(),
    }) {
        const blanks = settings.blanks || 'Answer';
        const difficulty = CAPTAIN_CRAWL_TARGETS_WPM[settings.difficulty] ? settings.difficulty : 'Easy';
        const targetWpm = CAPTAIN_CRAWL_TARGETS_WPM[difficulty];
        const lines = buildCaptainCrawlStoryLines(rawContent, {
            blanks,
            maxChars: CAPTAIN_CRAWL_MAX_LINE_CHARS,
            fallbackPrefix: levelName || 'Part',
        });

        if (lines.length === 0) {
            this.showNotification?.('Level has no playable text');
            return false;
        }

        const viewportHeightPx = this._measureViewportHeight() || this.viewportHeightFallback;
        const initialTopOffsetPx = Math.max(92, Math.round(viewportHeightPx * 0.26));
        const linePairHeightPx = this._computeLinePairHeight();

        this._clearGutterFlash();
        this.playState = {
            gameType: 'captain_crawl',
            levelKey,
            levelName: levelName || `Level ${levelKey}`,
            writingSystem,
            difficulty,
            targetWpm,
            blanks,
            lines,
            activeLineIndex: 0,
            hasStartedTyping: false,
            startTimeMs: null,
            elapsedMs: 0,
            scrollOffsetPx: 0,
            linePairHeightPx,
            viewportHeightPx,
            initialTopOffsetPx,
            errors: 0,
            totalTypedAttempts: 0,
            validTypedUnits: 0,
            score: 0,
            surgeCount: 0,
            surgeBonusTotal: 0,
            multiplier: 1,
            inDangerZone: false,
            dangerIntensity: 0,
            lastDangerPulseMs: 0,
            lastSurgeFlashUntilMs: 0,
            lastSurgeText: '',
            lastTypoAtMs: 0,
            lastTypoChar: '',
            completed: false,
            failed: false,
            outcome: 'playing',
            trophy: null,
            wpm: 0,
            accuracy: 100,
        };

        this.lastEngineTextLength = 0;
        this._lastPendingSyl = '';
        this._lastTickMs = nowMs;
        this._dirtyDom = true;

        if (this.typingEngine) {
            this.typingEngine.reset('');
            if (this.typingEngine.state) {
                this.typingEngine.state.cursor = 0;
            }
            const gp = this.gamepadManager?.getActiveGamepad?.();
            if (gp) this.typingEngine.resetInputState(gp);
        }

        this.renderActivePart();
        return true;
    }

    _computeLinePairHeight() {
        const rawFontSize =
            this.bookManager?.metadata?.fontSize ||
            (typeof document !== 'undefined'
                ? document.documentElement?.style?.getPropertyValue('--app-font-size')
                : '') ||
            '24px';
        const parsed = parseInt(rawFontSize, 10);
        const fontSizePx = Number.isFinite(parsed) && parsed > 0 ? parsed : 24;
        if (fontSizePx === 24) {
            return CAPTAIN_CRAWL_LINE_PAIR_HEIGHT;
        }
        return Math.max(52, Math.round((fontSizePx / 24) * CAPTAIN_CRAWL_LINE_PAIR_HEIGHT));
    }

    syncFontSize() {
        if (!this.playState) return;
        this.playState.linePairHeightPx = this._computeLinePairHeight();
        this._dirtyDom = true;
    }

    _now() {
        if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
            return performance.now();
        }
        return Date.now();
    }

    _measureViewportHeight() {
        const container = this.renderer?.container;
        if (!container) return 0;
        const vp = container.querySelector('.cc-viewport');
        if (vp && vp.clientHeight >= 150) {
            return vp.clientHeight;
        }
        if (container.clientHeight >= 220) {
            return Math.max(180, container.clientHeight - 44);
        }
        return 0;
    }

    getLineScreenTop(lineIndex) {
        const ps = this.playState;
        if (!ps) return 0;
        return ps.initialTopOffsetPx + lineIndex * ps.linePairHeightPx - ps.scrollOffsetPx;
    }

    getPromptScreenTop(lineIndex) {
        return this.getLineScreenTop(lineIndex);
    }

    _computeMultiplier() {
        const ps = this.playState;
        if (!ps) return 1;
        const rowCenterY = this.getLineScreenTop(ps.activeLineIndex) + ps.linePairHeightPx * 0.5;
        const ratio = rowCenterY / Math.max(1, ps.viewportHeightPx);
        if (ratio >= CAPTAIN_CRAWL_ZONE_3X_RATIO) return 3;
        if (ratio >= CAPTAIN_CRAWL_ZONE_2X_RATIO) return 2;
        return 1;
    }

    getLiveWpm() {
        const ps = this.playState;
        if (!ps || !ps.hasStartedTyping || ps.elapsedMs <= 0 || ps.validTypedUnits <= 0) {
            return 0;
        }
        const effectiveMs = Math.max(1000, ps.elapsedMs);
        return (ps.validTypedUnits / 5) / (effectiveMs / 60000);
    }

    computeFinalWpm() {
        const ps = this.playState;
        if (!ps || !ps.hasStartedTyping || ps.elapsedMs <= 0 || ps.validTypedUnits <= 0) {
            return 0;
        }
        const effectiveMs = Math.max(250, ps.elapsedMs);
        return (ps.validTypedUnits / 5) / (effectiveMs / 60000);
    }

    computeAccuracy() {
        const ps = this.playState;
        if (!ps || ps.totalTypedAttempts <= 0) return 100;
        return Math.round((ps.validTypedUnits / ps.totalTypedAttempts) * 100);
    }

    getStatusSummaryText() {
        const ps = this.playState;
        if (!ps) return '';

        if (this._gutterFlashState) {
            return this._gutterFlashState;
        }

        const liveWpm = Math.round(this.getLiveWpm());
        const zoneTag = ps.multiplier > 1 ? ` · ZONE ${ps.multiplier}x` : '';
        const freezeTag = !ps.hasStartedTyping ? ' · Type 1st char to start' : '';
        const dangerTag = ps.inDangerZone ? ' · TOP DANGER!' : '';
        return `Captain Crawl — ${ps.levelName} (${ps.difficulty} ${ps.targetWpm} WPM) · ${liveWpm} WPM · ${ps.errors} err${zoneTag}${dangerTag}${freezeTag}`;
    }

    getGutterFlashInfo() {
        return this._gutterFlashState;
    }

    _vibrate(gamepad, { duration = 80, weakMagnitude = 0.25, strongMagnitude = 0.1 } = {}) {
        const actuator = gamepad?.vibrationActuator;
        if (!actuator || typeof actuator.playEffect !== 'function') return;
        try {
            const p = actuator.playEffect('dual-rumble', {
                startDelay: 0,
                duration,
                weakMagnitude,
                strongMagnitude,
            });
            if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch {
            // Safe fallback when vibration unsupported
        }
    }

    _flashGutter(message, kind = 'error', durationMs = 450) {
        if (this._gutterFlashTimer) {
            clearTimeout(this._gutterFlashTimer);
            this._gutterFlashTimer = null;
        }
        this._gutterFlashState = { message, kind };

        if (typeof document !== 'undefined') {
            const area = document.getElementById('notification-area');
            if (area) {
                area.innerHTML = `<span class="notification-persistent cc-gutter-${kind}-flash">${escapeHtml(message)}</span>`;
            }
        }

        this._gutterFlashTimer = setTimeout(() => {
            this._gutterFlashTimer = null;
            this._gutterFlashState = null;
            if (this.focusManager) {
                this.updateStatusText?.(this.focusManager.mode);
            }
        }, durationMs);
    }

    _refreshGutterStatus() {
        if (!this._gutterFlashState && this.focusManager) {
            this.updateStatusText?.(this.focusManager.mode);
        }
    }

    /**
     * Advance time-based crawl scrolling. Safe for both RAF loop and deterministic tests.
     */
    tickFrame(nowMs = this._now(), gamepad = null) {
        const ps = this.playState;
        if (!ps || ps.completed || ps.failed) return;
        if (this._lastTickMs === null) {
            this._lastTickMs = nowMs;
            return;
        }
        const dtMs = Math.max(0, Math.min(nowMs - this._lastTickMs, 250));
        this._lastTickMs = nowMs;
        if (dtMs > 0) {
            this.step(dtMs, { nowMs, gamepad });
        }
    }

    /**
     * Pause frame delta accumulation (e.g. when focus leaves EDITOR for modal/tab blur).
     */
    resetTickClock(nowMs = this._now()) {
        this._lastTickMs = nowMs;
    }

    step(dtMs, { nowMs = this._now(), gamepad = null } = {}) {
        const ps = this.playState;
        if (!ps || ps.completed || ps.failed) return;

        // Re-measure viewport before typing starts so initialTopOffsetPx scales cleanly
        const measuredH = this._measureViewportHeight();
        if (measuredH >= 150 && measuredH !== ps.viewportHeightPx) {
            ps.viewportHeightPx = measuredH;
            if (!ps.hasStartedTyping) {
                ps.initialTopOffsetPx = Math.max(92, Math.round(measuredH * 0.26));
            }
        }

        if (!ps.hasStartedTyping) {
            ps.multiplier = this._computeMultiplier();
            ps.inDangerZone = false;
            ps.dangerIntensity = 0;
            this._syncVisualOnly(nowMs);
            return;
        }

        const dt = Math.max(0, dtMs);
        ps.elapsedMs += dt;

        const activeLine = ps.lines[ps.activeLineIndex];
        if (!activeLine) return;

        const lineUnits = Math.max(12, countCodePoints(activeLine.targetText));
        const targetCharsPerSec = (ps.targetWpm * 5) / 60;
        const scrollSpeedPxPerSec = (ps.linePairHeightPx * targetCharsPerSec) / lineUnits;
        ps.scrollOffsetPx += scrollSpeedPxPerSec * (dt / 1000);

        ps.multiplier = this._computeMultiplier();

        const promptTop = this.getPromptScreenTop(ps.activeLineIndex);
        if (promptTop < 0) {
            this._triggerGameOver(nowMs, gamepad);
            return;
        }

        const dangerThresholdPx = ps.viewportHeightPx * CAPTAIN_CRAWL_TOP_DANGER_RATIO;
        if (promptTop < dangerThresholdPx) {
            ps.inDangerZone = true;
            ps.dangerIntensity = Math.max(
                0.2,
                Math.min(1, 1 - promptTop / Math.max(1, dangerThresholdPx))
            );
            if (nowMs - ps.lastDangerPulseMs >= 550) {
                ps.lastDangerPulseMs = nowMs;
                this._vibrate(gamepad, { duration: 90, weakMagnitude: 0.16, strongMagnitude: 0.04 });
            }
        } else {
            ps.inDangerZone = false;
            ps.dangerIntensity = 0;
        }

        this._syncVisualOnly(nowMs);
    }

    handleEditorInput(frameInput, gamepad) {
        const ps = this.playState;
        if (!ps || ps.completed || ps.failed || !frameInput) return;

        const buttons = frameInput.buttons || {};
        if (this.gamepadManager) {
            if (!this.gamepadManager.lastButtons) {
                this.gamepadManager.lastButtons = { ...buttons };
                return;
            }
            const prevNorth = this.gamepadManager.lastButtons?.north;
            const modHeld = Boolean(buttons.north);
            if (prevNorth !== buttons.north) {
                const isJoy = frameInput.sticks?.left?.active || false;
                this.focusManager?.updateModeIcon?.(this.typingEngine?.state?.mode || 'BASE', modHeld, isJoy);
            }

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

            // Command Layer Guard when Y held
            if (buttons.north) {
                this.gamepadManager.lastButtons = { ...buttons };
                return;
            }
        }

        const activeLine = ps.lines[ps.activeLineIndex];
        if (!activeLine || !this.typingEngine) {
            if (this.gamepadManager) this.gamepadManager.lastButtons = { ...buttons };
            return;
        }

        const expectedPrefix = activeLine.targetText.slice(0, activeLine.typedLen);
        if (this.typingEngine.state) {
            this.typingEngine.state.text = expectedPrefix;
            this.typingEngine.state.cursor = expectedPrefix.length;
        }
        this.lastEngineTextLength = expectedPrefix.length;

        const engineState = this.typingEngine.processFrame(gamepad);
        if (engineState) {
            if (engineState.action === 'DELETE_FORWARD' || engineState.action === 'DELETE_WORD_LEFT') {
                // Non-advancing typo lock renders backspace/delete unnecessary; preserve forward progress
                this.typingEngine.state.action = null;
            } else {
                const newText = engineState.text || '';
                if (newText.length > this.lastEngineTextLength && newText.startsWith(expectedPrefix)) {
                    const added = newText.slice(expectedPrefix.length);
                    this.acceptTypedText(added, { gamepad });
                } else {
                    // Restore text if a backspace key was hit
                    this.typingEngine.state.text = expectedPrefix;
                    this.typingEngine.state.cursor = expectedPrefix.length;
                }
            }

            this.visualizer?.update?.(
                frameInput,
                engineState.mode,
                this.typingEngine.mappings,
                this.typingEngine.state?.punctuationLayer
            );
            const isJoy = frameInput.sticks?.left?.active || false;
            this.focusManager?.updateModeIcon?.(engineState.mode, Boolean(buttons.north), isJoy);
        }

        const pending = this.typingEngine?.getFormattedSyllable?.() || '';
        if (pending !== this._lastPendingSyl) {
            this._lastPendingSyl = pending;
            this.renderActivePart();
        }

        if (this.gamepadManager) {
            this.gamepadManager.lastButtons = { ...buttons };
        }
    }

    /**
     * Validate newly entered character(s) against the active line with non-advancing typo lock.
     * Exposed directly so both controller TypingEngine and automated tests can invoke cleanly.
     */
    acceptTypedText(rawAdded, { nowMs = this._now(), gamepad = null } = {}) {
        const ps = this.playState;
        if (!ps || ps.completed || ps.failed) return { accepted: false, reason: 'inactive' };

        const added = String(rawAdded || '').replace(/[\r\n\t]/g, '');
        if (!added) {
            this._syncEnginePrefix();
            return { accepted: false, reason: 'ignored' };
        }

        const activeLine = ps.lines[ps.activeLineIndex];
        if (!activeLine) return { accepted: false, reason: 'no_line' };

        const prefixBefore = activeLine.targetText.slice(0, activeLine.typedLen);
        const remaining = activeLine.targetText.slice(activeLine.typedLen);
        const matchedLen = matchEquivalentPrefix(remaining, added, prefixBefore);

        if (matchedLen > 0) {
            if (!ps.hasStartedTyping) {
                ps.hasStartedTyping = true;
                ps.startTimeMs = nowMs;
                this._lastTickMs = nowMs;
            }

            const matchedSlice = remaining.slice(0, matchedLen);
            const units = Math.max(1, countCodePoints(matchedSlice));
            activeLine.typedLen += matchedLen;
            ps.totalTypedAttempts += units;
            ps.validTypedUnits += units;

            ps.multiplier = this._computeMultiplier();
            ps.score += Math.round(10 * units * ps.multiplier);

            let lineCompleted = false;
            let triggeredSurge = false;

            if (activeLine.typedLen >= activeLine.targetText.length) {
                activeLine.completed = true;
                lineCompleted = true;

                if (ps.activeLineIndex >= ps.lines.length - 1) {
                    this._syncEnginePrefix();
                    this._triggerVictory(nowMs, gamepad);
                    return { accepted: true, lineCompleted: true, levelCompleted: true };
                }

                const finishedIdx = ps.activeLineIndex;
                ps.activeLineIndex += 1;
                const newActiveIdx = ps.activeLineIndex;

                const finishedBottom = this.getLineScreenTop(finishedIdx) + ps.linePairHeightPx;
                const nextBottom = this.getLineScreenTop(newActiveIdx) + ps.linePairHeightPx;

                // At the bottom edge of the viewport, finishing a line pushes the page downward & triggers Surge
                if (
                    nextBottom > ps.viewportHeightPx - 12 ||
                    finishedBottom >= ps.viewportHeightPx - Math.round(ps.linePairHeightPx * 0.5)
                ) {
                    triggeredSurge = true;
                    ps.surgeCount += 1;
                    const surgeMult = Math.max(2, this._computeMultiplier());
                    const bonus = 50 * surgeMult;
                    ps.score += bonus;
                    ps.surgeBonusTotal += bonus;
                    ps.lastSurgeFlashUntilMs = nowMs + 550;
                    ps.lastSurgeText = `+${bonus} SURGE (${surgeMult}x)!`;

                    const desiredBottom = ps.viewportHeightPx - 20;
                    const rawJump = Math.max(ps.linePairHeightPx, nextBottom - desiredBottom);
                    const safeFloorTop = Math.round(ps.viewportHeightPx * 0.28);
                    const currentNextTop = this.getLineScreenTop(newActiveIdx);
                    const maxSafeJump = Math.max(0, currentNextTop - safeFloorTop);
                    const jumpPx = Math.min(rawJump, maxSafeJump);
                    if (jumpPx > 0) {
                        ps.scrollOffsetPx += jumpPx;
                    }

                    ps.multiplier = this._computeMultiplier();
                    this._vibrate(gamepad, { duration: 130, weakMagnitude: 0.45, strongMagnitude: 0.3 });
                    this._flashGutter(ps.lastSurgeText, 'surge', 700);
                }
                ps.multiplier = this._computeMultiplier();
            }

            ps.wpm = this.getLiveWpm();
            ps.accuracy = this.computeAccuracy();
            this._syncEnginePrefix();
            this._refreshGutterStatus();
            this._dirtyDom = true;
            this.renderActivePart();
            this.onIndicatorsUpdate?.();

            return { accepted: true, lineCompleted, triggeredSurge };
        }

        // Non-advancing typo lock: hold cursor in place, flash wheel + gutter, buzz gently
        const units = Math.max(1, countCodePoints(added));
        ps.errors += 1;
        ps.totalTypedAttempts += units;
        ps.lastTypoAtMs = nowMs;
        ps.lastTypoChar = added;
        ps.accuracy = this.computeAccuracy();

        this._syncEnginePrefix();
        this.visualizer?.flashError?.(added, 260);
        this._vibrate(gamepad, { duration: 75, weakMagnitude: 0.25, strongMagnitude: 0.1 });

        const printable = added === ' ' ? 'SPACE' : added;
        this._flashGutter(`Typo: "${printable}" — cursor held (${ps.errors} errors)`, 'error', 450);

        this._dirtyDom = true;
        this.renderActivePart();
        this.onIndicatorsUpdate?.();

        return { accepted: false, reason: 'typo', errors: ps.errors, typedChar: added };
    }

    _syncEnginePrefix() {
        const ps = this.playState;
        if (!ps || !this.typingEngine?.state) return;
        const activeLine = ps.lines[ps.activeLineIndex];
        const prefix = activeLine ? activeLine.targetText.slice(0, activeLine.typedLen) : '';
        this.typingEngine.state.text = prefix;
        this.typingEngine.state.cursor = prefix.length;
        this.lastEngineTextLength = prefix.length;
    }

    _triggerVictory(nowMs, gamepad = null) {
        const ps = this.playState;
        if (!ps || ps.completed) return;

        ps.completed = true;
        ps.outcome = 'completed';
        const finalWpm = this.computeFinalWpm();
        const trophy = getTrophyTierForWpm(finalWpm);
        const accuracy = this.computeAccuracy();
        ps.wpm = finalWpm;
        ps.trophy = trophy;
        ps.accuracy = accuracy;

        // Save best progress per writingSystem + levelKey
        const progKey = this._getProgressKey(ps.levelKey, ps.writingSystem);
        const prev = this.progress[progKey] || {};
        this.progress[progKey] = {
            trophy: getMaxTrophy(prev.trophy, trophy),
            bestWpm: Math.max(prev.bestWpm || 0, Number(finalWpm.toFixed(1))),
            bestScore: Math.max(prev.bestScore || 0, ps.score),
            bestAccuracy: Math.max(prev.bestAccuracy || 0, accuracy),
            lastErrors: ps.errors,
        };
        this._saveProgress();

        this._clearGutterFlash();
        this._vibrate(gamepad, { duration: 160, weakMagnitude: 0.4, strongMagnitude: 0.25 });
        this._dirtyDom = true;
        this.renderActivePart();

        const summary = {
            gameType: 'captain_crawl',
            outcome: 'completed',
            levelKey: ps.levelKey,
            levelName: ps.levelName,
            difficulty: ps.difficulty,
            targetWpm: ps.targetWpm,
            blanks: ps.blanks,
            wpm: finalWpm,
            elapsedMs: ps.elapsedMs,
            errors: ps.errors,
            accuracy,
            score: ps.score,
            surgeCount: ps.surgeCount,
            surgeBonusTotal: ps.surgeBonusTotal,
            trophy,
        };

        this.onComplete?.(summary);
    }

    _triggerGameOver(nowMs, gamepad = null) {
        const ps = this.playState;
        if (!ps || ps.failed || ps.completed) return;

        ps.failed = true;
        ps.outcome = 'gameover';
        ps.wpm = this.computeFinalWpm();
        ps.accuracy = this.computeAccuracy();

        this._clearGutterFlash();
        this._vibrate(gamepad, { duration: 240, weakMagnitude: 0.55, strongMagnitude: 0.45 });
        this._dirtyDom = true;
        this.renderActivePart();

        const summary = {
            gameType: 'captain_crawl',
            outcome: 'gameover',
            levelKey: ps.levelKey,
            levelName: ps.levelName,
            difficulty: ps.difficulty,
            targetWpm: ps.targetWpm,
            blanks: ps.blanks,
            wpm: ps.wpm,
            elapsedMs: ps.elapsedMs,
            errors: ps.errors,
            accuracy: ps.accuracy,
            score: ps.score,
            surgeCount: ps.surgeCount,
            surgeBonusTotal: ps.surgeBonusTotal,
            trophy: null,
        };

        this.onGameOver?.(summary);
    }

    renderActivePart() {
        const container = this.renderer?.container;
        if (!container || !this.playState) return;
        const pending = this.typingEngine?.getFormattedSyllable?.() || '';
        const pendingHtml = pending ? `<span class="pending-text">${escapeHtml(pending)}</span>` : '';
        this.renderIntoContainer(container, pendingHtml);
    }

    _syncVisualOnly(nowMs = this._now()) {
        const container = this.renderer?.container;
        const ps = this.playState;
        if (!container || !ps) return;

        const shell = container.querySelector('.cc-shell');
        if (!shell) {
            this.renderActivePart();
            return;
        }

        const track = shell.querySelector('.cc-track');
        if (track) {
            track.style.paddingTop = `${ps.initialTopOffsetPx}px`;
            track.style.transform = `translateY(${-ps.scrollOffsetPx.toFixed(2)}px)`;
        }

        const dangerEl = shell.querySelector('.cc-danger-overlay');
        if (dangerEl) {
            dangerEl.classList.toggle('active', Boolean(ps.inDangerZone));
            dangerEl.style.opacity = ps.inDangerZone ? String(ps.dangerIntensity.toFixed(2)) : '0';
        }
        shell.classList.toggle('cc-in-danger', Boolean(ps.inDangerZone));

        const isSurge = nowMs < ps.lastSurgeFlashUntilMs;
        shell.classList.toggle('cc-surge-flash', isSurge);

        if (nowMs - ps.lastTypoAtMs >= 260) {
            const activeRow = shell.querySelector('.cc-line-active.cc-line-typo');
            if (activeRow) activeRow.classList.remove('cc-line-typo');
            const typoCursor = shell.querySelector('.cc-cursor-typo');
            if (typoCursor) typoCursor.classList.remove('cc-cursor-typo');
        }

        const zoneBadge = shell.querySelector('.cc-zone-badge');
        if (zoneBadge) {
            zoneBadge.textContent = `ZONE ${ps.multiplier}x`;
            zoneBadge.className = `cc-zone-badge cc-zone-${ps.multiplier}x`;
        }

        const wpmVal = shell.querySelector('.cc-hud-wpm');
        if (wpmVal) {
            wpmVal.textContent = `${Math.round(this.getLiveWpm())} WPM`;
        }

        this._refreshGutterStatus();
    }

    renderIntoContainer(container, pendingHtml = '') {
        const ps = this.playState;
        if (!container || !ps) return;

        const nowMs = this._now();
        const isSurge = nowMs < ps.lastSurgeFlashUntilMs;
        const isRecentTypo = nowMs - ps.lastTypoAtMs < 260;

        let linesHtml = '';
        for (let i = 0; i < ps.lines.length; i++) {
            const line = ps.lines[i];
            const isActive = i === ps.activeLineIndex && !ps.completed && !ps.failed;
            const isPast = line.completed || i < ps.activeLineIndex;

            let promptInner = '';
            if (isPast) {
                promptInner = `<span class="cc-prompt-done">${escapeHtml(line.promptText)}</span>`;
            } else {
                // Render token-by-token so Clue/Empty blanks stay visibly styled inline
                for (const tok of line.tokens) {
                    if (tok.kind === 'blank') {
                        const cls =
                            tok.blankMode === 'Clue' ? 'cc-blank-clue' : 'cc-blank-empty';
                        promptInner += `<span class="${cls}">${escapeHtml(tok.displayText)}</span>`;
                    } else {
                        promptInner += escapeHtml(tok.displayText);
                    }
                }
            }

            const typed = line.targetText.slice(0, line.typedLen);
            let inputInner = `<span class="cc-typed-text">${escapeHtml(typed)}</span>`;
            if (isActive) {
                inputInner += pendingHtml;
                const typoCls = isRecentTypo ? ' cc-cursor-typo' : '';
                inputInner += `<span class="cursor cursor-bar${typoCls}"></span>`;
            } else if (isPast) {
                inputInner = `<span class="cc-typed-text cc-typed-done">${escapeHtml(line.targetText)}</span>`;
            }

            const rowClasses = ['cc-line-pair'];
            if (isActive) rowClasses.push('cc-line-active');
            if (isPast) rowClasses.push('cc-line-completed');
            if (isActive && isRecentTypo) rowClasses.push('cc-line-typo');

            linesHtml += `
                <div class="${rowClasses.join(' ')}" data-line-index="${i}" style="height: ${ps.linePairHeightPx}px;">
                    <div class="cc-prompt-line">${promptInner}</div>
                    <div class="cc-input-line">${inputInner}</div>
                </div>
            `;
        }

        const shellClasses = ['cc-shell'];
        if (ps.inDangerZone) shellClasses.push('cc-in-danger');
        if (isSurge) shellClasses.push('cc-surge-flash');

        const statusBadge = !ps.hasStartedTyping
            ? '<span class="cc-ready-pill">FROZEN — Type first character to launch</span>'
            : isSurge && ps.lastSurgeText
                ? `<span class="cc-surge-pill">${escapeHtml(ps.lastSurgeText)}</span>`
                : '';

        container.innerHTML = `
            <div class="${shellClasses.join(' ')}">
                <div class="cc-hud">
                    <span class="cc-hud-title">${escapeHtml(ps.levelName)}</span>
                    <span class="cc-hud-diff">${escapeHtml(ps.difficulty)} (${ps.targetWpm} WPM)</span>
                    <span class="cc-hud-wpm">${Math.round(this.getLiveWpm())} WPM</span>
                    <span class="cc-hud-errors">Errors: ${ps.errors}</span>
                    <span class="cc-zone-badge cc-zone-${ps.multiplier}x">ZONE ${ps.multiplier}x</span>
                    <span class="cc-hud-score">Score: ${ps.score}</span>
                    ${statusBadge}
                </div>
                <div class="cc-viewport">
                    <div class="cc-danger-overlay ${ps.inDangerZone ? 'active' : ''}" style="opacity: ${ps.inDangerZone ? ps.dangerIntensity.toFixed(2) : 0};"></div>
                    <div class="cc-surge-overlay"></div>
                    <div class="cc-track" style="padding-top: ${ps.initialTopOffsetPx}px; transform: translateY(${-ps.scrollOffsetPx.toFixed(2)}px);">
                        ${linesHtml}
                    </div>
                </div>
            </div>
        `;
        this._dirtyDom = false;
    }
}
