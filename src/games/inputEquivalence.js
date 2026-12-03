import { nextCodePoint } from '../utils/textClusters.js';

/**
 * Unicode comma punctuation characters treated as equivalent in game input matching.
 */
export const COMMA_CHARS = new Set([
    '\u002C', // , COMMA
    '\u055D', // ՝ ARMENIAN COMMA
    '\u060C', // ، ARABIC COMMA
    '\u07F8', // ߸ NKO COMMA
    '\u1363', // ፣ ETHIOPIC COMMA
    '\u1802', // ᠂ MONGOLIAN COMMA
    '\u1808', // ᠈ MONGOLIAN MANCHU COMMA
    '\u2E32', // ⸲ TURNED COMMA
    '\u2E34', // ⸴ RAISED COMMA
    '\u2E41', // ⹁ REVERSED COMMA
    '\u2E49', // ⹉ DOUBLE STACKED COMMA
    '\u2E4C', // ⹌ MEDIEVAL COMMA
    '\u3001', // 、 IDEOGRAPHIC COMMA
    '\uA4FE', // ꓾ LISU PUNCTUATION COMMA
    '\uA60D', // ꘍ VAI COMMA
    '\uA6F5', // ꛵ BAMUM COMMA
    '\uFE10', // ︐ PRESENTATION FORM FOR VERTICAL COMMA
    '\uFE11', // ︑ PRESENTATION FORM FOR VERTICAL IDEOGRAPHIC COMMA
    '\uFE50', // ﹐ SMALL COMMA
    '\uFE51', // ﹑ SMALL IDEOGRAPHIC COMMA
    '\uFF0C', // ， FULLWIDTH COMMA
    '\uFF64', // ､ HALFWIDTH IDEOGRAPHIC COMMA
    '\u{1144D}', // NEWA COMMA
    '\u{1145A}', // NEWA DOUBLE COMMA
    '\u{16E97}', // MEDEFAIDRIN COMMA
    '\u{1DA87}', // SIGNWRITING COMMA
]);

export function isCommaChar(ch) {
    return COMMA_CHARS.has(ch);
}

/**
 * Return true if text ends with a non-whitespace glyph (including combining marks attached to it).
 */
export function hasPrecedingGlyph(textBefore) {
    if (!textBefore) return false;
    const chars = [...textBefore];
    return chars.length > 0 && !/\s/u.test(chars[chars.length - 1]);
}

/**
 * Return true if text ends with a letter (skipping trailing combining marks).
 */
function hasPrecedingLetter(textBefore) {
    if (!textBefore) return false;
    const chars = [...textBefore];
    let i = chars.length - 1;
    while (i >= 0 && /\p{M}/u.test(chars[i])) {
        i--;
    }
    return i >= 0 && /\p{L}/u.test(chars[i]);
}

/**
 * Canonicalize text for whole-string game answer comparison:
 * - NFD normalize so precomposed diaeresis characters decompose to base + U+0308
 * - Treat colon ":" and diaeresis U+0308 on a preceding glyph identically
 * - Treat all comma characters identically
 */
export function canonicalizeGameText(text) {
    if (!text) return '';
    const nfd = String(text).normalize('NFD');
    let out = '';
    for (const ch of nfd) {
        if (ch === '\u0308' && hasPrecedingGlyph(out)) {
            out += ':';
        } else if (COMMA_CHARS.has(ch)) {
            out += ',';
        } else {
            out += ch;
        }
    }
    return out;
}

/**
 * Match `added` against a prefix of `remaining` under game input equivalences.
 * Returns the number of UTF-16 code units consumed from `remaining`, or 0 on mismatch.
 */
export function matchEquivalentPrefix(remaining, added, prefixBefore = '') {
    const rem = String(remaining || '');
    const rawAdded = String(added || '');
    if (!rem || !rawAdded) return 0;

    if (rem.startsWith(rawAdded)) {
        return rawAdded.length;
    }

    const normAdded = rawAdded.normalize('NFD');
    if (rem.startsWith(normAdded)) {
        return normAdded.length;
    }

    let rIdx = 0;
    let aIdx = 0;

    while (aIdx < normAdded.length) {
        if (rIdx >= rem.length) {
            return 0;
        }

        const rNext = nextCodePoint(rem, rIdx);
        const aNext = nextCodePoint(normAdded, aIdx);
        const rCp = rNext.char;
        const aCp = aNext.char;

        if (rCp === aCp) {
            rIdx = rNext.end;
            aIdx = aNext.end;
            continue;
        }

        if (COMMA_CHARS.has(rCp) && COMMA_CHARS.has(aCp)) {
            rIdx = rNext.end;
            aIdx = aNext.end;
            continue;
        }

        const prevText = prefixBefore + rem.slice(0, rIdx);

        if (
            ((rCp === ':' && aCp === '\u0308') || (rCp === '\u0308' && aCp === ':')) &&
            hasPrecedingGlyph(prevText)
        ) {
            rIdx = rNext.end;
            aIdx = aNext.end;
            continue;
        }

        if (!hasPrecedingLetter(prevText)) {
            if (rCp === ':' && normAdded.startsWith('ı\u0308', aIdx)) {
                rIdx += 1;
                aIdx += 2;
                continue;
            }
            if (rem.startsWith('ı\u0308', rIdx) && aCp === ':') {
                rIdx += 2;
                aIdx += 1;
                continue;
            }
        }

        return 0;
    }

    return rIdx;
}
