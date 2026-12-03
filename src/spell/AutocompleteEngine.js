import { fromLatin, toLatinWithMap } from '../scripts/ScriptRegistry.js';

const MAX_AUTOCOMPLETE_OPTIONS = 100;

/**
 * Match and score a candidate completion label against a typed pattern,
 * mirroring CodeMirror 6's FuzzyMatcher behavior used in machka.
 */
export function fuzzyMatchCompletion(pattern, word) {
    if (!pattern || !word) return null;
    if (word.length < pattern.length) return null;

    const chars = [];
    const folded = [];
    for (const ch of pattern) {
        chars.push(ch);
        const upper = ch.toUpperCase();
        folded.push(upper === ch ? ch.toLowerCase() : upper);
    }

    if (chars.length === 1) {
        const first = String.fromCodePoint(word.codePointAt(0));
        const baseScore = first.length === word.length ? 0 : -100;
        if (first === chars[0]) return baseScore;
        if (first === folded[0]) return baseScore - 200;
        return null;
    }

    const direct = word.indexOf(pattern);
    if (direct === 0) {
        return word.length === pattern.length ? 0 : -100;
    }

    const len = chars.length;
    let anyTo = 0;
    let anyFirstPos = 0;
    if (direct < 0) {
        for (let i = 0, e = Math.min(word.length, 200); i < e && anyTo < len; ) {
            const cp = word.codePointAt(i);
            const ch = String.fromCodePoint(cp);
            if (ch === chars[anyTo] || ch === folded[anyTo]) {
                if (anyTo === 0) anyFirstPos = i;
                anyTo++;
            }
            i += ch.length;
        }
        if (anyTo < len) return null;
    }

    let byWordTo = 0;
    let byWordFirstPos = -1;
    let byWordFolded = false;
    let wordAdjacent = true;
    let adjacentTo = 0;
    let adjacentStart = -1;
    let adjacentEnd = -1;
    const hasLower = /[a-z]/.test(word);

    for (let i = 0, e = Math.min(word.length, 200), prevType = 0; i < e && byWordTo < len; ) {
        const cp = word.codePointAt(i);
        const ch = String.fromCodePoint(cp);
        if (direct < 0 && adjacentTo < len) {
            if (ch === chars[adjacentTo] || ch === folded[adjacentTo]) {
                if (adjacentTo === 0) adjacentStart = i;
                adjacentEnd = i + ch.length;
                adjacentTo++;
            } else {
                adjacentTo = 0;
            }
        }

        const upper = ch.toUpperCase();
        const lower = ch.toLowerCase();
        const type = cp < 0xff
            ? ((cp >= 48 && cp <= 57) || (cp >= 97 && cp <= 122) ? 2 : (cp >= 65 && cp <= 90 ? 1 : 0))
            : (ch !== lower ? 1 : ch !== upper ? 2 : 0);

        if (i === 0 || (type === 1 && hasLower) || (prevType === 0 && type !== 0)) {
            if (chars[byWordTo] === ch || (folded[byWordTo] === ch && (byWordFolded = true))) {
                if (byWordTo === 0) byWordFirstPos = i;
                byWordTo++;
            } else if (byWordTo > 0) {
                wordAdjacent = false;
            }
        }
        prevType = type;
        i += ch.length;
    }

    if (byWordTo === len && byWordFirstPos === 0 && wordAdjacent) {
        return -100 + (byWordFolded ? -200 : 0) - word.length;
    }
    if (adjacentTo === len && adjacentStart === 0) {
        return -200 - word.length + (adjacentEnd === word.length ? 0 : -100);
    }
    if (direct > -1) {
        return -700 - word.length;
    }
    if (adjacentTo === len) {
        return -200 - 700 - word.length;
    }
    if (byWordTo === len) {
        return -100 + (byWordFolded ? -200 : 0) - 700 + (wordAdjacent ? 0 : -1100) - word.length;
    }
    return chars.length === 2
        ? null
        : (anyFirstPos ? -700 : 0) - 200 - 1100 - word.length;
}

function collectFilteredMatches(result, queryWord, fromAdjustment = 0) {
    if (!result || !Array.isArray(result.options) || result.options.length === 0) {
        return [];
    }
    const localFrom = result.from;
    const pattern = queryWord.slice(localFrom);
    if (!pattern) return [];

    const matched = [];
    for (const opt of result.options) {
        const score = fuzzyMatchCompletion(pattern, opt.label);
        if (score !== null) {
            matched.push({
                label: opt.label,
                eng: opt.detail || '',
                cat: opt.cat || opt.type || '',
                pos: opt.pos || '',
                latinFrom: localFrom + fromAdjustment,
                score,
            });
        }
    }
    return matched;
}

