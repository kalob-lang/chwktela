import { TextEntryMode } from './TextEntryMode.js';
import { stepClusterRight, alignClusterBoundary } from '../utils/textClusters.js';
import { AutocompleteDropdown } from '../ui/AutocompleteDropdown.js';

export class EditorMode extends TextEntryMode {
    constructor(deps) {
        super(deps);
        this.bookManager = deps.bookManager;
        this.historyManager = deps.historyManager;
        this.focusManager = deps.focusManager;
        this.gridOverview = deps.gridOverview;
        this.overviewMode = deps.overviewMode;
        this.visualizer = deps.visualizer;
        this.gamepadManager = deps.gamepadManager;
        this.renderer = deps.renderer; // EditorRenderer instance
        this.settingsManager = deps.settingsManager || null;
        this.spellChecker = deps.spellChecker || null;
        this.autocompleteDropdown = deps.autocompleteDropdown || new AutocompleteDropdown({
            renderer: this.renderer,
        });
        this.autocompleteDropdown.setRenderer?.(this.renderer);
        this.autocompleteDropdown.setOnSelect?.(() => {
            this.applyAutocompleteSelection(this.gamepadManager?.getActiveGamepad?.() || null, null);
        });
        this.showNotification = deps.showNotification; // Callback
        this.onVisualSelect = deps.onVisualSelect; // Callback
        this.onPaste = deps.onPaste; // Callback for testing/external handling
        this.onContentChange = deps.onContentChange; // Callback when content changes (e.g. spellcheck badge)


        // State
        // lastDpad is handled by super, but EditorMode uses local tracking for now if unrelated?
        // Actually, super.lastDpad exists. We can use it or shadow it. EditorMode writes to this.lastDpad.
        // It's fine to rely on super's property if we initialize it. super handles it.
        this.lastEngineTextLength = 0;
        this.selectionAnchor = null;
    }

    isAutocompleteEnabled() {
        if (!this.spellChecker) return false;
        if (this.settingsManager?.config && 'autocomplete' in this.settingsManager.config) {
            return Boolean(this.settingsManager.config.autocomplete);
        }
        return true;
    }

    hasActiveAutocomplete() {
        return Boolean(this.autocompleteDropdown?.hasActiveSuggestions?.());
    }

    clearAutocomplete() {
        this.autocompleteDropdown?.clear?.();
    }

    updateAutocomplete(content, cursor) {
        if (!this.isAutocompleteEnabled()) {
            this.clearAutocomplete();
            return;
        }
        const result = this.spellChecker.getAutocompleteSuggestions(content, cursor);
        if (!result || !result.options || result.options.length === 0) {
            this.clearAutocomplete();
            return;
        }
        this.autocompleteDropdown.show(result.options);
    }

