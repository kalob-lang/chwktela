import { canonicalizeGameText } from './inputEquivalence.js';

const BLANK_REGEX = /\[([^\]|]+)(?:\|([^\]]*))?\]/g;

/**
 * Parse raw Story Solver level syntax into sequential story parts.
 * Syntax:
 * - Parts delimited by a line containing only `---`
 * - First line of each part is the part title
 * - Remaining lines form the body with `[answer|clue]` fill-in-the-blanks
 */
export function parseStoryLevel(rawText, fallbackPrefix = 'Part') {
    const text = (rawText || '').replace(/\r\n/g, '\n');
    const chunks = text
        .split(/^\s*---\s*$/m)
        .map((chunk) => chunk.replace(/^\n+|\n+$/g, ''))
        .filter((chunk) => chunk.trim().length > 0);

    const parts = chunks.map((chunk, idx) => {
        const lines = chunk.split('\n');
        const title = (lines[0] || '').trim() || `${fallbackPrefix} ${idx + 1}`;
        const body = lines.slice(1).join('\n');

        const segments = [];
        let lastIdx = 0;
        let blankIndex = 0;
        BLANK_REGEX.lastIndex = 0;

        let match;
        while ((match = BLANK_REGEX.exec(body)) !== null) {
            if (match.index > lastIdx) {
                segments.push({
                    type: 'text',
                    text: body.slice(lastIdx, match.index),
                });
            }
            segments.push({
                type: 'blank',
                blankIndex,
                answer: match[1].trim(),
                clue: (match[2] ?? '').trim(),
            });
            blankIndex += 1;
            lastIdx = match.index + match[0].length;
        }

        if (lastIdx < body.length) {
            segments.push({
                type: 'text',
                text: body.slice(lastIdx),
            });
        }

        if (segments.length === 0) {
            segments.push({ type: 'text', text: '' });
        }

        return {
            storyIndex: idx,
            title,
            rawBody: body,
            segments,
            blankCount: blankIndex,
        };
    });

    return { parts };
}

/**
 * Determine whether a blank's entered value satisfies the answer,
 * normalizing across active script converters if needed.
 */
export function evaluateBlankState(
    blank,
    { spellChecker = null, normalizeScript = null, normalizeExpected = null } = {}
) {
    const rawEntered = blank?.entered ?? '';
    const entered = rawEntered.trim();
    const expected = (blank?.answer ?? '').trim();

    if (entered.length === 0) {
        return { valid: false, status: 'empty' };
    }

    const normalizedEntered = normalizeScript ? normalizeScript(entered).trim() : entered;
    const normalizedExpected = normalizeExpected ? normalizeExpected(expected).trim() : expected;

    if (
        entered === expected ||
        normalizedEntered === normalizedExpected ||
        canonicalizeGameText(entered) === canonicalizeGameText(expected) ||
        canonicalizeGameText(normalizedEntered) === canonicalizeGameText(normalizedExpected)
    ) {
        return { valid: true, status: 'correct' };
    }

    if (spellChecker && typeof spellChecker.checkText === 'function') {
        const errs = spellChecker.checkText(entered);
        if (errs.length > 0) {
            return { valid: false, status: 'misspelled' };
        }
    }

    return { valid: false, status: 'incorrect' };
}