function extractMultiCompoundTail(latinWord, firstPartRegex, middlePartRegex) {
    const lower = latinWord.toLowerCase();
    const lastU = lower.lastIndexOf('u');
    if (lastU <= 0 || lastU >= lower.length - 1) return null;

    const prefixChunks = lower.slice(0, lastU).split('u');
    if (prefixChunks.length === 0) return null;

    for (let i = 0; i < prefixChunks.length; i++) {
        const seg = prefixChunks[i];
        if (i === 0) {
            if (seg === '') continue; // Leading 'u' vowel prefix
            if (!firstPartRegex.test(seg)) return null;
        } else {
            if (!seg || !middlePartRegex.test(seg)) return null;
        }
    }

    return {
        peeledLength: lastU + 1,
        tail: latinWord.slice(lastU + 1),
    };
}

function computeInsertText(latinWord, latinFrom, activeScript, latinWordString) {
    if (activeScript === 'Latin') {
        return latinWordString;
    }

    const latinPrefix = latinWord.slice(0, latinFrom);
    const converted = fromLatin(latinWordString, activeScript);
    if (
        activeScript === 'Abugida' &&
        latinPrefix.length > 0 &&
        !/[aeiouvw]$/i.test(latinPrefix)
    ) {
        if (converted === ':') {
            return '\u0308';
        }
        if (converted.startsWith('ı') && converted.length >= 2 && /\p{M}/u.test(converted[1])) {
            return converted.slice(1);
        }
    }
    return converted;
}

/**
 * Compute lexeme-level autocomplete suggestions at `cursor` in `content`,
 * matching machka's CodeMirror + kalob-spell behavior and supporting active scripts.
 */
export function computeAutocompleteSuggestions({
    content,
    cursor,
    activeScript = 'Latin',
    kalobSpell,
    firstPartRegex,
    middlePartRegex,
}) {
    if (!content || !kalobSpell) return null;
    const clampedCursor = Math.max(0, Math.min(cursor ?? content.length, content.length));
    if (clampedCursor === 0) return null;

    const beforeCursor = content.slice(0, clampedCursor);
    const isLatin = activeScript === 'Latin';
    const decoded = isLatin ? { text: beforeCursor, spanMap: null } : toLatinWithMap(beforeCursor, activeScript);
    const latinBefore = decoded.text;
    const spanMap = decoded.spanMap;

    const wordMatch = latinBefore.match(/[A-Za-z']+$/);
    if (!wordMatch) return null;

    const latinWord = wordMatch[0];
    const latinWordStart = wordMatch.index;

    // Do not trigger inside an unclosed citation tag
    const lastOpenCite = beforeCursor.lastIndexOf('{{cite:');
    if (lastOpenCite !== -1 && beforeCursor.indexOf('}}', lastOpenCite) === -1) {
        return null;
    }

    kalobSpell.refresh();

    const primaryResult = kalobSpell.completeAt(latinWord, latinWord.length, {
        explicit: false,
        stripPrefix: false,
    });
    const strippedResult = kalobSpell.completeAt(latinWord, latinWord.length, {
        explicit: false,
        stripPrefix: true,
    });

    let candidates = [
        ...collectFilteredMatches(primaryResult, latinWord, 0),
        ...collectFilteredMatches(strippedResult, latinWord, 0),
    ];

    if (candidates.length === 0 && firstPartRegex && middlePartRegex && latinWord.toLowerCase().includes('u')) {
        const split = extractMultiCompoundTail(latinWord, firstPartRegex, middlePartRegex);
        if (split) {
            const synthetic = `tagu${split.tail}`;
            const tailResult = kalobSpell.completeAt(synthetic, synthetic.length, {
                explicit: false,
                stripPrefix: false,
            });
            if (tailResult) {
                const rawMatches = collectFilteredMatches(tailResult, synthetic, split.peeledLength - 4);
                candidates = rawMatches.map((m) => ({
                    ...m,
                    latinFrom: Math.max(split.peeledLength, m.latinFrom),
                }));
            }
        }
    }

    if (candidates.length === 0) {
        return null;
    }

    candidates.sort((a, b) => (b.score - a.score) || a.label.localeCompare(b.label));

    const deduped = [];
    const seen = new Set();
    for (const item of candidates) {
        const key = `${item.label}\x00${item.eng}\x00${item.cat}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const latinIdx = latinWordStart + item.latinFrom;
        const origFrom = isLatin
            ? latinIdx
            : (item.latinFrom >= latinWord.length
                ? clampedCursor
                : (spanMap?.[latinIdx]?.start ?? clampedCursor));

        const displayWord = isLatin ? item.label : fromLatin(item.label, activeScript);
        const insertText = computeInsertText(latinWord, item.latinFrom, activeScript, item.label);

        deduped.push({
            word: item.label,
            displayWord,
            insertText,
            eng: item.eng,
            cat: item.cat,
            pos: item.pos,
            latinFrom: item.latinFrom,
            origFrom,
            origTo: clampedCursor,
        });

        if (deduped.length >= MAX_AUTOCOMPLETE_OPTIONS) break;
    }

    return {
        to: clampedCursor,
        latinWord,
        options: deduped,
    };
}
