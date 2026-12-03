function escapeHtml(str) {
    return (str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

export class AutocompleteDropdown {
    constructor({ dropdownId = 'autocomplete-dropdown', renderer = null, onSelect = null } = {}) {
        this.dropdownId = dropdownId;
        this.renderer = renderer;
        this.onSelect = onSelect;
        this.isOpen = false;
        this.options = [];
        this.selectedIndex = 0;
    }

    setRenderer(renderer) {
        this.renderer = renderer;
    }

    setOnSelect(onSelect) {
        this.onSelect = onSelect;
    }

    _getDropdownElement() {
        if (typeof document === 'undefined') return null;
        let el = document.getElementById(this.dropdownId);
        if (!el && this.renderer?.container?.parentElement?.classList?.contains('editor-container')) {
            el = document.createElement('div');
            el.id = this.dropdownId;
            el.className = 'autocomplete-dropdown checking-corrections-dropdown';
            el.style.display = 'none';
            this.renderer.container.parentElement.appendChild(el);
        }
        return el;
    }

    hasActiveSuggestions() {
        return this.isOpen && this.options.length > 0;
    }

    getSelectedOption() {
        if (!this.hasActiveSuggestions()) return null;
        if (this.selectedIndex < 0 || this.selectedIndex >= this.options.length) {
            this.selectedIndex = 0;
        }
        return this.options[this.selectedIndex] || null;
    }

    show(options) {
        if (!Array.isArray(options) || options.length === 0) {
            this.clear();
            return;
        }
        this.options = options;
        this.selectedIndex = 0;
        this.isOpen = true;
        this.render();
    }

    clear() {
        this.isOpen = false;
        this.options = [];
        this.selectedIndex = 0;
        const dropdownEl = typeof document !== 'undefined' ? document.getElementById(this.dropdownId) : null;
        if (dropdownEl) {
            dropdownEl.style.display = 'none';
            dropdownEl.innerHTML = '';
        }
    }

    moveSelection(delta) {
        if (!this.hasActiveSuggestions()) return false;
        const len = this.options.length;
        this.selectedIndex = ((this.selectedIndex + delta) % len + len) % len;
        this.render();
        return true;
    }

    render() {
        const dropdownEl = this._getDropdownElement();
        if (!dropdownEl) return;

        if (!this.hasActiveSuggestions()) {
            dropdownEl.style.display = 'none';
            dropdownEl.innerHTML = '';
            return;
        }

        dropdownEl.style.display = 'block';
        dropdownEl.innerHTML = this.options
            .map((opt, idx) => `
                <div class="checking-dropdown-item autocomplete-item ${idx === this.selectedIndex ? 'selected' : ''}" data-index="${idx}">
                    <span class="correction-word autocomplete-word">${escapeHtml(opt.displayWord ?? opt.word)}</span>
                    ${opt.eng ? `<span class="correction-eng autocomplete-eng">${escapeHtml(opt.eng)}</span>` : ''}
                </div>
            `)
            .join('');

        dropdownEl.querySelectorAll('.autocomplete-item').forEach((itemEl) => {
            itemEl.onclick = () => {
                this.selectedIndex = parseInt(itemEl.dataset.index, 10);
                this.onSelect?.(this.options[this.selectedIndex], this.selectedIndex);
            };
        });

        const selectedEl = dropdownEl.querySelector('.autocomplete-item.selected');
        if (selectedEl && typeof selectedEl.scrollIntoView === 'function') {
            selectedEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }

        this.reposition();
    }

    reposition() {
        if (!this.hasActiveSuggestions()) return;
        const dropdownEl = typeof document !== 'undefined' ? document.getElementById(this.dropdownId) : null;
        if (!dropdownEl) return;

        const editorContainer = dropdownEl.parentElement;
        const cursorEl = this.renderer?.container?.querySelector?.('.cursor');
        if (cursorEl && editorContainer) {
            const cursorRect = cursorEl.getBoundingClientRect();
            const containerRect = editorContainer.getBoundingClientRect();
            const rawLeft = Math.max(8, cursorRect.left - containerRect.left);
            const maxLeft = containerRect.width > 0 ? Math.max(8, containerRect.width - 240) : rawLeft;
            const left = Math.min(rawLeft, maxLeft);
            const top = Math.max(8, cursorRect.bottom - containerRect.top + 6);
            dropdownEl.style.left = `${left}px`;
            dropdownEl.style.top = `${top}px`;
        }
    }
}
