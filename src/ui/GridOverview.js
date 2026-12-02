
export class GridOverview {
    constructor(elementId, bookManager, historyManager, spellChecker = null, settingsManager = null) {
        this.container = document.getElementById(elementId);
        this.bookManager = bookManager;
        this.historyManager = historyManager; // Store it
        this.spellChecker = spellChecker;
        this.settingsManager = settingsManager;
        this.cursor = { x: 0, y: 0 };
        this.zoomLevel = 1.0;
        this.minZoom = 0.2;
        this.maxZoom = 2.0;

        this.lastMove = 0;
        this.lastButtons = {};
        this.holdStartTime = null;
        this.deleteTriggered = false;

        // Visual constants
        this.PART_WIDTH = 200;
        this.PART_HEIGHT = 250;
        this.GAP = 50;
    }

    activate() {
        if (!this.container) return;
        this.container.style.display = 'block';

        // Build World Structure if missing
        if (!this.container.querySelector('#grid-camera')) {
            this.container.innerHTML = `
                <div id="grid-camera">
                    <div id="grid-world"></div>
                </div>
                <div class="grid-info-overlay" id="grid-info"></div>
            `;
        }

        this.camera = document.getElementById('grid-camera');
        this.world = document.getElementById('grid-world');
        this.info = document.getElementById('grid-info');

        this.render(); // Initial Render
    }

    deactivate() {
        this.isActive = false;
        this.container.style.display = 'none';
    }

    setSpellDependencies(spellChecker, settingsManager) {
        this.spellChecker = spellChecker;
        this.settingsManager = settingsManager;
    }

    setGameDependencies(storySolver) {
        this.storySolver = storySolver;
    }

    setZoom(level) {
        this.zoomLevel = level;
    }

    getPageSize(zoomLevel) {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const cellW = (this.PART_WIDTH + this.GAP) * zoomLevel;
        const cellH = (this.PART_HEIGHT + this.GAP) * zoomLevel;
        return {
            cols: Math.floor((w / 2) / cellW),
            rows: Math.floor((h / 2) / cellH)
        };
    }



    setCursor(x, y) {
        // Simple direct jump for MVP. Animation can be added to updateView if we use transition CSS.
        // updateView uses CSS transition on #grid-world transform, so it will animate automatically!
        this.cursor.x = x;
        this.cursor.y = y;
        this.updateView();
    }

    setLinkTarget(target) {
        this.linkTarget = target; // {x, y} or null
        this.updateView(true);
    }

    // Update Transform and Content
    updateView(forceRender = false) {
        if (!this.camera || !this.world) return;

        // 1. Apply Camera Zoom
        this.camera.style.transform = `scale(${this.zoomLevel})`;

        // 2. Apply World Panning (Inverse of Cursor)
        // Coords: world X = cursor.x * (W+Gap)
        // We want to translate such that world X is at center (0,0 relative to camera center)
        const wx = -(this.cursor.x * (this.PART_WIDTH + this.GAP));
        const wy = (this.cursor.y * (this.PART_HEIGHT + this.GAP)); // Y+ is UP, so we translate down (positive) to move world up?
        // Wait. If Cursor Y increases (Up), we want world to move DOWN? No.
        // If I move UP (Y+), the things ABOVE should come into view.
        // So the world should move DOWN?
        // Let's rely on standard Cartesian.
        // To center (1, 1), we translate by (-1, -1).
        // Since HTML Y is down...
        // Let's stick to visual logic:
        // oy positive (up relative to cursor).
        // If cursor y=0. We see y=0 at center.
        // If cursor y=1. We want y=1 at center.
        // y=1 is "above" y=0.
        // So we need to shift world DOWN by 1 unit.

        const tx = wx;
        const ty = wy;

        this.world.style.transform = `translate(${tx}px, ${ty}px)`;

        // 3. Render Visible Chunks (plus buffer)
        // Simple optimization: Always render fixed 9x9 around cursor.
        // Since we translate world to center cursor, the cursor is at local (0,0) of the camera viewport.
        // But the WORLD container is shifted.
        // We cleared innerHTML? No. 
        // Efficient DOM: reusing elements is best, but innerHTML is easier for MVP.
        this.renderWorldContent();

        if (this.info) this.info.innerText = `Pos: ${this.cursor.x}, ${this.cursor.y} | Zoom: ${this.zoomLevel.toFixed(1)}x`;
    }

