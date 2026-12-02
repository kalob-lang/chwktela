export const COMBINING_MARK_RE = /\p{M}/u;

export function prevCodePoint(text, index) {
    if (!text || index <= 0) return { start: 0, char: '' };
    const i = Math.min(index, text.length);
    const code = text.charCodeAt(i - 1);
    if (code >= 0xDC00 && code <= 0xDFFF && i >= 2) {
        const high = text.charCodeAt(i - 2);
        if (high >= 0xD800 && high <= 0xDBFF) {
            return { start: i - 2, char: text.slice(i - 2, i) };
        }
    }
    return { start: i - 1, char: text.slice(i - 1, i) };
}

export function nextCodePoint(text, index) {
    if (!text || index >= text.length) return { end: text ? text.length : 0, char: '' };
    const i = Math.max(0, index);
    const cp = text.codePointAt(i);
    const step = cp > 0xFFFF ? 2 : 1;
    return { end: i + step, char: text.slice(i, i + step) };
}

/**
 * Step backwards over one base character plus any combining marks attached to it.
 */
export function stepClusterLeft(text, cursor) {
    if (!text || cursor <= 0) return 0;
    let i = Math.min(cursor, text.length);
    while (i > 0) {
        const prev = prevCodePoint(text, i);
        if (!COMBINING_MARK_RE.test(prev.char)) break;
        i = prev.start;
    }
    if (i > 0) {
        const base = prevCodePoint(text, i);
        i = base.start;
    }
    return i;
}

/**
 * Step forwards over one base character plus all following combining marks attached to it.
 */
export function stepClusterRight(text, cursor) {
    if (!text) return 0;
    const len = text.length;
    if (cursor >= len) return len;
    let i = Math.max(0, cursor);
    const first = nextCodePoint(text, i);
    i = first.end;
    while (i < len) {
        const next = nextCodePoint(text, i);
        if (!COMBINING_MARK_RE.test(next.char)) break;
        i = next.end;
    }
    return i;
}

/**
 * If cursor landed between a base character (other than newline) and combining mark(s),
 * advance past the trailing combining marks so the cluster is never split.
 */
export function alignClusterBoundary(text, cursor) {
    if (!text || cursor <= 0) return Math.max(0, cursor || 0);
    const len = text.length;
    let i = Math.min(cursor, len);
    if (i > 0 && prevCodePoint(text, i).char === '\n') {
        return i;
    }
    while (i < len) {
        const next = nextCodePoint(text, i);
        if (!COMBINING_MARK_RE.test(next.char)) break;
        i = next.end;
    }
    return i;
}

export function getClusterCategory(cluster) {
    if (!cluster) return 'NONE';
    if (/^\s/u.test(cluster)) return 'SPACE';
    const first = nextCodePoint(cluster, 0).char;
    if (first === ':' || /[\w\p{L}\p{N}]/u.test(first)) return 'WORD';
    if (COMBINING_MARK_RE.test(first)) return 'WORD';
    return 'PUNCT';
}

export function navigateWordLeft(cursor, content) {
    if (!content || cursor <= 0) return 0;
    let target = Math.min(cursor, content.length);

    const prevCat = (pos) => {
        if (pos <= 0) return { start: 0, cat: 'NONE' };
        const start = stepClusterLeft(content, pos);
        return { start, cat: getClusterCategory(content.slice(start, pos)) };
    };

    while (target > 0) {
        const prev = prevCat(target);
        if (prev.cat !== 'SPACE') break;
        target = prev.start;
    }

    if (target > 0) {
        const type = prevCat(target).cat;
        while (target > 0) {
            const prev = prevCat(target);
            if (prev.cat !== type) break;
            target = prev.start;
        }
    }

    return target;
}

export function navigateWordRight(cursor, content) {
    if (!content) return 0;
    const len = content.length;
    if (cursor >= len) return len;
    let target = Math.max(0, cursor);

    const nextCat = (pos) => {
        if (pos >= len) return { end: len, cat: 'NONE' };
        const end = stepClusterRight(content, pos);
        return { end, cat: getClusterCategory(content.slice(pos, end)) };
    };

    while (target < len) {
        const next = nextCat(target);
        if (next.cat !== 'SPACE') break;
        target = next.end;
    }

    if (target < len) {
        const type = nextCat(target).cat;
        while (target < len) {
            const next = nextCat(target);
            if (next.cat !== type) break;
            target = next.end;
        }
    }

    return target;
}