    applyAutocompleteSelection(gamepad = null, frameInput = null) {
        if (!this.hasActiveAutocomplete()) return false;

        const selected = this.autocompleteDropdown.getSelectedOption();
        const part = this.bookManager?.getCurrentPart?.();
        if (!selected || !part) {
            this.clearAutocomplete();
            return false;
        }

        const content = part.content || '';
        const cursor = part.cursor ?? 0;
        const replaceFrom = Math.max(0, Math.min(selected.origFrom ?? cursor, cursor));
        const replacement = selected.insertText ?? selected.displayWord ?? selected.word ?? '';
        const removedText = content.slice(replaceFrom, cursor);
        const newContent = content.slice(0, replaceFrom) + replacement + content.slice(cursor);
        const newCursor = replaceFrom + replacement.length;

        if (this.historyManager) {
            if (replacement.startsWith(removedText)) {
                const added = replacement.slice(removedText.length);
                if (added.length > 0) {
                    this.historyManager.push({
                        type: 'ADD_TEXT',
                        partKey: this.bookManager.currentPartKey,
                        data: { text: added, index: replaceFrom + removedText.length },
                    });
                }
            } else {
                if (removedText.length > 0) {
                    this.historyManager.push({
                        type: 'REMOVE_TEXT',
                        partKey: this.bookManager.currentPartKey,
                        data: { text: removedText, index: replaceFrom },
                    });
                }
                if (replacement.length > 0) {
                    this.historyManager.push({
                        type: 'ADD_TEXT',
                        partKey: this.bookManager.currentPartKey,
                        data: { text: replacement, index: replaceFrom },
                    });
                }
            }
        }

        this.bookManager.setCurrentPartContent(newContent);
        this.bookManager.setPartCursor(newCursor);
        part.content = newContent;
        part.cursor = newCursor;

        this.updateGoalColumn(newContent, newCursor);
        this.clearAutocomplete();

        this.typingEngine.reset(newContent);
        if (this.typingEngine.state) {
            this.typingEngine.state.cursor = newCursor;
            if (gamepad?.buttons && gamepad?.axes) {
                this.typingEngine.resetInputState?.(gamepad);
            } else if (frameInput) {
                this.typingEngine.state.lastInput = frameInput;
            }
        }
        this.lastEngineTextLength = newContent.length;
        this.onContentChange?.();
        this.renderIfChanged(
            this.renderer,
            part.content,
            part.cursor,
            part,
            this.selectionAnchor,
            this.isModifierHeld,
            this.typingEngine.getFormattedSyllable()
        );
        return true;
    }

    resetState() {
        this.clearAutocomplete();
        const part = this.bookManager.getCurrentPart();
        console.log('[EditorMode] Resetting State. Part:', part ? `ID:${part.x},${part.y} Len:${part.content.length}` : 'null');
        if (part) {
            this.typingEngine.reset(part.content);
            this.typingEngine.state.cursor = part.cursor ?? part.content.length;
            this.lastEngineTextLength = part.content.length;
            this.lastDpad = { up: false, down: false, left: false, right: false };
            this.lastRenderedState = null;
            this.selectionAnchor = null;

            // CRITICAL: Reset Input State to prevent entry button from typing
            const gp = this.gamepadManager?.getActiveGamepad?.();
            if (gp) this.typingEngine.resetInputState(gp);
        }
    }

    switchAdjacentPart(dx, dy) {
        const part = this.bookManager.getCurrentPart();
        if (!part) return false;

        const targetX = part.x + dx;
        const targetY = part.y + dy;

        if (!this.bookManager.getPart(targetX, targetY)) {
            this.bookManager.createPart(targetX, targetY);
            if (this.historyManager) {
                this.historyManager.push({
                    type: 'ADD_PART',
                    partKey: `${targetX},${targetY}`,
                    data: { x: targetX, y: targetY }
                });
            }
        }

        this.bookManager.selectPart(targetX, targetY);
        this.bookManager.saveToStorage?.();

        if (this.overviewMode?.cursor) {
            this.overviewMode.cursor.x = targetX;
            this.overviewMode.cursor.y = targetY;
        }
        if (this.gridOverview?.setCursor) {
            this.gridOverview.setCursor(targetX, targetY);
        }

        this.resetState();

        const newPart = this.bookManager.getCurrentPart();
        if (newPart && this.renderer) {
            this.renderer.render(newPart, this.selectionAnchor);
        }

        if (newPart && this.showNotification) {
            this.showNotification(`Part: ${newPart.name} (${targetX}, ${targetY})`);
        }

        return true;
    }

