/**
 * Return all book parts in deterministic grid order:
 * top-to-bottom (y descending), then left-to-right (x ascending).
 */
export function getOrderedPartEntries(bookManager) {
    const partsMap = bookManager?.getAllParts?.() || {};
    return Object.entries(partsMap)
        .map(([key, part]) => {
            const [x, y] = key.split(',').map(Number);
            return { key, x, y, part };
        })
        .sort((a, b) => {
            if (b.y !== a.y) return b.y - a.y;
            return a.x - b.x;
        });
}