    // Legacy render entry
    render() {
        this.updateView(true);
    }

    _renderGameConnectionsSvg(edges) {
        if (!edges || edges.length === 0 || typeof document === 'undefined') return null;

        const svgNs = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNs, 'svg');
        svg.setAttribute('class', 'story-connections-svg');
        svg.setAttribute('aria-hidden', 'true');

        const defs = document.createElementNS(svgNs, 'defs');
        const marker = document.createElementNS(svgNs, 'marker');
        marker.setAttribute('id', 'story-flow-arrow');
        marker.setAttribute('viewBox', '0 0 10 10');
        marker.setAttribute('refX', '8');
        marker.setAttribute('refY', '5');
        marker.setAttribute('markerWidth', '7');
        marker.setAttribute('markerHeight', '7');
        marker.setAttribute('orient', 'auto');

        const arrowPath = document.createElementNS(svgNs, 'path');
        arrowPath.setAttribute('d', 'M 0 1.5 L 9 5 L 0 8.5 z');
        arrowPath.setAttribute('fill', '#38bdf8');
        marker.appendChild(arrowPath);
        defs.appendChild(marker);
        svg.appendChild(defs);

        for (const edge of edges) {
            const x1 = edge.from.x * (this.PART_WIDTH + this.GAP);
            const y1 = -edge.from.y * (this.PART_HEIGHT + this.GAP);
            const x2 = edge.to.x * (this.PART_WIDTH + this.GAP);
            const y2 = -edge.to.y * (this.PART_HEIGHT + this.GAP);

            const pathData = `M ${x1} ${y1} L ${x2} ${y2}`;

            const baseLine = document.createElementNS(svgNs, 'path');
            baseLine.setAttribute('d', pathData);
            baseLine.setAttribute('class', 'story-connection-line');
            svg.appendChild(baseLine);

            const pulseLine = document.createElementNS(svgNs, 'path');
            pulseLine.setAttribute('d', pathData);
            pulseLine.setAttribute('class', 'story-connection-pulse');
            pulseLine.setAttribute('marker-end', 'url(#story-flow-arrow)');
            svg.appendChild(pulseLine);

            if (edge.sparkOrder !== undefined) {
                const sparkLine = document.createElementNS(svgNs, 'path');
                sparkLine.setAttribute('d', pathData);
                sparkLine.setAttribute('class', 'story-connection-spark');
                sparkLine.style.animationDelay = `${edge.sparkOrder * 0.14}s`;
                svg.appendChild(sparkLine);
            }
        }