    handleInput(frameInput, gamepad) {
        const part = this.bookManager.getCurrentPart();
        if (!part) return;

        let cursor = part.cursor || 0;
        const content = part.content || "";

        // Initialize lastButtons if not present (First frame or Connect)
        if (!this.gamepadManager.lastButtons) {
            this.gamepadManager.lastButtons = { ...frameInput.buttons };
            // Do not process actions on the very first frame to prevent "Press on Connect" issues
            this.lastDpad = { ...frameInput.buttons.dpad }; // Also sync local dpad
            return;
        }

        // TAB / Autocomplete Accept: RB (Right Shoulder) - Only if NOT holding Modifier
        if (frameInput.buttons.rb && !this.gamepadManager.lastButtons?.rb && !frameInput.buttons.north) {
            if (this.hasActiveAutocomplete()) {
                this.applyAutocompleteSelection(gamepad, frameInput);
                this.lastDpad = { ...(frameInput.buttons.dpad || {}) };
                this.gamepadManager.lastButtons = { ...frameInput.buttons };
                return;
            }

            const newContent = content.slice(0, cursor) + '\t' + content.slice(cursor);
            this.bookManager.setCurrentPartContent(newContent);
            this.bookManager.setPartCursor(cursor + 1);

            // Sync render and engine
            part.content = newContent;
            part.cursor = cursor + 1;
            this.updateGoalColumn(newContent, part.cursor);
            this.renderIfChanged(this.renderer, part.content, part.cursor, part, this.selectionAnchor);
            this.typingEngine.reset(newContent);
            this.lastEngineTextLength = newContent.length;
        }

        // Backspace Word: LB (Left Shoulder) + Modifier (North)
        if (frameInput.buttons.lb && frameInput.buttons.north && !this.gamepadManager.lastButtons?.lb) {
            this.clearAutocomplete();
            let target = cursor - 1;
            while (target > 0 && /\s/.test(content[target - 1])) target--; // Skip trailing spaces
            while (target > 0 && !/\s/.test(content[target - 1])) target--; // Skip word

            const removedText = content.slice(target, cursor);
            if (removedText.length > 0) {
                this.historyManager.push({
                    type: 'REMOVE_TEXT',
                    partKey: this.bookManager.currentPartKey,
                    data: { text: removedText, index: target }
                });

                const newContent = content.slice(0, target) + content.slice(cursor);
                this.bookManager.setCurrentPartContent(newContent);
                this.bookManager.setPartCursor(target);

                // Sync render and engine
                part.content = newContent;
                part.cursor = target;
                this.updateGoalColumn(newContent, part.cursor);
                this.renderIfChanged(this.renderer, part.content, part.cursor, part, this.selectionAnchor);
                this.typingEngine.reset(newContent);
                this.lastEngineTextLength = newContent.length;
                this.onContentChange?.();

                // Prevent TypingEngine from processing this frame's LB
                // We can't easily mutate frameInput.buttons if it's referenced elsewhere, 
                // but we can ensure we update our local lastButtons.
                // Critical: We need to skip typingEngine.processFrame() or mask LB?
                // Actually, if we reset typingEngine above, it might be fine, 
                // BUT typingEngine might still see LB pressed in processFrame and trigger ANOTHER backspace.
                // Just return? No, we might need other processing?
                // Safest: masking locally.
            }
            // Mark LB as consumed in gamepadManager to prevent repeated triggers?
            // Actually, simplest is to pass a "masked" gamepad to typingEngine if we handled an action?
        }

        const dpad = frameInput.buttons.dpad;
        let handledNav = false;

        // Safe access helper
        const localLastDpad = { ...this.lastDpad };
        const justPressed = (btn) => dpad[btn] && !localLastDpad[btn];

        // Modifier State (Y / North)
        this.isModifierHeld = frameInput.buttons.north;

        // Sync Render Loop (if needed for continuous UI feedback)
        // We usually only render on change, but modifier might change without content change.
        // We should force render if modifier state changes.
        if (this.gamepadManager.lastButtons?.north !== frameInput.buttons.north) {
            const part = this.bookManager.getCurrentPart();
            if (part) this.renderIfChanged(this.renderer, part.content, part.cursor, part, this.selectionAnchor, this.isModifierHeld, this.typingEngine.getFormattedSyllable());

            // Toggle Status Icon
            // Update Status Icon
            const isJoystickActive = frameInput.sticks?.left?.active || false;
            this.focusManager.updateModeIcon(this.typingEngine.state.mode, this.isModifierHeld, isJoystickActive);
        }

        // Rotate Punctuation Layer: Both Triggers Held + Click Y (North)
        if (frameInput.mode?.bothTriggers && frameInput.buttons.north && !this.gamepadManager.lastButtons?.north) {
            this.typingEngine.rotatePunctuationLayer();
            this.visualizer.update(
                frameInput,
                'PUNCTUATION',
                this.typingEngine.mappings,
                this.typingEngine.state.punctuationLayer
            );
            this.gamepadManager.lastButtons = { ...frameInput.buttons };
            return;
        }

        // Undo: Y (North) + Left Trigger
        if (this.isModifierHeld && frameInput.buttons.lt && !this.gamepadManager.lastButtons?.lt) {
            this.clearAutocomplete();
            this.historyManager.undo().then(op => {
                if (op) {
                    this.clearAutocomplete();
                    this.showNotification(`Undo: ${op.type} (To: ${op.navigateTo?.mode || 'EDITOR'})`);

                    if (op.navigateTo) {
                        if (this.bookManager.currentPartKey !== `${op.navigateTo.x},${op.navigateTo.y}`) {
                            this.bookManager.selectPart(op.navigateTo.x, op.navigateTo.y);
                        }

                        if (op.navigateTo.mode) {
                            this.focusManager.setMode(op.navigateTo.mode);
                            if (op.navigateTo.mode === 'OVERVIEW') {
                                this.gridOverview.setCursor(op.navigateTo.x, op.navigateTo.y);
                                this.gridOverview.syncInputState(frameInput);
                                this.gridOverview.ignoreNextRename = true;
                                this.gridOverview.updateView(true);
                            }
                        }
                    }

                    // Sync Engine regardless
                    const p = this.bookManager.getCurrentPart();
                    if (p) {
                        this.typingEngine.reset(p.content);
                        this.lastEngineTextLength = p.content.length;
                        this.updateGoalColumn(p.content, p.cursor);
                        this.renderer.render(p, this.selectionAnchor);
                    }
                    this.onContentChange?.();
                    this.onContentChange?.();
                } else {
                    this.showNotification("Nothing to Undo");
                }
            });
            this.gamepadManager.lastButtons.lt = true; // Consume
            return;
        }

        // Redo: Y (North) + Right Trigger
        if (this.isModifierHeld && frameInput.buttons.rt && !this.gamepadManager.lastButtons.rt) {
            this.clearAutocomplete();
            this.historyManager.redo().then(op => {
                if (op) {
                    this.clearAutocomplete();
                    this.showNotification(`Redo: ${op.type}`);

                    if (op.navigateTo) {
                        if (this.bookManager.currentPartKey !== `${op.navigateTo.x},${op.navigateTo.y}`) {
                            this.bookManager.selectPart(op.navigateTo.x, op.navigateTo.y);
                        }
                        if (op.navigateTo.mode) {
                            this.focusManager.setMode(op.navigateTo.mode);
                            if (op.navigateTo.mode === 'OVERVIEW') {
                                this.gridOverview.setCursor(op.navigateTo.x, op.navigateTo.y);
                                this.gridOverview.syncInputState(frameInput);
                                this.gridOverview.ignoreNextRename = true;
                                this.gridOverview.updateView(true);
                            }
                        }
                    }

                    const p = this.bookManager.getCurrentPart();
                    if (p) {
                        this.typingEngine.reset(p.content);
                        this.lastEngineTextLength = p.content.length;
                        this.updateGoalColumn(p.content, p.cursor);
                        this.renderer.render(p, this.selectionAnchor);
                    }
                    this.onContentChange?.();
                } else {
                    this.showNotification("Nothing to Redo");
                }
            });
            this.gamepadManager.lastButtons.rt = true; // Consume
            return;
        }

        // Navigation
        const navLeft = justPressed('left');
        const navRight = justPressed('right');
        const navUp = justPressed('up');
        const navDown = justPressed('down');
        const autocompleteActive = this.hasActiveAutocomplete();
        let handledAutocompleteNav = false;

        if (!this.isModifierHeld && autocompleteActive && (navUp || navDown) && !(navLeft || navRight)) {
            if (navDown) {
                this.autocompleteDropdown.moveSelection(1);
            } else if (navUp) {
                this.autocompleteDropdown.moveSelection(-1);
            }
            handledAutocompleteNav = true;
        }

        // Base Navigation
        // Custom Sticky Column Logic for Up/Down
        if (!handledAutocompleteNav) {
            if (navUp || navDown) {
                cursor = this.navigateVertical(dpad, cursor, content);
            } else {
                // Left/Right handled by super
                // Mask Up/Down so super doesn't double-process if we accidentally let it
                const horizontalDpad = { ...dpad, up: false, down: false };
                cursor = this.navigate(horizontalDpad, cursor, content, false);
            }
        }

        handledNav = cursor !== part.cursor;

        if (handledNav) {
            // If moved (Left/Right), update Goal Column
            // Vertical moves (handled above) do NOT update Goal Column
            if (navLeft || navRight) {
                this.updateGoalColumn(content, cursor);
            }
        }

        if (this.isModifierHeld) {
            // Override with Word Nav (Left/Right)
            if (navLeft) {
                cursor = this.navigateWordLeft(part.cursor, content);
                handledNav = true;
                this.updateGoalColumn(content, cursor);
            } else if (navRight) {
                cursor = this.navigateWordRight(part.cursor, content);
                handledNav = true;
                this.updateGoalColumn(content, cursor);
            }

            // Home/End + Top/Bottom (Up/Down)
            if (justPressed('up')) {
                const info = this.getLineInfo(content, part.cursor);
                if (part.cursor === info.start) {
                    // Already at line start → jump to top of part
                    cursor = 0;
                } else {
                    // Move to beginning of current line
                    cursor = info.start;
                }
                handledNav = true;
                this.updateGoalColumn(content, cursor);
            } else if (justPressed('down')) {
                const info = this.getLineInfo(content, part.cursor);
                if (part.cursor === info.end) {
                    // Already at line end → jump to bottom of part
                    cursor = content.length;
                } else {
                    // Move to end of current line
                    cursor = info.end;
                }
                handledNav = true;
                this.updateGoalColumn(content, cursor);
            }
        }

        if (navLeft || navRight || (this.isModifierHeld && (navUp || navDown))) {
            this.clearAutocomplete();
        }




        // Update persistent cursor
        if (handledNav) {
            // ATOMIC CITATION SKIPPING:
            const re = /\{\{cite:.*?\}\}/g;
            let match;
            while ((match = re.exec(content)) !== null) {
                const start = match.index;
                const end = match.index + match[0].length;

                // If strictly inside (not at edges)
                if (cursor > start && cursor < end) {
                    // Determine direction
                    if (justPressed('left') || justPressed('up')) {
                        cursor = start;
                    } else {
                        cursor = end;
                    }
                    break;
                }
            }

            this.bookManager.setPartCursor(cursor);

            // LATENCY FIX: Sync local copy for immediate render
            part.cursor = cursor;

            this.renderer.render(part, this.selectionAnchor);
        }

        // Update tracking for next frame
        this.lastDpad = { ...dpad };

        // VISUAL SELECT TRIGGER: Hold Y + Press RB
        if (this.isModifierHeld && frameInput.buttons.rb && !this.gamepadManager.lastButtons?.rb) {
            this.clearAutocomplete();
            this.showNotification("Visual Select Mode Entered");

            // We need to initialize the mode. 
            // Ideally we should have the mode instance injected, but we only have 'deps'.
            // For now, we rely on main.js logic OR we expose a callback.
            // But wait, we refactored main.js to just delegate.
            // Who calls visualSelectMode.enter(cursor)?
            // It MUST be called.

            // Fix: We need to inject visualSelectMode into EditorMode or expose a callback.
            if (this.onVisualSelect) {
                this.onVisualSelect(cursor);
            } else {
                console.error("onVisualSelect callback missing in EditorMode");
                this.focusManager.setMode('VISUAL_SELECT'); // Fallback (will miss anchor init)
            }

            this.gamepadManager.lastButtons = { ...frameInput.buttons };
            return;
        }

        // CITATION FOLLOW: Hold Y + Press B
        if (this.isModifierHeld && frameInput.buttons.east && !this.gamepadManager.lastButtons.east) {
            const re = /\{\{cite:(-?\d+),(-?\d+)\}\}/g;
            let match;
            let found = null;

            while ((match = re.exec(content)) !== null) {
                if (cursor >= match.index && cursor <= match.index + match[0].length) {
                    found = match;
                    break;
                }
            }

            if (found) {
                this.clearAutocomplete();
                const tx = parseInt(found[1]);
                const ty = parseInt(found[2]);
                const tagStart = found.index;
                const tagEnd = found.index + found[0].length;

                this.focusManager.citationUpdateTarget = { start: tagStart, end: tagEnd };
                this.focusManager.setMode('OVERVIEW');
                if (this.overviewMode) this.overviewMode.syncInputState(frameInput);
                this.gridOverview.setLinkTarget({ x: tx, y: ty });

                const currentPart = this.bookManager.getCurrentPart();
                if (currentPart) {
                    this.gridOverview.setCursor(currentPart.x, currentPart.y);
                    this.gridOverview.updateView(true);
                }

                requestAnimationFrame(() => {
                    requestAnimationFrame(() => {
                        this.gridOverview.setCursor(tx, ty);
                    });
                });

                this.showNotification(`Following Link to (${tx},${ty})`);
                this.gamepadManager.lastButtons = { ...frameInput.buttons };
                return;
            } else {
                this.showNotification("No link found at cursor");
                this.gamepadManager.lastButtons = { ...frameInput.buttons };
                return;
            }
        }

        // PASTE TRIGGER: Hold Y + L3/R3 Click
        if (this.isModifierHeld && (frameInput.buttons.l3 || frameInput.buttons.r3)) {
            const lastBtns = this.gamepadManager.lastButtons || {};
            if ((frameInput.buttons.l3 && !lastBtns.l3) ||
                (frameInput.buttons.r3 && !lastBtns.r3)) {

                if (this.typingEngine.state.mode === 'BASE') {
                    // Dispatch Global Paste? 
                    // Ideally duplicate handlePaste, but for now we assume handlePaste is not strictly local.
                    // Refactor Note: handlePaste logic should also be moved or exposed?
                    // For now, let's assume `window.handlePaste()` or we omit it until that logic is moved?
                    // It's in `main.js`. We should probably pass it as a dependency or move it.
                    // Since user asked for isolation, let's skip copying `handlePaste` logic INLINE for now
                    // and assume we fix that later. Or better: Emit an event?
                    // Let's assume passed in deps as `onPaste`?
                    // For MVP of this class, let's just Log and TODO. 
                    // Wait, "being extremely careful to implement everything exactly as before".
                    // We need to inject `onPaste`.
                    if (this.paste) this.paste();
                }
            }
            this.gamepadManager.lastButtons = { ...frameInput.buttons };
        }

        // 3. Command Layer Guard
        if (this.isModifierHeld) {
            if (frameInput.mode?.bothTriggers) {
                this.visualizer.update(
                    frameInput,
                    'PUNCTUATION',
                    this.typingEngine.mappings,
                    this.typingEngine.state.punctuationLayer
                );
            }
            this.gamepadManager.lastButtons = { ...frameInput.buttons };
            return;
        }

        // Typing Logic
        this.typingEngine.state.cursor = part.cursor ?? cursor;
        const state = this.typingEngine.processFrame(gamepad);
        if (state) {
            // 1. Handle Explicit Actions
            if (state.action) {
                let newContent = content;
                let newCursor = cursor;

                if (state.action === 'DELETE_FORWARD') {
                    // Atomic Citation Deletion (Forward)
                    const slice = content.slice(cursor);
                    let handledAtomic = false;
                    if (slice.startsWith('{{cite:')) {
                        const closeIdx = slice.indexOf('}}');
                        if (closeIdx !== -1) {
                            const tag = slice.slice(0, closeIdx + 2);
                            if (/^\{\{cite:.*?\}\}$/.test(tag)) {
                                newContent = content.slice(0, cursor) + content.slice(cursor + tag.length);
                                handledAtomic = true;
                                this.historyManager.push({
                                    type: 'REMOVE_CITATION',
                                    partKey: this.bookManager.currentPartKey,
                                    data: { text: tag, index: cursor }
                                });
                                this.typingEngine.reset(newContent);
                                this.lastEngineTextLength = newContent.length;
                            }
                        }
                    }

                    if (!handledAtomic && cursor < content.length) {
                        const deleteEnd = stepClusterRight(content, cursor);
                        const removedText = content.slice(cursor, deleteEnd);
                        this.historyManager.push({
                            type: 'REMOVE_TEXT',
                            partKey: this.bookManager.currentPartKey,
                            data: { text: removedText, index: cursor }
                        });
                        newContent = content.slice(0, cursor) + content.slice(deleteEnd);
                    }
                } else if (state.action === 'DELETE_WORD_LEFT') {
                    let target = cursor - 1;
                    while (target > 0 && /\s/.test(content[target - 1])) target--;
                    while (target > 0 && !/\s/.test(content[target - 1])) target--;

                    const removedText = content.slice(target, cursor);
                    if (removedText.length > 0) {
                        this.historyManager.push({
                            type: 'REMOVE_TEXT',
                            partKey: this.bookManager.currentPartKey,
                            data: { text: removedText, index: target }
                        });
                    }
                    newContent = content.slice(0, target) + content.slice(cursor);
                    newCursor = target;
                }

                if (newContent !== content) {
                    this.bookManager.setCurrentPartContent(newContent);
                    this.bookManager.setPartCursor(newCursor);

                    part.content = newContent;
                    part.cursor = newCursor;

                    this.updateGoalColumn(newContent, newCursor);

                    this.typingEngine.reset(newContent);
                    this.lastEngineTextLength = newContent.length;
                    this.onContentChange?.();
                }

                this.clearAutocomplete();
                this.renderer.render(part, this.selectionAnchor);
                this.visualizer.update(frameInput, state.mode, this.typingEngine.mappings, this.typingEngine.state.punctuationLayer);
                this.gamepadManager.lastButtons = { ...frameInput.buttons };
                // break equivalent (return from fn)
                return;
            }


            // Navigation (lines 208-...)

            // 2. Delta Text
            const result = this.processTextChange(
                content,
                cursor,
                state.text,
                this.lastEngineTextLength,
                {
                    historyManager: this.historyManager,
                    partKey: this.bookManager.currentPartKey
                }
            );

            if (result.diff !== 0) {
                if (result.newContent !== content) {
                    this.bookManager.setCurrentPartContent(result.newContent);
                    this.bookManager.setPartCursor(result.newCursor);

                    part.content = result.newContent;
                    part.cursor = result.newCursor;

                    this.updateGoalColumn(result.newContent, result.newCursor);

                    // If atomic or explicit text change, sync engine
                    this.typingEngine.reset(result.newContent);
                    if (this.typingEngine.state) {
                        this.typingEngine.state.cursor = result.newCursor;
                    }
                    this.lastEngineTextLength = result.newContent.length;
                    this.onContentChange?.();
                } else {
                    // Check if length matches what we thought, mostly for safety
                    this.lastEngineTextLength = result.newLength;
                }
            } else {
                this.lastEngineTextLength = result.newLength;
            }

            this.renderIfChanged(this.renderer, part.content, part.cursor, part, this.selectionAnchor, this.isModifierHeld, this.typingEngine.getFormattedSyllable());

            if (result.diff !== 0) {
                if (result.newContent !== content) {
                    this.updateAutocomplete(part.content, part.cursor);
                } else {
                    this.clearAutocomplete();
                }
            } else if (this.hasActiveAutocomplete()) {
                this.autocompleteDropdown?.reposition?.();
            }

            // "handledAtomic" check in original was just to avoid overwriting lastLength, but we handled that.
            // visualizer update follows.



            this.visualizer.update(frameInput, state.mode, this.typingEngine.mappings, this.typingEngine.state.punctuationLayer);

            // Sync Icon
            const isJoystickActive = frameInput.sticks?.left?.active || false;
            this.focusManager.updateModeIcon(state.mode, this.isModifierHeld, isJoystickActive);
        }
        this.gamepadManager.lastButtons = { ...frameInput.buttons };
    }

