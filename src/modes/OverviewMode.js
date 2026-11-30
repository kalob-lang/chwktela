
export class OverviewMode {
    constructor(deps) {
        this.gridOverview = deps.gridOverview; // UI / Renderer
        this.bookManager = deps.bookManager;
        this.historyManager = deps.historyManager;
        this.focusManager = deps.focusManager; // To Request focus on A
        this.storySolver = deps.storySolver || null;

        // Internal State
        this.cursor = { x: 0, y: 0 };
        this.zoomLevel = 1.0;
        this.minZoom = 0.2;
        this.maxZoom = 2.0;

        // Input Tracking
        this.lastButtons = {};
        this.lastMove = 0;
        this.holdStartTime = null;
        this.deleteTriggered = false;

        // Navigation Constants
        this.moveDelay = 150;
    }

    activate() {
        this.gridOverview.activate();
        this.syncView();
    }

    deactivate() {
        this.gridOverview.deactivate();
    }

    setCursor(x, y) {
        this.cursor.x = x;
        this.cursor.y = y;
        this.syncView();
    }

    syncView() {
        // Push state to UI
        this.gridOverview.setCursor(this.cursor.x, this.cursor.y);
        this.gridOverview.setZoom(this.zoomLevel);
        this.gridOverview.updateView(); // Renders
    }

