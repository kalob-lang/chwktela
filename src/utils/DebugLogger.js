export class DebugLogger {
    constructor(maxSize = 2000) {
        this.logs = [];
        this.maxSize = maxSize;
        this.startTime = Date.now();
    }

    log(category, message, data = null) {
        const timestamp = Date.now() - this.startTime;
        this.logs.push({
            timestamp,
            category,
            message,
            data: data ? JSON.parse(JSON.stringify(data)) : null // Deep copy data
        });

        if (this.logs.length > this.maxSize) {
            this.logs.shift(); // Remove oldest
        }
    }

    formatEntry(entry) {
        const dataStr = entry.data ? ` | ${JSON.stringify(entry.data)}` : '';
        return `[${entry.timestamp}ms] [${entry.category}] ${entry.message}${dataStr}`;
    }

    getFormattedEntries() {
        return this.logs.map((entry) => this.formatEntry(entry));
    }

    export() {
        return this.getFormattedEntries().join('\n');
    }

    exportRecent({ maxChars = 3500, maxEntries = 100 } = {}) {
        const total = this.logs.length;
        if (total === 0) return '';

        const start = Math.max(0, total - maxEntries);
        const candidates = this.logs.slice(start);
        const kept = [];
        let usedChars = 0;

        for (let i = candidates.length - 1; i >= 0; i--) {
            const line = this.formatEntry(candidates[i]);
            const nextCount = kept.length + 1;
            const willTruncate = nextCount < total;
            const notice = willTruncate
                ? `... (showing last ${nextCount} of ${total} devlog entries)\n`
                : '';
            const extraChars = kept.length > 0 ? line.length + 1 : line.length;

            if (kept.length > 0 && usedChars + extraChars + notice.length > maxChars) {
                break;
            }
            if (kept.length === 0 && line.length + notice.length > maxChars) {
                const avail = Math.max(10, maxChars - notice.length - 3);
                kept.unshift(line.slice(0, avail) + '...');
                break;
            }
            kept.unshift(line);
            usedChars += extraChars;
        }

        if (kept.length < total) {
            const notice = `... (showing last ${kept.length} of ${total} devlog entries)`;
            if (usedChars + notice.length + 1 <= maxChars || kept.length === 0) {
                kept.unshift(notice);
            }
        }

        return kept.join('\n');
    }

    clear() {
        this.logs = [];
        this.startTime = Date.now(); // Reset relative timer
    }
    download() {
        const text = this.export();
        const blob = new Blob([text], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `chwktela_logs_${Date.now()}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }
}

export const logger = new DebugLogger();