    async paste() {
        if (this.onPaste) {
            this.onPaste();
            return;
        }
        try {
            const text = await navigator.clipboard.readText();
            if (!text) return;

            // Re-fetch state after async await to prevent race condition
            const part = this.bookManager.getCurrentPart();
            if (!part) return;

            const content = part.content || "";
            const cursor = part.cursor || 0;

            const newContent = content.slice(0, cursor) + text + content.slice(cursor);

            this.historyManager.push({
                type: 'ADD_TEXT',
                partKey: this.bookManager.currentPartKey,
                data: { text: text, index: cursor }
            });

            this.bookManager.setCurrentPartContent(newContent);
            this.bookManager.setPartCursor(cursor + text.length);

            // Sync
            part.content = newContent;
            part.cursor = cursor + text.length;

            this.updateGoalColumn(newContent, part.cursor);

            this.clearAutocomplete();
            this.renderIfChanged(this.renderer, part.content, part.cursor, part, this.selectionAnchor, this.isModifierHeld, this.typingEngine.getFormattedSyllable());
            this.typingEngine.reset(newContent);
            this.lastEngineTextLength = newContent.length;
            this.onContentChange?.();

            this.showNotification("Pasted from Clipboard");
        } catch (err) {
            console.error("Paste failed", err);
            this.showNotification("Paste Failed");
        }
    }

