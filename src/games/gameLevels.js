// Auto-discover game level packs in src/games/gameLevels*.json
const levelModules = import.meta.glob('./gameLevels*.json', { eager: true });

const levelRegistry = new Map();

for (const [path, mod] of Object.entries(levelModules)) {
    const data = mod?.default || mod;
    if (!data) continue;
    const fileName = path.split('/').pop();
    const suffix = fileName.replace(/^gameLevels/, '').replace(/\.json$/i, '');
    const writingSystem = data.metadata?.writingSystem || suffix || 'Latin';
    levelRegistry.set(writingSystem, {
        writingSystem,
        fileName,
        data,
    });
}

export function getAvailableGameWritingSystems() {
    const systems = Array.from(levelRegistry.keys());
    return systems.sort((a, b) => {
        if (a === 'Latin') return -1;
        if (b === 'Latin') return 1;
        return a.localeCompare(b);
    });
}

export function getGameLevelsEntry(writingSystem = 'Latin') {
    if (writingSystem && levelRegistry.has(writingSystem)) {
        return levelRegistry.get(writingSystem);
    }
    if (levelRegistry.has('Latin')) {
        return levelRegistry.get('Latin');
    }
    return (
        Array.from(levelRegistry.values())[0] || {
            writingSystem: 'Latin',
            fileName: 'gameLevels.json',
            data: {
                bookName: 'Game Levels',
                metadata: { writingSystem: 'Latin', font: 'Courier New' },
                parts: {},
            },
        }
    );
}

export function getGameLevelsBook(writingSystem = 'Latin') {
    return getGameLevelsEntry(writingSystem).data;
}

export function getGameLevelsFileName(writingSystem = 'Latin') {
    return getGameLevelsEntry(writingSystem).fileName;
}
