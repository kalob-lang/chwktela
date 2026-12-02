
/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EditorMode } from '../src/modes/EditorMode';
import { FocusManager } from '../src/ui/FocusManager';

describe('EditorMode', () => {
    let editorMode;
    let mocks;

    beforeEach(() => {
        mocks = {
            typingEngine: {
                reset: vi.fn(),
                processFrame: vi.fn().mockReturnValue(null),
                state: { mode: 'INITIAL', syllable: '' },
                getFormattedSyllable: vi.fn().mockReturnValue(''),
                mappings: {}
            },
            bookManager: {
                getCurrentPart: vi.fn().mockReturnValue({ content: "Hello World", cursor: 5 }),
                setCurrentPartContent: vi.fn(),
                setPartCursor: vi.fn(),
                currentPartKey: "0,0",
                selectPart: vi.fn(),
                setDesiredColumn: vi.fn(),
                getDesiredColumn: vi.fn()
            },
            historyManager: {
                undo: vi.fn().mockResolvedValue(null),
                redo: vi.fn().mockResolvedValue(null),
                push: vi.fn()
            },
            focusManager: {
                setMode: vi.fn(),
                setModifierState: vi.fn(),
                updateModeIcon: vi.fn()
            },
            gridOverview: {
                setCursor: vi.fn(),
                syncInputState: vi.fn(),
                setLinkTarget: vi.fn()
            },
            visualizer: {
                update: vi.fn()
            },
            gamepadManager: {
                lastButtons: {}, // EditorMode reads this for Modifiers
                getActiveGamepad: vi.fn().mockReturnValue({})
            },
            renderer: {
                render: vi.fn()
            },
            showNotification: vi.fn(),
            onPaste: vi.fn(),
            onVisualSelect: vi.fn()
        };

        editorMode = new EditorMode({ ...mocks, onVisualSelect: mocks.onVisualSelect });
    });

    it('initializes correctly', () => {
        expect(editorMode).toBeDefined();
        // EditorMode specific init checks
    });

    describe('Navigation (Editor Specific overrides)', () => {
        // "Hello World"
        // 01234567890
        // Hello World

        it('handles Word Left: Jumps to start of word', () => {
            const frameInput = { buttons: { dpad: { left: true }, north: true } };
            // "Hello| World" (5) -> "|Hello World" (0)
            mocks.bookManager.getCurrentPart.mockReturnValue({ content: "Hello World", cursor: 5 });
            editorMode.handleInput(frameInput, {});
            expect(mocks.bookManager.setPartCursor).toHaveBeenCalledWith(0);
        });

        it('handles Word Left: Jumps over spaces and previous word', () => {
            const frameInput = { buttons: { dpad: { left: true }, north: true } };
            // "Hello World|" (11) -> "Hello |World" (6)
            mocks.bookManager.getCurrentPart.mockReturnValue({ content: "Hello World", cursor: 11 });
            editorMode.handleInput(frameInput, {});
            expect(mocks.bookManager.setPartCursor).toHaveBeenCalledWith(6);
        });

        it('handles Word Left: Punctuation is separate', () => {
            const frameInput = { buttons: { dpad: { left: true }, north: true } };
            // "Hello.World" (11) . at 5.
            // "Hello.W|orld" (7) -> "Hello.|World" (6)
            mocks.bookManager.getCurrentPart.mockReturnValue({ content: "Hello.World", cursor: 7 });
            editorMode.handleInput(frameInput, {});
            expect(mocks.bookManager.setPartCursor).toHaveBeenCalledWith(6);

            // Simulate release to reset 'justPressed' logic
            editorMode.handleInput({ buttons: { dpad: { left: false }, north: true } }, {});

            // "Hello.|World" (6) -> "Hello|.World" (5) (Dots are punct)
            // Wait, "Hello|.World". Left from 6 (.) -> 5?
            // "Start of current word". Current word is ".". Start is 5.
            // So 6 -> 5.
            mocks.bookManager.setPartCursor.mockClear();
            mocks.bookManager.getCurrentPart.mockReturnValue({ content: "Hello.World", cursor: 6 });
            editorMode.handleInput(frameInput, {});
            expect(mocks.bookManager.setPartCursor).toHaveBeenCalledWith(5);
        });

        it('handles Word Right: Jumps to end of word', () => {
            const frameInput = { buttons: { dpad: { right: true }, north: true } };
            // "H|ello World" (1) -> "Hello| World" (5)
            mocks.bookManager.getCurrentPart.mockReturnValue({ content: "Hello World", cursor: 1 });
            editorMode.handleInput(frameInput, {});
            expect(mocks.bookManager.setPartCursor).toHaveBeenCalledWith(5);
        });

        it('handles Word Right: Jumps over spaces to next word end', () => {
            const frameInput = { buttons: { dpad: { right: true }, north: true } };
            // "Hello| World" (5) -> "Hello World|" (11)
            mocks.bookManager.getCurrentPart.mockReturnValue({ content: "Hello World", cursor: 5 });
            editorMode.handleInput(frameInput, {});
            expect(mocks.bookManager.setPartCursor).toHaveBeenCalledWith(11);
        });
    });

    describe('Paste Trigger', () => {
        it('calls onPaste when Y + L3 is pressed', () => {
            // Need to set modifier held first or in same frame?
            // EditorMode checks `this.isModifierHeld = frameInput.buttons.north` at start.
            // Then checks `if (this.isModifierHeld ...)`

            mocks.typingEngine.state.mode = 'BASE'; // Required for paste check

            const frameInput = {
                buttons: { dpad: {}, north: true, l3: true }
            };

            editorMode.handleInput(frameInput, {});
            expect(mocks.onPaste).toHaveBeenCalled();
        });

        it('handles "Real" Paste from Clipboard API when onPaste is missing', async () => {
            // 1. Remove onPaste mock to trigger internal logic
            editorMode.onPaste = null;

            // 2. Mock Clipboard
            const clipboardText = "PastedText";
            Object.defineProperty(navigator, 'clipboard', {
                value: {
                    readText: vi.fn().mockResolvedValue(clipboardText)
                },
                writable: true
            });

            // 3. Setup Initial State
            mocks.bookManager.getCurrentPart.mockReturnValue({ content: "StartEnd", cursor: 5 });
            // Content: "StartEnd", Cursor: 5 (Between t and E) -> "Start|End"

            // 4. Trigger Paste
            await editorMode.paste();

            // 5. Assertions
            // Should verify content updated
            expect(mocks.bookManager.setCurrentPartContent).toHaveBeenCalledWith("StartPastedTextEnd");
            // Should verify cursor move
            expect(mocks.bookManager.setPartCursor).toHaveBeenCalledWith(5 + clipboardText.length);
            // Should verify history push
            expect(mocks.historyManager.push).toHaveBeenCalledWith(expect.objectContaining({
                type: 'ADD_TEXT',
                data: { text: clipboardText, index: 5 }
            }));
        });
    });

    describe('Atomic Citation Navigation', () => {
        it('skips over Atomic Citations ({{cite:x,y}}) during navigation', () => {
            // Content: "A{{cite:1,1}}B"
            // Tag: "{{cite:1,1}}"
            // Length: 12 chars ("{{" + "cite:1,1" + "}}")
            // Indices:
            // 0: A
            // 1: { (Start of tag)
            // ...
            // 13: B (After tag? 1 + 12 = 13. Index 13 is 'B')

            const content = "A{{cite:1,1}}B";
            mocks.bookManager.getCurrentPart.mockReturnValue({ content: content, cursor: 1 }); // Before '{{'

            // 1. Navigate Right (Into the tag)
            editorMode.handleInput({ buttons: { dpad: { right: true } } }, {});

            expect(mocks.bookManager.setPartCursor).toHaveBeenLastCalledWith(13);

            // 2. Navigate Left (From End)
            mocks.bookManager.getCurrentPart.mockReturnValue({ content: content, cursor: 13 });

            editorMode.handleInput({ buttons: { dpad: { left: true } } }, {});

            expect(mocks.bookManager.setPartCursor).toHaveBeenLastCalledWith(1); // Back to start of tag
        });
    });

    describe('Adjacent Part Switching (Select + D-Pad)', () => {
        it('switches to an existing adjacent part and syncs state', () => {
            const current = { x: 0, y: 0, name: 'Main', content: 'abc', cursor: 3 };
            const neighbor = { x: 1, y: 0, name: 'Next', content: 'xyz', cursor: 1 };

            mocks.bookManager.getCurrentPart
                .mockReturnValueOnce(current)
                .mockReturnValue(neighbor);
            mocks.bookManager.getPart = vi.fn().mockReturnValue(neighbor);
            mocks.bookManager.createPart = vi.fn();
            mocks.bookManager.saveToStorage = vi.fn();
            mocks.typingEngine.resetInputState = vi.fn();
            mocks.overviewMode = { cursor: { x: 0, y: 0 } };
            editorMode.overviewMode = mocks.overviewMode;

            const switched = editorMode.switchAdjacentPart(1, 0);

            expect(switched).toBe(true);
            expect(mocks.bookManager.createPart).not.toHaveBeenCalled();
            expect(mocks.bookManager.selectPart).toHaveBeenCalledWith(1, 0);
            expect(mocks.overviewMode.cursor).toEqual({ x: 1, y: 0 });
            expect(mocks.gridOverview.setCursor).toHaveBeenCalledWith(1, 0);
            expect(mocks.typingEngine.reset).toHaveBeenCalledWith('xyz');
            expect(mocks.renderer.render).toHaveBeenCalledWith(neighbor, null);
        });

        it('creates and switches to an empty adjacent grid cell', () => {
            const current = { x: 0, y: 0, name: 'Main', content: 'abc', cursor: 3 };
            const created = { x: 0, y: 1, name: 'part one', content: '', cursor: 0 };

            mocks.bookManager.getCurrentPart
                .mockReturnValueOnce(current)
                .mockReturnValue(created);
            mocks.bookManager.getPart = vi.fn().mockReturnValue(undefined);
            mocks.bookManager.createPart = vi.fn();
            mocks.bookManager.saveToStorage = vi.fn();
            mocks.typingEngine.resetInputState = vi.fn();

            const switched = editorMode.switchAdjacentPart(0, 1);

            expect(switched).toBe(true);
            expect(mocks.bookManager.createPart).toHaveBeenCalledWith(0, 1);
            expect(mocks.historyManager.push).toHaveBeenCalledWith(expect.objectContaining({
                type: 'ADD_PART',
                partKey: '0,1',
                data: { x: 0, y: 1 }
            }));
            expect(mocks.bookManager.selectPart).toHaveBeenCalledWith(0, 1);
            expect(mocks.renderer.render).toHaveBeenCalledWith(created, null);
        });

        it('shows fa-arrows-up-down-left-right when Select is held in EDITOR or in OVERVIEW mode', () => {
            document.body.innerHTML = '<div id="mode-indicator"></div>';
            const fm = new FocusManager();
            const el = document.getElementById('mode-indicator');

            fm.mode = 'EDITOR';
            fm.updateModeIcon('BASE', false, false, true);
            expect(el.innerHTML).toContain('fa-arrows-up-down-left-right');

            fm.updateModeIcon('BASE', false, false, false);
            expect(el.innerHTML).toContain('fa-border-none');

            fm.mode = 'OVERVIEW';
            fm.updateModeIcon();
            expect(el.innerHTML).toContain('fa-arrows-up-down-left-right');
        });
    });

    describe('Combining Marks & Colon Word Behavior', () => {
        it('does not stop at colons when holding Y and navigating left or right', () => {
            const content = 'alpha tom:plong bar';
            mocks.bookManager.getCurrentPart.mockReturnValue({ content, cursor: 6 });

            editorMode.handleInput({ buttons: { dpad: { right: true }, north: true } }, {});
            expect(mocks.bookManager.setPartCursor).toHaveBeenCalledWith(15);

            editorMode.handleInput({ buttons: { dpad: { right: false }, north: true } }, {});
            mocks.bookManager.setPartCursor.mockClear();
            mocks.bookManager.getCurrentPart.mockReturnValue({ content, cursor: 15 });

            editorMode.handleInput({ buttons: { dpad: { left: true }, north: true } }, {});
            expect(mocks.bookManager.setPartCursor).toHaveBeenCalledWith(6);
        });

        it('deletes single diacritics on backspace but whole cluster on delete forward', () => {
            const part = { content: 'c\u0331\u0307x', cursor: 3 };
            mocks.bookManager.getCurrentPart.mockReturnValue(part);
            mocks.bookManager.setCurrentPartContent.mockImplementation((c) => { part.content = c; });
            mocks.bookManager.setPartCursor.mockImplementation((c) => { part.cursor = c; });

            // Backspace deletes trailing combining mark ('\u0307') normally via processFrame diff -1
            mocks.typingEngine.processFrame.mockReturnValue({ text: 'c\u0331\u0307', mode: 'BASE' });
            editorMode.lastEngineTextLength = 4;
            editorMode.handleInput({ buttons: { dpad: {}, lb: true } }, {});
            expect(part.content).toBe('c\u0331x');
            expect(part.cursor).toBe(2);

            // Reset cursor before remaining cluster 'c\u0331' and hit Delete Forward (X)
            part.content = 'c\u0331\u0307x';
            part.cursor = 0;
            mocks.typingEngine.processFrame.mockReturnValue({ text: 'c\u0331\u0307x', action: 'DELETE_FORWARD', mode: 'BASE' });
            editorMode.handleInput({ buttons: { dpad: {}, west: true } }, {});
            expect(part.content).toBe('x');
            expect(part.cursor).toBe(0);
            expect(mocks.historyManager.push).toHaveBeenCalledWith(expect.objectContaining({
                type: 'REMOVE_TEXT',
                data: { text: 'c\u0331\u0307', index: 0 },
            }));
        });

        it('aligns vertical navigation so cursor never lands between base glyph and combining mark', () => {
            const content = 'ab\na\u0301c';
            mocks.bookManager.getCurrentPart.mockReturnValue({ content, cursor: 1 }); // "a|b"
            editorMode.handleInput({ buttons: { dpad: { down: true } } }, {});
            expect(mocks.bookManager.setPartCursor).toHaveBeenCalledWith(5); // "a\u0301|c" instead of "a|\u0301c"
        });
    });
});
