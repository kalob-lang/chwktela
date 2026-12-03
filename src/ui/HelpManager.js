export class HelpManager {
    constructor(focusManager) {
        this.focusManager = focusManager;
        this.isOpen = false;
        this.currentSlideIndex = 0;

        // Define Slides
        this.slides = [
            {
                title: "Welcome to uywng Chwktela",
                text: `
                    <p>uywng Chwktela is a grid-based writing environment designed for writing Kalob without a keyboard.</p>
                    <p>Use the <strong>Overview Mode</strong> to navigate the infinite grid of 'parts'.</p>
                    <p>Use the <strong>Editor Mode</strong> to write content within a part.</p>
                    <p>Press <i class="fa-solid fa-square-caret-right icon-grey"></i> <strong>Start</strong> to focus on the gutter menu.</p>
                `
            },
            {
                title: "Book Overview",
                text: `
                    <h3>Moving Around</h3>
                    <p>Press <i class="fa-solid fa-square-caret-left icon-grey"></i> <strong>Select</strong> to open the Book Overview.</p>
                    <p>Use the <i class="fa-solid fa-arrows-up-down-left-right icon-purple"></i> to move the cursor one cell at a time.</p>
                    <p>Hold <i class="fa-solid fa-y icon-yellow"></i> + <i class="fa-solid fa-arrows-up-down-left-right icon-purple"></i> to jump to the edge of the visible screen.</p>
                    <p>Press <i class="fa-solid fa-a icon-green"></i> to open a part in Editor Mode.</p>
                    <p>Press <i class="fa-solid fa-square-caret-left icon-grey"></i> <strong>Select</strong> again to return to the part editor where you were.</p>
                    
                    <h3>Zooming</h3>
                    <p>Use <strong>LB</strong> to zoom in and see less of the grid.</p>
                    <p>Use <strong>RB</strong> to zoom out and see more of the grid.</p>
                `
            },
            {
                title: "Part Editing",
                text: `
                    <h3>Base Mode</h3>
                    <p>The left joystick selects from H, Y, R, N, M, L.</p>
                    <p>The right joystick selects from Q, K, P, T, S, C.</p>
                    <p>Release the joystick to type the selected character.</p>

                    <h3>Left Trigger Mode</h3>
                    <p>Hold the <strong>LT</strong> trigger to access vowels and additional characters.</p>
                    <br/>
                    <p>The left joystick selects: :, i, comma, x, o, a.</p>
                    <p>The right joystick selects: -, v, _, e, u, w.</p>

                    <h3>Right Trigger Mode</h3>
                    <p>Hold the <strong>RT</strong> trigger. Only the right stick changes.</p>
                    <br/>
                    <p>The right joystick selects: ., g, b, d, z, j.</p>
                    <p>The left joystick stays on base consonants (H, Y, R, N, M, L).</p>

                    <h3>Both Triggers Mode (Punctuation &amp; Symbols)</h3>
                    <p>Hold both <strong>LT + RT</strong> triggers to access punctuation, numbers, and symbols.</p>
                    <p>While holding both triggers, click <i class="fa-solid fa-y icon-yellow"></i> <strong>Y</strong> to rotate through the layers (wrapping around to the first layer).</p>
                    <p>The indicator bar shows circles for all layers with a dot on the active layer, and the joystick wheels update to match.</p>
                    
                    <h3>Shortcuts</h3>
                    <p><i class="fa-solid fa-a icon-green"></i>: Space</p>
                    <p><i class="fa-solid fa-b icon-red"></i>: Enter</p>
                    <p><i class="fa-solid fa-x icon-blue"></i>: Delete Forward</p>
                    <p><i class="fa-solid fa-y icon-yellow"></i>: Shift/Ctrl Mode</p>
                    <p><strong>L3/R3</strong>: Shift / Caps Lock (Toggle)</p>
                    <p><strong>L2</strong>: Backspace</p>
                    <p><strong>R2</strong>: Tab</p>
                    <p><i class="fa-solid fa-square-caret-left icon-grey"></i> <strong>Select (Tap)</strong>: Overview Mode</p>
                    <p><i class="fa-solid fa-square-caret-left icon-grey"></i> <strong>Select (Hold) + D-Pad</strong>: Switch Adjacent Part</p>

                    <h3>Modifier Shortcuts</h3>
                    <p><i class="fa-solid fa-y icon-yellow"></i> + <i class="fa-solid fa-arrows-left-right icon-purple"></i> Left: Word Left</p>
                    <p><i class="fa-solid fa-y icon-yellow"></i> + <i class="fa-solid fa-arrows-left-right icon-purple"></i> Right: Word Right</p>
                    <p><i class="fa-solid fa-y icon-yellow"></i> + <i class="fa-solid fa-arrows-up-down icon-purple"></i> Up: Home / Top of Part</p>
                    <p><i class="fa-solid fa-y icon-yellow"></i> + <i class="fa-solid fa-arrows-up-down icon-purple"></i> Down: End / Bottom of Part</p>
                    <p><i class="fa-solid fa-y icon-yellow"></i> + <strong>L2</strong>: Delete Word Backwards</p>
                    <p><i class="fa-solid fa-y icon-yellow"></i> + <strong>L3/R3</strong>: Paste from Clipboard</p>
                    <p><i class="fa-solid fa-y icon-yellow"></i> + <strong>RB</strong>: Enter Visual Select Mode</p>
                    <p><i class="fa-solid fa-y icon-yellow"></i> + <strong>LT</strong>: Undo</p>
                    <p><i class="fa-solid fa-y icon-yellow"></i> + <strong>RT</strong>: Redo</p>

                    <h3>Autocomplete</h3>
                    <p>Enabled by default in Settings (<strong>Autocomplete</strong>). As you type Kalob lexemes (with <code>u</code> acting as a compound word boundary), suggestions and their English meanings appear below the cursor.</p>
                    <p><i class="fa-solid fa-arrows-up-down icon-purple"></i> <strong>Up / Down</strong>: Navigate suggestions</p>
                    <p><strong>RB</strong>: Complete selected suggestion</p>
                    <p><strong>LB</strong>: Backspace and update suggestions</p>
                    <p><i class="fa-solid fa-arrows-left-right icon-purple"></i> <strong>Left / Right</strong>: Move cursor and clear dropdown</p>
                    <p><i class="fa-solid fa-square-caret-right icon-grey"></i> <strong>Start</strong>: Clear dropdown (press again to open Gutter)</p>
                `
            },
            {
                title: "Part Citations",
                text: `
                    <h3>Creating Citations</h3>
                    <p>In Overview, press <i class="fa-solid fa-b icon-red"></i> to insert a citation to your current location.</p>
                    <p>This creates a <code>{{cite:x,y}}</code> tag. (x,y are the coordinates of the part)</p>
                    <p>Don't worry about the syntax, it will be automatically generated for you.</p>
                    
                    <h3>Following Citations</h3>
                    <p>In Editor, move your cursor to a citation.</p>
                    <p>Hold <i class="fa-solid fa-y icon-yellow"></i> and press <i class="fa-solid fa-b icon-red"></i> to follow the citation.</p>
                    <p>The camera will fly to the target location.</p>

                    <h3>Changing Citations</h3>
                    <p>In Editor, move your cursor to a citation.</p>
                    <p>Hold <i class="fa-solid fa-y icon-yellow"></i> and press <i class="fa-solid fa-a icon-green"></i> to update the citation.</p>
                    <p>The view will switch to Overview. Navigate to the new target and press <i class="fa-solid fa-a icon-green"></i> to confirm.</p>
                `
            },
            {
                title: "Visual Select Mode",
                text: `
                    <h3>Entering</h3>
                    <p>Hold <i class="fa-solid fa-y icon-yellow"></i> + <strong>RB</strong> in Editor Mode to enter Visual Select.</p>

                    <h3>Selection</h3>
                    <p>Use the <i class="fa-solid fa-arrows-up-down-left-right icon-purple"></i> to expand and move the selection anchor.</p>
                    <p>Hold <i class="fa-solid fa-y icon-yellow"></i> + D-Pad for word-based selection jumps.</p>

                    <h3>Actions</h3>
                    <p><i class="fa-solid fa-a icon-green"></i>: Copy</p>
                    <p><i class="fa-solid fa-x icon-blue"></i>: Cut / Delete</p>
                    <p><i class="fa-solid fa-b icon-red"></i>: Cancel</p>
                `
            },
            {
                title: "Spellchecking",
                text: `
                    <h3>Enabling &amp; Indicators</h3>
                    <p>Enable <strong>Spellcheck</strong> in the Settings menu to validate Kalob words and <code>u</code>-glued compounds across the book via <code>kalob-spell</code>.</p>
                    <p>Non-Latin scripts (such as <strong>Abugida</strong>) are automatically converted to Latin for checking and translated back into the active script in the corrections dropdown.</p>
                    <p>When enabled, the <strong>Check Mode</strong> icon appears next to the Case Mode icon (<i class="fa-solid fa-circle-check"></i> when clean, <i class="fa-solid fa-circle-exclamation"></i> when errors exist) with an error count badge in Editor Mode.</p>
                    <p>Erroneous segments are highlighted with a red box in Editor and Checking modes, and Overview Mode highlights parts with errors and shows an error count badge in the lower-right corner.</p>

                    <h3>Spelling Menu</h3>
                    <p>Click the Check Mode icon or navigate to it in Gutter Mode to open the <strong>Spelling Menu</strong>:</p>
                    <p><strong>Ignore Words</strong> / <strong>Add Words</strong>: Edit newline-separated word lists stored in <code>localStorage</code> (<code>ignore_words</code> / <code>add_words</code>). Press <i class="fa-solid fa-a icon-green"></i> to save or <i class="fa-solid fa-square-caret-left icon-grey"></i> <strong>Select</strong> to cancel.</p>
                    <p><strong>Check Book Spelling</strong> / <strong>Check Part Spelling</strong>: Enter Checking Mode scoped to the entire book or the current part.</p>

                    <h3>Checking Mode</h3>
                    <p>A top-left gutter displays the <strong>Part / Book</strong> toggle and current error counter, with a corrections dropdown below the active segment.</p>
                    <p><i class="fa-solid fa-arrows-left-right icon-purple"></i> <strong>Left / Right</strong>: Navigate errors</p>
                    <p><i class="fa-solid fa-arrows-up-down icon-purple"></i> <strong>Up / Down</strong>: Navigate corrections</p>
                    <p><strong>RB</strong>: Replace segment with selected correction &amp; advance</p>
                    <p><i class="fa-solid fa-y icon-yellow"></i>: Add word to Ignore Words &amp; advance</p>
                    <p><i class="fa-solid fa-x icon-blue"></i>: Delete segment &amp; exit to Editor</p>
                    <p><i class="fa-solid fa-a icon-green"></i>: Replace segment with space &amp; exit to Editor</p>
                    <p><i class="fa-solid fa-b icon-red"></i>: Replace segment with newline &amp; exit to Editor</p>
                    <p><strong>LB</strong>: Backspace last character &amp; exit to Editor</p>
                    <p><i class="fa-solid fa-square-caret-right icon-grey"></i> <strong>Start</strong>: Return to Spelling Menu</p>
                    <p><i class="fa-solid fa-square-caret-left icon-grey"></i> <strong>Select</strong>: Exit to Overview Mode</p>
                `
            },
            {
                title: "Search & Finding",
                text: `
                    <h3>Search Menu</h3>
                    <p>Click the <i class="fa-solid fa-magnifying-glass"></i> icon next to the Case Mode indicator (or select it in Gutter Mode) to open the <strong>Search Menu</strong>:</p>
                    <p><strong>Search Part</strong>: Enter Finding Mode scoped to the current part.</p>
                    <p><strong>Search Book</strong>: Enter Finding Mode scoped to the entire book.</p>
                    <p><strong>Done</strong>: Return to Gutter Mode.</p>

                    <h3>Finding Mode</h3>
                    <p>A top-left gutter displays the <strong>Part / Book</strong> toggle, the search field, and (after searching) the current and total result counts.</p>
                    <p>Type your keyword directly into the search field with the analog sticks; use <i class="fa-solid fa-arrows-left-right icon-purple"></i> <strong>Left / Right</strong> to move inside the search field. Whatever you typed persists when returning unless cleared.</p>
                    <p>If you had text selected in <strong>Visual Select Mode</strong>, entering Finding Mode pre-fills the search field with your selection.</p>
                    <p><i class="fa-solid fa-b icon-red"></i> / <strong>RB</strong>: Search forward &amp; place cursor immediately after next match</p>
                    <p><i class="fa-solid fa-x icon-blue"></i> / <strong>LB</strong>: Search reverse &amp; place cursor immediately before previous match</p>
                    <p><i class="fa-solid fa-y icon-yellow"></i>: Clear search field and result counts</p>
                    <p><i class="fa-solid fa-a icon-green"></i>: Exit directly to Editor Mode at the target location</p>
                    <p><i class="fa-solid fa-square-caret-right icon-grey"></i> <strong>Start</strong>: Exit to Search Menu</p>
                `
            },
            {
                title: "Games: Story Solver & Captain Crawl",
                text: `
                    <h3>Games Menu</h3>
                    <p>Click the <i class="fa-brands fa-space-awesome"></i> icon in the gutter (left of the gamepad icon) to open <strong>Games</strong>.</p>
                    <p>Configure <strong>Connections</strong> (Story Solver), <strong>Crawl Difficulty</strong> (Captain Crawl: <code>Easy</code> 8 WPM, <code>Medium</code> 16 WPM, <code>Hard</code> 26 WPM), <strong>Blanks</strong> (<code>Answer</code>, <code>Clue</code>, <code>Empty</code>), and <strong>Writing System</strong>, then choose <strong>Play Story Solver</strong> or <strong>Play Captain Crawl</strong>.</p>

                    <h3>Level Browser</h3>
                    <p>Both games share the same levels (titles + parts separated by <code>---</code> with <code>[answer|clue]</code> blanks).</p>
                    <p><i class="fa-solid fa-a icon-green"></i>: Play an existing level, or author a new level on an empty cell.</p>
                    <p><i class="fa-solid fa-x icon-blue"></i> <strong>Hold:</strong> Open an existing level in Editor Mode to edit it.</p>
                    <p><i class="fa-solid fa-b icon-red"></i>: Submit selected level to GitHub (Issue ticket or PR).</p>
                    <p>Story Solver awards silver <i class="fa-solid fa-plus"></i> (Orthogonal) or gold <i class="fa-solid fa-asterisk"></i> (Diagonal). Captain Crawl awards bronze, silver, or gold <i class="fa-solid fa-trophy"></i> trophies for beating Easy/Medium/Hard target WPM.</p>

                    <h3>Playing Story Solver</h3>
                    <p>Story parts are scrambled into a gapless Hamiltonian knot in Overview. Use D-Pad in Editor to navigate slots, fill blanks, press <strong>Select</strong> on citation slots to link neighbors with <i class="fa-solid fa-b icon-red"></i>, or <strong>Select + D-Pad</strong> to switch parts.</p>

                    <h3>Playing Captain Crawl</h3>
                    <p>Parts merge into a continuous double-spaced scroll sprint wrapped cleanly to screen width. Scrolling stays frozen until your first typed character. Wrong inputs trigger <strong>non-advancing typo lock</strong> (flashing red on the visualizer wheel and gutter text with a light buzz—no Backspace needed, just enter the right letter next).</p>
                    <p>Stay in the bottom half for <strong>2x / 3x Zone Multipliers</strong> and finish lines at the bottom edge for <strong>Surge Bonuses</strong>. If your top unfinished line enters the top 20% crimson danger zone and scrolls off the top edge, the run ends.</p>
                `
            }
        ];

        this.lastDpad = { up: false, down: false, left: false, right: false };
        this.lastButtons = {};
        this.debounceCounter = 0;
    }

    toggle(initialInput, returnModeOverride) {
        this.isOpen = !this.isOpen;
        this.render();

        if (this.isOpen) {
            this.debounceCounter = 15; // Ignore input for 15 frames
            if (initialInput && initialInput.buttons) {
                this.lastButtons = { ...initialInput.buttons };
            }
        } else {
            if (returnModeOverride) {
                this.focusManager.setMode(returnModeOverride);
            } else {
                const ov = document.getElementById('grid-overview');
                const isOverview = ov && (ov.style.display === 'block' || getComputedStyle(ov).display !== 'none');
                this.focusManager.setMode(isOverview ? 'OVERVIEW' : 'EDITOR');
            }
        }
    }

    handleInput(input) {
        if (!this.isOpen || !input) return;

        if (this.debounceCounter > 0) {
            this.debounceCounter--;
            this.lastButtons = { ...input.buttons };
            this.lastDpad = { ...input.buttons.dpad };
            return;
        }

        const dpad = input.buttons.dpad;
        const buttons = input.buttons;

        // CLOSE: Start -> Exit to Content (Smart Return)
        if (buttons.start && !this.lastButtons.start) {
            this.toggle(null, null); // Default smart return
            return;
        }

        // CLOSE: A (South) -> Return to Bottom Bar
        if (buttons.south && !this.lastButtons.south) {
            this.toggle(null, 'GUTTER');
            return;
        }

        // NAV: Left/Right (D-pad OR Shoulders)
        const leftInput = dpad.left || buttons.lb;
        const rightInput = dpad.right || buttons.rb;

        if (rightInput && !this.lastNav?.right) {
            this.currentSlideIndex = (this.currentSlideIndex + 1) % this.slides.length;
            this.renderContent();
        }
        if (leftInput && !this.lastNav?.left) {
            this.currentSlideIndex = (this.currentSlideIndex - 1 + this.slides.length) % this.slides.length;
            this.renderContent();
        }

        // SCROLL: Up/Down
        const scrollAmount = buttons.north ? 20 : 5; // Y = Fast Scroll
        const contentEl = document.getElementById('help-content-text');
        if (contentEl) {
            if (dpad.down) contentEl.scrollTop += scrollAmount;
            if (dpad.up) contentEl.scrollTop -= scrollAmount;
        }

        this.lastNav = { left: leftInput, right: rightInput };
        this.lastDpad = { ...dpad };
        this.lastButtons = { ...buttons };
    }

    render() {
        let modal = document.getElementById('help-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'help-modal';
            modal.className = 'modal-overlay';
            modal.innerHTML = `
                <div class="help-container">
                    <div class="help-header">
                        <div class="help-nav-hint">< LB</div>
                        <h2 id="help-title">Title</h2>
                        <div class="help-nav-hint">RB ></div>
                    </div>
                    <div class="help-body" id="help-content-text"></div>
                    <div class="help-footer">
                        <span><i class="fa-solid fa-arrows-up-down"></i> Scroll</span>
                        <span><i class="fa-solid fa-y"></i> + <i class="fa-solid fa-arrows-up-down"></i> Fast Scroll</span>
                        <span><i class="fa-solid fa-a"></i> Close</span>
                    </div>
                    <div class="help-dots" id="help-dots"></div>
                </div>
            `;
            document.body.appendChild(modal);
        }

        modal.style.display = this.isOpen ? 'flex' : 'none';
        if (this.isOpen) {
            this.renderContent();
        }
    }

    renderContent() {
        const slide = this.slides[this.currentSlideIndex];
        document.getElementById('help-title').innerText = slide.title;
        document.getElementById('help-content-text').innerHTML = slide.text;

        // Dots
        const dotsContainer = document.getElementById('help-dots');
        dotsContainer.innerHTML = this.slides.map((_, i) =>
            `<span class="dot ${i === this.currentSlideIndex ? 'active' : ''}"></span>`
        ).join('');
    }
}
