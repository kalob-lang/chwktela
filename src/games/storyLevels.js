// Auto-discover Story Solver level packs in src/games/storySolverLevels*.json
const levelModules = import.meta.glob('./storySolverLevels*.json', { eager: true });

const levelRegistry = new Map();

for (const [path, mod] of Object.entries(levelModules)) {
    const data = mod?.default || mod;
    if (!data) continue;
    const fileName = path.split('/').pop();
    const suffix = fileName.replace(/^storySolverLevels/, '').replace(/\.json$/i, '');
    const writingSystem = data.metadata?.writingSystem || suffix || 'Latin';
    levelRegistry.set(writingSystem, {
        writingSystem,
        fileName,
        data,
    });
}

export function getAvailableStoryWritingSystems() {
    const systems = Array.from(levelRegistry.keys());
    return systems.sort((a, b) => {
        if (a === 'Latin') return -1;
        if (b === 'Latin') return 1;
        return a.localeCompare(b);
    });
}

export function getStoryLevelsEntry(writingSystem = 'Latin') {
    if (writingSystem && levelRegistry.has(writingSystem)) {
        return levelRegistry.get(writingSystem);
    }
    if (levelRegistry.has('Latin')) {
        return levelRegistry.get('Latin');
    }
    return (
        Array.from(levelRegistry.values())[0] || {
            writingSystem: 'Latin',
            fileName: 'storySolverLevels.json',
            data: {
                bookName: 'Story Solver Levels',
                metadata: { writingSystem: 'Latin', font: 'Courier New' },
                parts: {},
            },
        }
    );
}

export function getStoryLevelsBook(writingSystem = 'Latin') {
    return getStoryLevelsEntry(writingSystem).data;
}

export function getStoryLevelsFileName(writingSystem = 'Latin') {
    return getStoryLevelsEntry(writingSystem).fileName;
}