    // --- Sticky Column Helpers ---

    updateGoalColumn(content, cursor) {
        const { col } = this.getLineInfo(content, cursor);
        this.bookManager.setDesiredColumn(col);
    }

    getLineInfo(content, cursor) {
        const lastNewline = content.lastIndexOf('\n', cursor - 1);
        const currentLineStart = lastNewline === -1 ? 0 : lastNewline + 1;
        const nextNewline = content.indexOf('\n', cursor);
        const currentLineEnd = nextNewline === -1 ? content.length : nextNewline;

        return {
            start: currentLineStart,
            end: currentLineEnd,
            col: cursor - currentLineStart,
            length: currentLineEnd - currentLineStart
        };
    }

    navigateVertical(dpad, cursor, content) {
        let desiredCol = this.bookManager.getDesiredColumn();

        // If no desired column set (first move), set it to current
        if (desiredCol === undefined || desiredCol === null) {
            const { col } = this.getLineInfo(content, cursor);
            desiredCol = col;
            this.bookManager.setDesiredColumn(desiredCol);
        }

        const info = this.getLineInfo(content, cursor);
        let targetLineStart = -1;
        let targetLineEnd = -1;

        if (dpad.up && !this.lastDpad.up) {
            // Move Up
            if (info.start === 0) return cursor; // Top
            const prevNewline = content.lastIndexOf('\n', info.start - 2);
            targetLineStart = prevNewline === -1 ? 0 : prevNewline + 1;
            targetLineEnd = info.start - 1; // The newline character
        } else if (dpad.down && !this.lastDpad.down) {
            // Move Down
            if (info.end === content.length) return cursor; // Bottom
            targetLineStart = info.end + 1;
            const nextNextNewline = content.indexOf('\n', targetLineStart);
            targetLineEnd = nextNextNewline === -1 ? content.length : nextNextNewline;
        } else {
            return cursor;
        }

        if (targetLineStart !== -1) {
            const lineLen = targetLineEnd - targetLineStart;
            // Clamp desired column to line length
            const actualCol = Math.min(desiredCol, lineLen);
            return alignClusterBoundary(content, targetLineStart + actualCol);
        }
        return cursor;
    }
}
