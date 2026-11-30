/**
 * Generate a compact boustrophedon snake of exact length `n` (`n >= 1`).
 * Works for every positive integer including primes (e.g. 5, 7, 11, 13).
 * Consecutive coordinates are always orthogonally adjacent and form a gapless cluster.
 */
export function generateSnakeCoords(n) {
    if (!Number.isInteger(n) || n < 1) {
        return [];
    }

    const width = n === 1 ? 1 : Math.max(2, Math.ceil(Math.sqrt(n)));
    const coords = [];

    for (let i = 0; i < n; i++) {
        const row = Math.floor(i / width);
        const colInRow = i % width;
        const x = row % 2 === 0 ? colInRow : width - 1 - colInRow;
        const y = row;
        coords.push({ x, y });
    }

    return coords;
}

export function isNeighborCoord(a, b, allowDiagonal = false) {
    if (!a || !b) return false;
    const dx = Math.abs(a.x - b.x);
    const dy = Math.abs(a.y - b.y);
    if (dx === 0 && dy === 0) return false;
    if (allowDiagonal) {
        return dx <= 1 && dy <= 1;
    }
    return dx + dy === 1;
}

function coordKey(c) {
    return `${c.x},${c.y}`;
}

function reverseSegment(arr, start, end) {
    let l = start;
    let r = end;
    while (l < r) {
        const tmp = arr[l];
        arr[l] = arr[r];
        arr[r] = tmp;
        l++;
        r--;
    }
}

/**
 * Scramble a linear story of `n` parts over `n` occupied grid cells
 * by starting from a compact snake and applying Backbite Hamiltonian path moves
 * strictly over the occupied cell set.
 */
export function generateHamiltonianKnot(
    n,
    { allowDiagonal = false, iterations = Math.max(250, n * 45), rng = Math.random } = {}
) {
    const path = generateSnakeCoords(n);
    if (n <= 2) {
        return path;
    }

    const occupiedKeys = new Set(path.map(coordKey));

    const tryBackbiteFromTail = () => {
        const tail = path[n - 1];
        const prevKey = coordKey(path[n - 2]);
        const candidates = [];

        for (let k = 0; k < n - 2; k++) {
            const candidate = path[k];
            const key = coordKey(candidate);
            if (key === prevKey || !occupiedKeys.has(key)) continue;
            if (isNeighborCoord(tail, candidate, allowDiagonal)) {
                candidates.push(k);
            }
        }

        if (candidates.length === 0) return false;
        const chosenK = candidates[Math.floor(rng() * candidates.length)];
        reverseSegment(path, chosenK + 1, n - 1);
        return true;
    };

    const tryBackbiteFromHead = () => {
        const head = path[0];
        const nextKey = coordKey(path[1]);
        const candidates = [];

        for (let k = 2; k < n; k++) {
            const candidate = path[k];
            const key = coordKey(candidate);
            if (key === nextKey || !occupiedKeys.has(key)) continue;
            if (isNeighborCoord(head, candidate, allowDiagonal)) {
                candidates.push(k);
            }
        }

        if (candidates.length === 0) return false;
        const chosenK = candidates[Math.floor(rng() * candidates.length)];
        reverseSegment(path, 0, chosenK - 1);
        return true;
    };

    for (let step = 0; step < iterations; step++) {
        const tryTailFirst = rng() < 0.5;
        if (tryTailFirst) {
            if (!tryBackbiteFromTail()) {
                tryBackbiteFromHead();
            }
        } else {
            if (!tryBackbiteFromHead()) {
                tryBackbiteFromTail();
            }
        }
    }

    return path;
}
