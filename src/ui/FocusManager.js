
export class FocusManager {
    constructor() {
        this.mode = 'EDITOR'; // EDITOR, OVERVIEW, GUTTER, DIALOG_CONFIRM, RENAMING, BOOK_MENU, SETTINGS_MENU, GAMEPAD_MENU
        this.previousMode = 'EDITOR';
        this.onChange = null;
    }

    setMode(newMode) {
        if (this.mode === newMode) return;

        // Only track previous mode if it's a "Major" mode
        // Don't track menus as history points
        const transientModes = ['BOOK_MENU', 'SETTINGS_MENU', 'GAMEPAD_MENU', 'SPELLCHECK_MENU', 'SEARCH_MENU', 'GAME_MENU', 'DEBUG_MENU', 'GAME_MODAL', 'DIALOG_CONFIRM', 'WORD_LIST_EDIT'];
        if (!transientModes.includes(this.mode)) {
            this.previousMode = this.mode;
        }

        this.mode = newMode;

        if (this.onChange) this.onChange(this.mode);
        console.log(`Focus changed to: ${this.mode}`);
    }

    toggleOverview() {
        if (this.mode === 'EDITOR') {
            this.setMode('OVERVIEW');
        } else if (this.mode === 'OVERVIEW') {
            this.setMode('EDITOR');
        } else if (this.mode === 'GUTTER') {
            // Force Overview
            this.setMode('OVERVIEW');
        }
    }

    toggleBottomBar() {
        if (this.mode === 'GUTTER') {
            // Return to previous interaction layer (Filter out menus)
            const target = ['EDITOR', 'OVERVIEW', 'VISUAL_SELECT'].includes(this.previousMode) ? this.previousMode : 'EDITOR';
            this.setMode(target);
        } else {
            this.setMode('GUTTER');
        }
    }

    updateModeIcon(typingMode, isModifierHeld, onsetSelectionInProgress = false, isSelectHeld = false) {
        const modeIcon = document.getElementById('mode-indicator');
        if (!modeIcon) return;

        // If in Overview Mode, show directional overview icon
        if (this.mode === 'OVERVIEW') {
            modeIcon.innerHTML = '<i class="fa-solid fa-arrows-up-down-left-right"></i>';
            return;
        }

        // If in Visual Select Mode, use specific icon
        if (this.mode === 'VISUAL_SELECT') {
            modeIcon.innerHTML = '<i class="fa-solid fa-eye"></i>';
            return;
        }

        // If in Checking Mode, show spellcheck icon
        if (this.mode === 'CHECKING') {
            modeIcon.innerHTML = '<i class="fa-solid fa-spell-check"></i>';
            return;
        }

        // If in Finding Mode, show magnifying glass icon
        if (this.mode === 'FINDING') {
            modeIcon.innerHTML = '<i class="fa-solid fa-magnifying-glass"></i>';
            return;
        }

        if (this.mode !== 'EDITOR' && this.mode !== 'WORD_LIST_EDIT') {
            // Default for other modes
            modeIcon.innerHTML = '<i class="fa-solid fa-border-none"></i>';
            return;
        }

        // Select held in Editor Mode -> quick part navigation icon
        if (isSelectHeld) {
            modeIcon.innerHTML = '<i class="fa-solid fa-arrows-up-down-left-right"></i>';
            return;
        }

        // Editor Mode Dynamic Icons
        let iconHtml = '<i class="fa-solid fa-border-none"></i>';

        switch (typingMode) {
            case 'BASE':
                if (onsetSelectionInProgress) {
                    iconHtml = '<i class="fa-regular fa-square"></i>';
                } else {
                    iconHtml = isModifierHeld
                        ? '<i class="fa-solid fa-pause"></i>'
                        : '<i class="fa-solid fa-border-none"></i>';
                }
                break;
            case 'LEFT_TRIGGER':
                iconHtml = '<i class="fa-solid fa-square-caret-left"></i>';
                break;
            case 'RIGHT_TRIGGER':
                iconHtml = '<i class="fa-solid fa-square-caret-right"></i>';
                break;
            case 'PUNCTUATION':
                iconHtml = '<i class="fa-solid fa-square-minus"></i>';
                break;
        }
        modeIcon.innerHTML = iconHtml;
    }

    updateCaseIcon(caseMode, caseModeType = 'upper', punctuationState = null) {
        const caseIcon = document.getElementById('case-indicator');
        if (!caseIcon) return;

        if (punctuationState && punctuationState.layerCount > 0) {
            const count = punctuationState.layerCount;
            const activeIdx = ((punctuationState.layerIndex || 0) % count + count) % count;
            let dotsHtml = '';
            for (let i = 0; i < count; i++) {
                dotsHtml += i === activeIdx
                    ? '<i class="fa-solid fa-circle-dot"></i>'
                    : '<i class="fa-regular fa-circle"></i>';
            }
            caseIcon.innerHTML = dotsHtml;
            caseIcon.title = `Punctuation Layer ${activeIdx + 1} of ${count}`;
            return;
        }

        const modeType = caseModeType === 'break' ? 'break' : 'upper';
        let iconHtml = '<i class="fa-regular fa-circle"></i>';
        let title = modeType === 'break' ? 'Combining (normal)' : 'lowercase';

        if (modeType === 'break') {
            if (caseMode === 1) {
                iconHtml = '<i class="fa-solid fa-xmark"></i>';
                title = 'Break (next character)';
            } else if (caseMode === 2) {
                iconHtml = '<i class="fa-solid fa-circle-xmark"></i>';
                title = 'Break Lock';
            }
        } else {
            if (caseMode === 1) {
                iconHtml = '<i class="fa-solid fa-arrow-up"></i>';
                title = 'Shift (next character)';
            } else if (caseMode === 2) {
                iconHtml = '<i class="fa-solid fa-circle-up"></i>';
                title = 'CAPS LOCK';
            }
        }

        caseIcon.innerHTML = iconHtml;
        caseIcon.title = title;
    }

    // Deprecated alias for compatibility during refactor, though we should update callers.
    setModifierState(isHeld) {
        this.updateModeIcon('BASE', isHeld);
    }
}