    handleInput(input) {
        if (!input) return;

        const dpad = input.buttons.dpad;
        const now = Date.now();
        const buttons = input.buttons;

        // Initialize lastButtons if not present (First frame)
        if (!this.lastButtons.dpad) {
            this.lastButtons = { ...buttons, dpad: { ...dpad } };

            // If North is held on entry (e.g. from Citation Follow), ignore its release
            if (buttons.north) {
                this.ignoreNextRename = true;
            }
            return;
        }

        // 1. Zoom Controls (LB/RB)
        if (buttons.lb && !this.lastButtons.lb) this.adjustZoom(0.2);
        if (buttons.rb && !this.lastButtons.rb) this.adjustZoom(-0.2);

        const isMod = buttons.north; // Y Button (North)
        const isGamePlaying = Boolean(this.storySolver?.isPlaying?.());
        const isGameBrowser = Boolean(this.storySolver?.isBrowsingOrAuthoring?.());

        // Undo: Y (North) + Left Trigger (disabled during Story Solver level play)
        if (!isGamePlaying && isMod && buttons.lt && !this.lastButtons.lt) {
            this.historyManager.undo().then(op => {
                if (op) {
                    // Handle Navigation
                    if (op.navigateTo && op.navigateTo.mode === 'OVERVIEW') {
                        this.cursor.x = op.navigateTo.x;
                        this.cursor.y = op.navigateTo.y;
                    }
                    this.syncView();
                    window.dispatchEvent(new CustomEvent('request-notification', { detail: `Undo: ${op.type}` }));
                }
            });
            this.modUsedForNav = true; // Prevent Rename on release
            this.ignoreNextRename = true; // Robust block
            this.lastButtons.lt = true; // Consume
            return;
        }

        // Redo: Y (North) + Right Trigger (disabled during Story Solver level play)
        if (!isGamePlaying && isMod && buttons.rt && !this.lastButtons.rt) {
            this.historyManager.redo().then(op => {
                if (op) {
                    if (op.navigateTo && op.navigateTo.mode === 'OVERVIEW') {
                        this.cursor.x = op.navigateTo.x;
                        this.cursor.y = op.navigateTo.y;
                    }
                    this.syncView();
                    window.dispatchEvent(new CustomEvent('request-notification', { detail: `Redo: ${op.type}` }));
                }
            });
            this.modUsedForNav = true; // Prevent Rename on release
            this.ignoreNextRename = true; // Robust block
            this.lastButtons.rt = true; // Consume
            return;
        }

        // 2. Navigation
        // isMod already declared above
        if (now - this.lastMove > this.moveDelay) {
            let moved = false;
            let dx = 0;
            let dy = 0;

            if (dpad.left) dx = -1;
            if (dpad.right) dx = 1;
            if (dpad.up) dy = 1;
            if (dpad.down) dy = -1;

            if (dx !== 0 || dy !== 0) {
                if (isMod) {
                    // Edge Jump
                    this.jumpToEdge(dx, dy);
                    moved = true;
                } else {
                    // Step
                    this.cursor.x += dx;
                    this.cursor.y += dy;
                    moved = true;
                }
            }

            if (moved) {
                this.lastMove = now;
                this.syncView();
            }
        }

        // 3. Enter Part / Play Level (A / South)
        if (buttons.south && !this.lastButtons.south) {
            if (isGameBrowser) {
                this.storySolver.handleOverviewSouthInBrowser(this.cursor.x, this.cursor.y);
            } else if (isGamePlaying) {
                const part = this.bookManager.getPart(this.cursor.x, this.cursor.y);
                if (part) {
                    this.bookManager.selectPart(this.cursor.x, this.cursor.y);
                    window.dispatchEvent(new CustomEvent('request-editor-focus'));
                } else {
                    window.dispatchEvent(new CustomEvent('request-notification', { detail: 'No story part at this cell' }));
                }
            } else {
                const part = this.bookManager.getPart(this.cursor.x, this.cursor.y);
                if (!part) {
                    this.bookManager.createPart(this.cursor.x, this.cursor.y);
                    this.historyManager.push({
                        type: 'ADD_PART',
                        partKey: `${this.cursor.x},${this.cursor.y}`,
                        data: { x: this.cursor.x, y: this.cursor.y }
                    });
                    this.syncView(); // Update UI to show new part
                }

                // Select and Focus
                this.bookManager.selectPart(this.cursor.x, this.cursor.y);
                window.dispatchEvent(new CustomEvent('request-editor-focus'));
            }
        }

        // 4. Delete Part / Edit Level (X / West) - Hold
        if (buttons.west && !isGamePlaying) {
            if (!this.holdStartTime) this.holdStartTime = now;
            if (now - this.holdStartTime > 1000 && !this.deleteTriggered) {
                if (isGameBrowser) {
                    if (this.storySolver.handleOverviewWestHoldInBrowser(this.cursor.x, this.cursor.y)) {
                        this.deleteTriggered = true;
                    }
                } else {
                    const part = this.bookManager.getPart(this.cursor.x, this.cursor.y);
                    if (part) {
                        this.bookManager.deletePart(this.cursor.x, this.cursor.y);
                        this.historyManager.push({
                            type: 'DELETE_PART',
                            partKey: `${this.cursor.x},${this.cursor.y}`,
                            data: {
                                x: this.cursor.x,
                                y: this.cursor.y,
                                content: part.content,
                                name: part.name
                            }
                        });
                        this.deleteTriggered = true;
                        this.syncView();
                    }
                }
            }
        } else {
            this.holdStartTime = null;
            this.deleteTriggered = false;
        }

        // 5. Rename (Y / North) - Release (disabled during Story Solver level play)
        if (buttons.north && !this.lastButtons.north) {
            this.modUsedForNav = false;
        }
        if (buttons.north && (dpad.up || dpad.down || dpad.left || dpad.right)) {
            this.modUsedForNav = true;
        }
        if (!buttons.north && this.lastButtons.north && !this.modUsedForNav) {
            if (this.ignoreNextRename) {
                this.ignoreNextRename = false;
            } else if (!isGamePlaying) {
                const part = this.bookManager.getPart(this.cursor.x, this.cursor.y);
                if (part) {
                    window.dispatchEvent(new CustomEvent('request-rename', {
                        detail: { x: this.cursor.x, y: this.cursor.y, name: part.name }
                    }));
                }
            }
        }

        // 6. Citation Insert / Level Submit (B / East)
        if (buttons.east && !this.lastButtons.east && !buttons.north) {
            if (isGameBrowser) {
                this.storySolver.openSubmitModal(this.cursor.x, this.cursor.y, input);
            } else {
                window.dispatchEvent(new CustomEvent('request-citation-insert', {
                    detail: { x: this.cursor.x, y: this.cursor.y }
                }));
            }
        }

        this.lastButtons = { ...buttons, dpad: { ...dpad } };
    }

    adjustZoom(delta) {
        this.zoomLevel = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoomLevel + delta));
        this.syncView();
    }

    jumpToEdge(dx, dy) {
        const pageSize = this.gridOverview.getPageSize(this.zoomLevel);

        if (dx === -1) this.cursor.x -= pageSize.cols;
        if (dx === 1) this.cursor.x += pageSize.cols;
        if (dy === 1) this.cursor.y += pageSize.rows;
        if (dy === -1) this.cursor.y -= pageSize.rows;
    }

    syncInputState(input) {
        if (input && input.buttons) {
            this.lastButtons = { ...input.buttons, dpad: { ...input.buttons.dpad } };

            // If North is held during sync, imply it was used/held externally, so ignore release.
            if (input.buttons.north) {
                this.ignoreNextRename = true;
            }
        }
    }

}