        return svg;
    }

    renderWorldContent() {
        if (!this.world) return;
        this.world.innerHTML = ''; // Re-render approach (Simplest for state sync)

        const isGamePlaying = Boolean(this.storySolver?.isPlaying?.());
        const isGameBrowser = Boolean(this.storySolver?.isBrowsingOrAuthoring?.());
        const validCiteNeighbors = isGamePlaying ? this.storySolver.getValidCiteNeighborKeys?.() : null;

        if (isGamePlaying) {
            const connStatus = this.storySolver.getConnectionsStatus();
            const svg = this._renderGameConnectionsSvg(connStatus.edges);
            if (svg) {
                this.world.appendChild(svg);
            }
        }

        const range = Math.ceil(4 / this.zoomLevel); // Visible range increases when zoomed out

        for (let ox = -range; ox <= range; ox++) {
            for (let oy = -range; oy <= range; oy++) {
                const gx = this.cursor.x + ox;
                const gy = this.cursor.y + oy;
                const key = `${gx},${gy}`;

                // Position relative to World Origin (0,0 is at logical cursor 0,0)
                const px = gx * (this.PART_WIDTH + this.GAP);
                const py = -gy * (this.PART_HEIGHT + this.GAP); // Y flipped for CSS (Up is negative Top)

                const part = this.bookManager.getPart(gx, gy);

                const el = document.createElement('div');
                el.className = 'grid-part';

                // Cursor Selection (Grid Cursor)
                if (gx === this.cursor.x && gy === this.cursor.y) el.classList.add('selected');

                // Active Part (The part we are currently editing/viewing)
                const current = this.bookManager.getCurrentPart();
                if (current && current.x === gx && current.y === gy) {
                    el.classList.add('active-part');
                }

                // Link Target (The destination we are currently linking TO or updating)
                if (this.linkTarget && this.linkTarget.x === gx && this.linkTarget.y === gy) {
                    el.classList.add('link-target');
                }

                if (isGamePlaying && validCiteNeighbors && validCiteNeighbors.has(key)) {
                    el.classList.add('valid-cite-neighbor');
                }

                el.style.left = `${px}px`;
                el.style.top = `${py}px`;
                el.style.marginLeft = `-${this.PART_WIDTH / 2}px`; // Center anchor
                el.style.marginTop = `-${this.PART_HEIGHT / 2}px`;

                if (part) {
                    const spellcheckEnabled = Boolean(this.settingsManager?.config?.spellcheck);
                    let errorCount = 0;
                    if (isGamePlaying) {
                        errorCount = this.storySolver.countPartBlankErrors(key);
                    } else if (!isGameBrowser && spellcheckEnabled && this.spellChecker) {
                        errorCount = this.spellChecker.checkText(part.content || '').length;
                    }

                    if (errorCount > 0) {
                        el.classList.add('has-spell-errors');
                    }

                    let gameBadgeHtml = '';
                    if (isGameBrowser) {
                        const prog = this.storySolver.getLevelProgress?.(key);
                        if (prog?.gameType === 'captain_crawl') {
                            const wpmLabel = prog.bestWpm ? ` (Best: ${Math.round(prog.bestWpm)} WPM)` : '';
                            if (prog.trophy === 'gold') {
                                gameBadgeHtml = `<div class="grid-game-badge grid-game-badge-gold" title="Captain Crawl Gold Trophy${wpmLabel}"><i class="fa-solid fa-trophy"></i></div>`;
                            } else if (prog.trophy === 'silver') {
                                gameBadgeHtml = `<div class="grid-game-badge grid-game-badge-silver" title="Captain Crawl Silver Trophy${wpmLabel}"><i class="fa-solid fa-trophy"></i></div>`;
                            } else if (prog.trophy === 'bronze') {
                                gameBadgeHtml = `<div class="grid-game-badge grid-game-badge-bronze" title="Captain Crawl Bronze Trophy${wpmLabel}"><i class="fa-solid fa-trophy"></i></div>`;
                            }
                        } else if (prog?.diagonal) {
                            gameBadgeHtml = '<div class="grid-game-badge grid-game-badge-gold" title="Solved in Orthogonal & Diagonal"><i class="fa-solid fa-asterisk"></i></div>';
                        } else if (prog?.ortho) {
                            gameBadgeHtml = '<div class="grid-game-badge grid-game-badge-silver" title="Solved in Orthogonal Only"><i class="fa-solid fa-plus"></i></div>';
                        }
                    }

                    const escapeHtml = (str) => str
                        .replace(/&/g, '&amp;')
                        .replace(/</g, '&lt;')
                        .replace(/>/g, '&gt;');

                    el.innerHTML = `
                        <div class="grid-part-thumb">${escapeHtml((part.content || "").substring(0, 100))}</div>
                        <div class="grid-part-name">${escapeHtml(part.name || "")}</div>
                        ${gameBadgeHtml}
                        ${errorCount > 0 ? `<div class="grid-error-badge">${errorCount}</div>` : ''}
                    `;
                } else {
                    el.className += isGamePlaying ? ' grid-empty-slot game-empty-cell' : ' grid-empty-slot';
                    el.innerHTML = isGamePlaying ? '' : '<div style="font-size: 2rem; color:#333;">+</div>';
                }

                this.world.appendChild(el);
            }
        }
    }
}
