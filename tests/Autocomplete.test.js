/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SpellChecker } from '../src/spell/SpellChecker.js';
import { SettingsManager } from '../src/ui/SettingsManager.js';
import { FocusManager } from '../src/ui/FocusManager.js';
import { EditorRenderer } from '../src/ui/EditorRenderer.js';
import { EditorMode } from '../src/modes/EditorMode.js';
import { InputRouter } from '../src/input/InputRouter.js';
import { BookManager } from '../src/data/BookManager.js';
import { HistoryManager } from '../src/data/HistoryManager.js';
import { TypingEngine } from '../src/engine/TypingEngine.js';

function makeInput(overrides = {}) {
    const { dpad = {}, ...buttonOverrides } = overrides;
    return {
        buttons: {
            north: false,
            south: false,
            east: false,
            west: false,
            lb: false,
            rb: false,
            lt: false,
            rt: false,
            l3: false,
            r3: false,
            start: false,
            select: false,
            ...buttonOverrides,
            dpad: {
                up: false,
                down: false,
                left: false,
                right: false,
                ...dpad,
            },
        },
        sticks: {
            left: { active: false, sector: null },
            right: { active: false, sector: null },
        },
        mode: { bothTriggers: false },
    };
}

describe('Lexeme-Level Autocomplete', () => {
    let spellChecker;
    let settingsManager;
    let focusManager;
    let bookManager;
    let historyManager;
    let typingEngine;
    let renderer;
    let gamepadManager;
    let editorMode;
    let inputRouter;

    function createFakeGamepad(buttons = {}, sticks = {}) {
        const gpButtons = new Array(17).fill(null).map(() => ({ pressed: false, value: 0 }));
        const mapBtn = {
            south: 0,
            east: 1,
            west: 2,
            north: 3,
            lb: 4,
            rb: 5,
            lt: 6,
            rt: 7,
            select: 8,
            start: 9,
            l3: 10,
            r3: 11,
            up: 12,
            down: 13,
            left: 14,
            right: 15,
        };
        for (const [key, val] of Object.entries(buttons)) {
            if (val && mapBtn[key] !== undefined) {
                gpButtons[mapBtn[key]] = { pressed: true, value: 1 };
            }
        }
        return {
            index: 0,
            id: 'Test Gamepad',
            mapping: 'standard',
            connected: true,
            buttons: gpButtons,
            axes: [
                sticks.lx || 0,
                sticks.ly || 0,
                sticks.rx || 0,
                sticks.ry || 0,
            ],
        };
    }

    function setupEditor(initialContent = '', initialCursor = initialContent.length, scriptName = 'Latin') {
        bookManager.book['0,0'] = { name: 'Main', x: 0, y: 0, content: initialContent, cursor: initialCursor };
        bookManager.currentPartKey = '0,0';
        bookManager.metadata.writingSystem = scriptName;
        typingEngine.setMapping(scriptName);
        editorMode.resetState();
        renderer.render(bookManager.getCurrentPart());
    }

    function simulateTypedText(nextChar) {
        const part = bookManager.getCurrentPart();
        const cursor = part.cursor ?? part.content.length;
        const nextContent = part.content.slice(0, cursor) + nextChar + part.content.slice(cursor);
        typingEngine.processFrame = vi.fn().mockImplementationOnce(() => ({
            text: typingEngine.state.text + nextChar,
            mode: 'BASE',
        }));
        // Run frame via inputRouter -> editorMode
        const frame = makeInput();
        inputRouter.route(frame, {});
        gamepadManager.lastButtons = { ...frame.buttons };
        return nextContent;
    }

    function simulateLBBackspace() {
        typingEngine.processFrame = vi.fn().mockImplementationOnce(() => {
            const nextText = typingEngine.state.text.slice(0, -1);
            typingEngine.state.text = nextText;
            return { text: nextText, mode: 'BASE' };
        });
        const frame = makeInput({ lb: true });
        inputRouter.route(frame, {});
        gamepadManager.lastButtons = { ...frame.buttons };
        inputRouter.route(makeInput(), {});
        gamepadManager.lastButtons = makeInput().buttons;
    }

    function sendFrame(overrides = {}) {
        const frame = makeInput(overrides);
        const origProcess = typingEngine.processFrame;
        typingEngine.processFrame = vi.fn().mockImplementation(() => ({
            text: typingEngine.state.text,
            mode: 'BASE',
        }));
        inputRouter.route(frame, {});
        gamepadManager.lastButtons = { ...frame.buttons };
        typingEngine.processFrame = origProcess;
    }

    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
        Element.prototype.scrollIntoView = vi.fn();

        document.body.innerHTML = `
            <div class="editor-container">
                <div id="editor-view" class="custom-editor"></div>
                <div id="autocomplete-dropdown" class="autocomplete-dropdown checking-corrections-dropdown" style="display: none;"></div>
            </div>
        `;

        settingsManager = new SettingsManager();
        focusManager = new FocusManager();
        bookManager = new BookManager();
        bookManager.saveToStorage = vi.fn();
        historyManager = new HistoryManager(bookManager);
        typingEngine = new TypingEngine();
        spellChecker = new SpellChecker(
            localStorage,
            () => bookManager.metadata?.writingSystem || typingEngine.currentMappingName || 'Latin'
        );
        renderer = new EditorRenderer('editor-view', typingEngine, settingsManager, spellChecker);

        // Mock cursor bounding rect so dropdown positioning is deterministic in jsdom
        const origRender = renderer.render.bind(renderer);
        renderer.render = (...args) => {
            origRender(...args);
            const container = document.querySelector('.editor-container');
            if (container) {
                container.getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 });
            }
            const cursorEl = document.querySelector('#editor-view .cursor');
            if (cursorEl) {
                cursorEl.getBoundingClientRect = () => ({ left: 42, top: 20, right: 44, bottom: 44, width: 2, height: 24 });
            }
        };

        gamepadManager = {
            lastStart: false,
            lastSelect: false,
            lastButtons: makeInput().buttons,
            getActiveGamepad: vi.fn(() => createFakeGamepad()),
        };

        editorMode = new EditorMode({
            typingEngine,
            bookManager,
            historyManager,
            focusManager,
            gridOverview: { setCursor: vi.fn(), syncInputState: vi.fn(), setLinkTarget: vi.fn() },
            overviewMode: { cursor: { x: 0, y: 0 }, syncInputState: vi.fn(), handleInput: vi.fn() },
            visualizer: { update: vi.fn() },
            gamepadManager,
            renderer,
            settingsManager,
            spellChecker,
            showNotification: vi.fn(),
        });

        inputRouter = new InputRouter({
            focusManager,
            gutterMode: { handleInput: vi.fn() },
            overviewMode: { handleInput: vi.fn() },
            editorMode,
            visualSelectMode: { handleInput: vi.fn() },
            renamingMode: { handleInput: vi.fn() },
            settingsManager: { isOpen: false, handleInput: vi.fn() },
            gamepadMenu: { isOpen: false, handleInput: vi.fn() },
            bookMenu: { isOpen: false, handleInput: vi.fn() },
            helpManager: { isOpen: false, handleInput: vi.fn() },
            gridOverview: { setLinkTarget: vi.fn(), syncInputState: vi.fn() },
            gamepadManager,
            typingEngine,
        });
    });

    describe('SpellChecker lexeme-level suggestions', () => {
        it('returns lexeme suggestions with English meanings and handles prefix stripping', () => {
            const tagRes = spellChecker.getAutocompleteSuggestions('tag', 3, 'Latin');
            expect(tagRes).not.toBeNull();
            expect(tagRes.options[0].word).toBe('tag');
            expect(tagRes.options[0].eng).toContain('Sun');
            expect(tagRes.options.map((o) => o.word)).toContain('tagz');

            // Leading vowel prefix stripped ('ap' -> suggests 'p...' starting at index 1)
            const apRes = spellChecker.getAutocompleteSuggestions('ap', 2, 'Latin');
            expect(apRes).not.toBeNull();
            const penOpt = apRes.options.find((o) => o.word === 'pen');
            expect(penOpt).toBeDefined();
            expect(penOpt.origFrom).toBe(1);
            expect(penOpt.eng).toContain('Pain');
        });

        it('handles suffixes after noun/number roots and triggers a word boundary on u', () => {
            // Suffix completion after root
            const suffixRes = spellChecker.getAutocompleteSuggestions('projhi', 6, 'Latin');
            expect(suffixRes).not.toBeNull();
            const idh = suffixRes.options.find((o) => o.word === 'idh');
            expect(idh).toBeDefined();
            expect(idh.origFrom).toBe(5);

            // Prefixed root + suffix
            const prefixedSuffixRes = spellChecker.getAutocompleteSuggestions('iprojhi', 7, 'Latin');
            expect(prefixedSuffixRes).not.toBeNull();
            const prefixedIdh = prefixedSuffixRes.options.find((o) => o.word === 'idh');
            expect(prefixedIdh).toBeDefined();
            expect(prefixedIdh.origFrom).toBe(6);

            // 'u' triggers a word boundary (clears at 'tagu', suggests nouns from after 'u' at 'tagup')
            expect(spellChecker.getAutocompleteSuggestions('tagu', 4, 'Latin')).toBeNull();

            const compoundRes = spellChecker.getAutocompleteSuggestions('tagup', 5, 'Latin');
            expect(compoundRes).not.toBeNull();
            expect(compoundRes.options.every((o) => o.cat === 'Noun/Number')).toBe(true);
            const compPen = compoundRes.options.find((o) => o.word === 'pen');
            expect(compPen).toBeDefined();
            expect(compPen.origFrom).toBe(4);

            // 3+ noun compound boundary ('tagupenut' -> from 8)
            const thirdCompound = spellChecker.getAutocompleteSuggestions('tagupenut', 9, 'Latin');
            expect(thirdCompound).not.toBeNull();
            expect(thirdCompound.options.every((o) => o.cat === 'Noun/Number')).toBe(true);
            const thirdTag = thirdCompound.options.find((o) => o.word === 'tag');
            expect(thirdTag).toBeDefined();
            expect(thirdTag.origFrom).toBe(8);
        });

        it('supports add_words and Abugida script conversion with combining vowel suffixes', () => {
            spellChecker.saveAddWordsText('mycustom');
            const customRes = spellChecker.getAutocompleteSuggestions('mycust', 6, 'Latin');
            expect(customRes).not.toBeNull();
            expect(customRes.options.some((o) => o.word === 'mycustom')).toBe(true);

            // Abugida 'tag' = 'ʌ̀ↄ'
            const abuTag = spellChecker.getAutocompleteSuggestions('ʌ̀ↄ', 3, 'Abugida');
            expect(abuTag).not.toBeNull();
            expect(abuTag.options[0].displayWord).toBe('ʌ̀ↄ');
            expect(abuTag.options[0].eng).toContain('Sun');

            // Abugida 'tagu' ('ʌ̀ↄ̈' or 'ʌ̀ↄ:') clears at boundary
            expect(spellChecker.getAutocompleteSuggestions('ʌ̀ↄ̈', 4, 'Abugida')).toBeNull();
            expect(spellChecker.getAutocompleteSuggestions('ʌ̀ↄ:', 4, 'Abugida')).toBeNull();

            // Abugida 'tagup' ('ʌ̀ↄ:e') preserves 'ʌ̀ↄ:' and replaces 'e' at index 4
            const abuTagup = spellChecker.getAutocompleteSuggestions('ʌ̀ↄ:e', 5, 'Abugida');
            expect(abuTagup).not.toBeNull();
            const abuPen = abuTagup.options.find((o) => o.word === 'pen');
            expect(abuPen).toBeDefined();
            expect(abuPen.origFrom).toBe(4);
            expect(abuPen.insertText).toBe('éƞ');

            // Abugida 'projhi' ('eɽ̇ɜ̱̂') completes 'idh' without inserting onset anchor 'ı'
            const abuProjhi = spellChecker.getAutocompleteSuggestions('eɽ̇ɜ̱̂', 6, 'Abugida');
            expect(abuProjhi).not.toBeNull();
            const abuIdh = abuProjhi.options.find((o) => o.word === 'idh');
            expect(abuIdh).toBeDefined();
            expect(abuIdh.origFrom).toBe(5);
            expect(abuIdh.insertText).toBe('\u0302v̱');
        });
    });

    describe('Editor UI, D-Pad navigation, LB, u-boundary, RB, Left/Right, Start, and Settings', () => {
        it('renders dropdown below cursor with suggestions and English meanings when enabled, and respects Settings toggle', () => {
            expect(settingsManager.config.autocomplete).toBe(true);
            setupEditor('ta', 2);

            simulateTypedText('g'); // 'tag'
            const dropdown = document.getElementById('autocomplete-dropdown');
            expect(dropdown.style.display).toBe('block');
            expect(dropdown.style.top).toBe('50px'); // cursor bottom 44 + 6
            expect(dropdown.style.left).toBe('42px');

            const items = Array.from(dropdown.querySelectorAll('.autocomplete-item'));
            expect(items.length).toBe(3);
            expect(items[0].querySelector('.autocomplete-word').textContent).toBe('tag');
            expect(items[0].querySelector('.autocomplete-eng').textContent).toContain('Sun');
            expect(items[0].classList.contains('selected')).toBe(true);

            // Turning autocomplete off clears dropdown and prevents future triggering
            settingsManager.config.autocomplete = false;
            editorMode.clearAutocomplete();
            expect(dropdown.style.display).toBe('none');

            setupEditor('ta', 2);
            simulateTypedText('g');
            expect(dropdown.style.display).toBe('none');
            expect(editorMode.hasActiveAutocomplete()).toBe(false);
        });

        it('navigates suggestions with D-Pad Up/Down without moving editor cursor and completes selected item on RB', () => {
            setupEditor('line one\nta', 11); // multiline to verify cursor doesn't move lines
            simulateTypedText('g'); // 'line one\ntag'

            const dropdown = document.getElementById('autocomplete-dropdown');
            expect(editorMode.autocompleteDropdown.selectedIndex).toBe(0);

            // D-Pad Down moves selection from 'tag' (0) to 'tagz' (1)
            sendFrame({ dpad: { down: true } });
            sendFrame();
            expect(editorMode.autocompleteDropdown.selectedIndex).toBe(1);
            expect(bookManager.getCurrentPart().cursor).toBe(12); // cursor stayed on line 2
            const items = dropdown.querySelectorAll('.autocomplete-item');
            expect(items[1].classList.contains('selected')).toBe(true);
            expect(items[1].querySelector('.autocomplete-word').textContent).toBe('tagz');

            // D-Pad Up wraps back to 0, then Up again wraps to last item (2: 'stag')
            sendFrame({ dpad: { up: true } });
            sendFrame();
            expect(editorMode.autocompleteDropdown.selectedIndex).toBe(0);
            sendFrame({ dpad: { up: true } });
            sendFrame();
            expect(editorMode.autocompleteDropdown.selectedIndex).toBe(2);

            // Up once more to index 1 ('tagz') and click RB to complete
            sendFrame({ dpad: { up: true } });
            sendFrame();
            expect(editorMode.autocompleteDropdown.selectedIndex).toBe(1);

            sendFrame({ rb: true });
            expect(bookManager.getCurrentPart().content).toBe('line one\ntagz');
            expect(bookManager.getCurrentPart().cursor).toBe(13);
            expect(editorMode.hasActiveAutocomplete()).toBe(false);
            expect(dropdown.style.display).toBe('none');

            // Clicking RB when dropdown is closed inserts normal Tab
            sendFrame();
            sendFrame({ rb: true });
            expect(bookManager.getCurrentPart().content).toBe('line one\ntagz\t');
        });

        it('updates suggestions on LB (backspace) and treats letter u as a lexeme boundary', () => {
            setupEditor('ta', 2);
            simulateTypedText('g'); // 'tag' -> 3 matches
            expect(editorMode.autocompleteDropdown.options.map((o) => o.word)).toEqual(['tag', 'tagz', 'stag']);

            // Type 'u' -> triggers word boundary, clears dropdown
            simulateTypedText('u'); // 'tagu'
            expect(editorMode.hasActiveAutocomplete()).toBe(false);
            expect(document.getElementById('autocomplete-dropdown').style.display).toBe('none');

            // Type 'p' -> 'tagup', opens Noun/Number suggestions from after 'u'
            simulateTypedText('p');
            expect(editorMode.hasActiveAutocomplete()).toBe(true);
            expect(editorMode.autocompleteDropdown.options.every((o) => o.cat === 'Noun/Number')).toBe(true);

            // LB -> 'tagu' (clears dropdown again)
            simulateLBBackspace();
            expect(bookManager.getCurrentPart().content).toBe('tagu');
            expect(editorMode.hasActiveAutocomplete()).toBe(false);

            // LB -> 'tag' (restores 3 suggestions)
            simulateLBBackspace();
            expect(bookManager.getCurrentPart().content).toBe('tag');
            expect(editorMode.hasActiveAutocomplete()).toBe(true);
            expect(editorMode.autocompleteDropdown.options.map((o) => o.word)).toEqual(['tag', 'tagz', 'stag']);

            // LB -> 'ta' (updates suggestions to reflect one less char)
            simulateLBBackspace();
            expect(bookManager.getCurrentPart().content).toBe('ta');
            expect(editorMode.hasActiveAutocomplete()).toBe(true);
            expect(editorMode.autocompleteDropdown.options.length).toBeGreaterThan(3);

            // Type 'u' boundary again -> 'p' -> RB completes 'pen' after 'tagu'
            simulateTypedText('g');
            simulateTypedText('u');
            simulateTypedText('p');
            const penIdx = editorMode.autocompleteDropdown.options.findIndex((o) => o.word === 'pen');
            expect(penIdx).toBeGreaterThanOrEqual(0);
            editorMode.autocompleteDropdown.selectedIndex = penIdx;
            sendFrame({ rb: true });
            expect(bookManager.getCurrentPart().content).toBe('tagupen');
        });

        it('clears autocomplete dropdown when pressing D-Pad Left or Right in addition to moving cursor', () => {
            setupEditor('ta', 2);
            simulateTypedText('g'); // 'tag', cursor at 3
            expect(editorMode.hasActiveAutocomplete()).toBe(true);

            // D-Pad Left moves cursor to 2 and clears dropdown
            sendFrame({ dpad: { left: true } });
            sendFrame();
            expect(bookManager.getCurrentPart().cursor).toBe(2);
            expect(editorMode.hasActiveAutocomplete()).toBe(false);
            expect(document.getElementById('autocomplete-dropdown').style.display).toBe('none');

            // Re-trigger at end ('tag' + 'z') and test D-Pad Right at end also clears dropdown
            setupEditor('ta', 2);
            simulateTypedText('g');
            expect(editorMode.hasActiveAutocomplete()).toBe(true);
            sendFrame({ dpad: { right: true } });
            sendFrame();
            expect(editorMode.hasActiveAutocomplete()).toBe(false);
            expect(document.getElementById('autocomplete-dropdown').style.display).toBe('none');
        });

        it('clears autocomplete on Start instead of opening Gutter, then opens Gutter on subsequent Start', () => {
            setupEditor('ta', 2);
            simulateTypedText('g');
            expect(editorMode.hasActiveAutocomplete()).toBe(true);
            expect(focusManager.mode).toBe('EDITOR');

            // First Start press -> clears autocomplete, stays in EDITOR
            sendFrame({ start: true });
            expect(editorMode.hasActiveAutocomplete()).toBe(false);
            expect(document.getElementById('autocomplete-dropdown').style.display).toBe('none');
            expect(focusManager.mode).toBe('EDITOR');

            // Release Start
            sendFrame({ start: false });

            // Second Start press -> opens GUTTER
            sendFrame({ start: true });
            expect(focusManager.mode).toBe('GUTTER');
        });

        it('completes the Abugida lexeme cleanly when RB is pressed in Abugida mode', () => {
            // 'ʌ̀ↄ:e' = 'tagup' in Abugida ('ʌ\u0300ↄ:' has length 4)
            setupEditor('ʌ̀ↄ:', 4, 'Abugida');
            simulateTypedText('e'); // 'ʌ̀ↄ:e' -> suggestions for 'p' after 'tagu'
            expect(editorMode.hasActiveAutocomplete()).toBe(true);

            const penIdx = editorMode.autocompleteDropdown.options.findIndex((o) => o.word === 'pen');
            expect(penIdx).toBeGreaterThanOrEqual(0);
            editorMode.autocompleteDropdown.selectedIndex = penIdx;

            sendFrame({ rb: true });
            expect(bookManager.getCurrentPart().content).toBe('ʌ̀ↄ:éƞ');
            expect(editorMode.hasActiveAutocomplete()).toBe(false);
        });

        it('works end-to-end with real TypingEngine (stick release, LB, RB without extra tab, mouse click, and Undo)', async () => {
            setupEditor('ta', 2, 'Latin');
            const idleGp = createFakeGamepad();
            typingEngine.resetInputState(idleGp);

            // Simulate releasing left stick after selecting 'g' (RT + Right NW = 'g')
            typingEngine.state.pendingChar = 'g';
            typingEngine.state.lastInput = typingEngine.mapper.map(idleGp);
            typingEngine.lastFrameSticks = {
                left: { active: false, sector: null },
                right: { active: true, sector: 'NORTH_WEST' },
            };
            let mapped = typingEngine.mapper.map(idleGp);
            inputRouter.route(mapped, idleGp);
            gamepadManager.lastButtons = { ...mapped.buttons };

            expect(bookManager.getCurrentPart().content).toBe('tag');
            expect(editorMode.hasActiveAutocomplete()).toBe(true);
            expect(editorMode.autocompleteDropdown.options.map((o) => o.word)).toEqual(['tag', 'tagz', 'stag']);

            // Real LB press deletes 'g' -> updates suggestions to 'ta'
            const lbGp = createFakeGamepad({ lb: true });
            mapped = typingEngine.mapper.map(lbGp);
            inputRouter.route(mapped, lbGp);
            gamepadManager.lastButtons = { ...mapped.buttons };
            expect(bookManager.getCurrentPart().content).toBe('ta');
            expect(editorMode.hasActiveAutocomplete()).toBe(true);
            expect(editorMode.autocompleteDropdown.options.length).toBeGreaterThan(3);

            // Release LB
            mapped = typingEngine.mapper.map(idleGp);
            inputRouter.route(mapped, idleGp);
            gamepadManager.lastButtons = { ...mapped.buttons };

            // Select 'tagz' by finding index, navigating Down, then pressing real RB
            const tagzIdx = editorMode.autocompleteDropdown.options.findIndex((o) => o.word === 'tagz');
            expect(tagzIdx).toBeGreaterThanOrEqual(0);
            for (let i = 0; i < tagzIdx; i++) {
                const downGp = createFakeGamepad({ down: true });
                mapped = typingEngine.mapper.map(downGp);
                inputRouter.route(mapped, downGp);
                gamepadManager.lastButtons = { ...mapped.buttons };

                mapped = typingEngine.mapper.map(idleGp);
                inputRouter.route(mapped, idleGp);
                gamepadManager.lastButtons = { ...mapped.buttons };
            }

            const rbGp = createFakeGamepad({ rb: true });
            mapped = typingEngine.mapper.map(rbGp);
            inputRouter.route(mapped, rbGp);
            gamepadManager.lastButtons = { ...mapped.buttons };

            // Completed 'tagz' with NO trailing tab!
            expect(bookManager.getCurrentPart().content).toBe('tagz');
            expect(editorMode.hasActiveAutocomplete()).toBe(false);

            // Undo (Y + LT) reverts the completed suffix cleanly
            const undoGp = createFakeGamepad({ north: true, lt: true });
            mapped = typingEngine.mapper.map(undoGp);
            inputRouter.route(mapped, undoGp);
            gamepadManager.lastButtons = { ...mapped.buttons };
            await Promise.resolve();
            expect(bookManager.getCurrentPart().content).toBe('ta');
        });
    });
});
