/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { existsSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BookMenu, AVAILABLE_BOOK_FONTS, AVAILABLE_BOOK_FONT_SIZES } from '../src/ui/BookMenu.js';
import { BookManager } from '../src/data/BookManager.js';

describe('BookMenu Fonts & Book Font Size', () => {
    let bookManager;
    let typingEngine;
    let bookMenu;

    beforeEach(() => {
        document.body.innerHTML = '';
        bookManager = new BookManager();
        bookManager.saveToStorage = vi.fn();
        typingEngine = {
            getAvailableMappings: () => ['Latin', 'Abugida'],
        };
        bookMenu = new BookMenu();
        bookMenu.setDependencies(bookManager, typingEngine);
    });

    it('includes all requested DejaVu and Noto fonts and declares matching @font-face files', () => {
        const expectedFonts = [
            'DejaVu Sans',
            'DejaVu Sans Condensed',
            'DejaVu Sans Light',
            'DejaVu Sans Mono',
            'DejaVu Serif',
            'DejaVu Serif Condensed',
            'Noto Sans',
            'Noto Serif',
        ];

        for (const fontName of expectedFonts) {
            expect(AVAILABLE_BOOK_FONTS).toContain(fontName);
        }

        const css = readFileSync(resolve(process.cwd(), 'style.css'), 'utf8');
        for (const fontName of expectedFonts) {
            expect(css).toContain(`font-family: '${fontName}'`);
        }

        const expectedFiles = [
            'DejaVuSans.ttf',
            'DejaVuSans-Bold.ttf',
            'DejaVuSansCondensed.ttf',
            'DejaVuSansCondensed-Bold.ttf',
            'DejaVuSans-ExtraLight.ttf',
            'DejaVuSansMono.ttf',
            'DejaVuSansMono-Bold.ttf',
            'DejaVuSerif.ttf',
            'DejaVuSerif-Bold.ttf',
            'DejaVuSerifCondensed.ttf',
            'DejaVuSerifCondensed-Bold.ttf',
            'NotoSans.ttf',
            'NotoSerif.ttf',
        ];
        for (const file of expectedFiles) {
            expect(existsSync(resolve(process.cwd(), 'public/fonts', file))).toBe(true);
        }
    });

    it('exposes Book Font Size option and cycles font size metadata forward and backward', () => {
        const onAction = vi.fn();
        bookMenu.onAction = onAction;
        bookMenu.open();

        const fontSizeOpt = bookMenu.options.find((opt) => opt.key === 'fontSize');
        expect(fontSizeOpt).toBeDefined();
        expect(fontSizeOpt.label).toBe('Book Font Size');
        expect(fontSizeOpt.type).toBe('select');
        expect(fontSizeOpt.value).toBe('24px');
        expect(fontSizeOpt.values).toEqual(AVAILABLE_BOOK_FONT_SIZES);

        bookMenu.onRight(fontSizeOpt);
        expect(bookManager.metadata.fontSize).toBe('28px');
        expect(bookManager.saveToStorage).toHaveBeenCalledTimes(1);
        expect(onAction).toHaveBeenCalledWith('update_metadata');

        bookMenu.onLeft(fontSizeOpt);
        expect(bookManager.metadata.fontSize).toBe('24px');

        // Also select one of the new fonts
        const fontOpt = bookMenu.options.find((opt) => opt.key === 'font');
        const targetIdx = fontOpt.values.indexOf('Noto Serif');
        expect(targetIdx).toBeGreaterThan(-1);
        fontOpt.value = fontOpt.values[targetIdx - 1];
        bookMenu.onRight(fontOpt);
        expect(bookManager.metadata.font).toBe('Noto Serif');
    });

    it('gracefully handles books without an existing fontSize in metadata', () => {
        bookManager.loadBook({
            parts: { '0,0': { name: 'Main', content: 'abc', cursor: 0 } },
            metadata: { writingSystem: 'Latin', font: 'DejaVu Sans' },
        }, 'legacy.htz');

        expect(bookManager.metadata.fontSize).toBe('24px');

        // Unrecognized fontSize falls back safely when cycling
        bookManager.metadata.fontSize = '22px';
        bookMenu.open();
        const fontSizeOpt = bookMenu.options.find((opt) => opt.key === 'fontSize');
        bookMenu.onRight(fontSizeOpt);
        expect(bookManager.metadata.fontSize).toBe('28px');
    });
});
