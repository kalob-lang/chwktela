export const CUSTOM_GAMEPAD_MAPPING_KEY = 'custom_gamepad_mapping';

const RAW_HID_ONLY_PRESETS = new Set([
    '03000000c82d000009600000',
    '2dc8-6009',
]);

/**
 * Extract normalized `vvvv-pppp` vendor-product key from Chrome/Windows/macOS
 * `(Vendor: xxxx Product: yyyy)` or Linux/Firefox `xxxx-yyyy-...` gamepad IDs.
 */
export function extractVendorProductKey(gamepadId) {
    if (!gamepadId) return null;
    const id = gamepadId.toLowerCase();

    const vendorMatch = id.match(/vendor:\s*([0-9a-f]{4})/);
    const productMatch = id.match(/product:\s*([0-9a-f]{4})/);
    if (vendorMatch && productMatch) {
        return `${vendorMatch[1]}-${productMatch[1]}`;
    }

    const prefixMatch = id.match(/^([0-9a-f]{4})-([0-9a-f]{4})\b/);
    if (prefixMatch) {
        return `${prefixMatch[1]}-${prefixMatch[2]}`;
    }

    return null;
}

export class ControllerMappings {
    constructor() {
        this.mappings = {};
        this.userCustomKeys = new Set();
        this.version = 0;

        // SDL Mapping Format: GUID,Name,Mapping
        // We key by a simplified ID string: "VENDOR_PRODUCT" (hex lower)

        this.addMapping('03000000c82d000009600000', '8BitDo Pro 3', 'a:b0,b:b1,x:b2,y:b3,back:b6,start:b7,guide:b8,leftstick:b9,rightstick:b10,leftshoulder:b4,rightshoulder:b5,dpup:h0.1,dpdown:h0.4,dpleft:h0.8,dpright:h0.2,leftx:a0,lefty:a1,rightx:a3,righty:a4,lefttrigger:a2,righttrigger:a5');

        // Vendor: 2dc8, Product: 6009 (raw non-standard HID fallback for Pro 3)
        this.addMapping('2dc8-6009', '8BitDo Pro 3 (User Config)', 'a:b1,b:b0,x:b2,y:b3,back:b10,start:b11,leftstick:b12,rightstick:b13,leftshoulder:b6,rightshoulder:b7,dpup:h0.1,dpdown:h0.4,dpleft:h0.8,dpright:h0.2,leftx:a0,lefty:a1,rightx:a2,righty:a3,lefttrigger:a4,righttrigger:a5');

        // 8BitDo Ultimate Wireless / Pro 2 Wired Controller (Standard Linux/SteamOS layout)
        this.addMapping('2dc8-3106', '8BitDo Ultimate Wireless', 'a:b0,b:b1,x:b2,y:b3,back:b8,start:b9,leftstick:b10,rightstick:b11,leftshoulder:b4,rightshoulder:b5,lefttrigger:b6,righttrigger:b7,dpup:b12,dpdown:b13,dpleft:b14,dpright:b15,leftx:a0,lefty:a1,rightx:a2,righty:a3');

        this.loadFromStorage();
    }

    addMapping(guidOrId, name, mappingString, { isUserCustom = false } = {}) {
        const key = String(guidOrId || '').toLowerCase();
        if (!key) return;
        this.mappings[key] = this.parseMapping(mappingString);
        if (isUserCustom) {
            this.userCustomKeys.add(key);
        }
    }

    saveCustomMapping(key, name, mappingString) {
        const normalizedKey = String(key || 'user-custom').toLowerCase();
        try {
            let existingByKey = {};
            const storedRaw = localStorage.getItem(CUSTOM_GAMEPAD_MAPPING_KEY);
            if (storedRaw) {
                const parsed = JSON.parse(storedRaw);
                if (parsed?.byKey && typeof parsed.byKey === 'object') {
                    existingByKey = parsed.byKey;
                } else if (parsed?.key && parsed?.mapping && parsed.key !== 'user-custom') {
                    existingByKey[String(parsed.key).toLowerCase()] = {
                        key: parsed.key,
                        name: parsed.name || 'User Calibrated',
                        mapping: parsed.mapping,
                    };
                }
            }

            const entry = {
                key: normalizedKey,
                name: name || 'User Calibrated',
                mapping: mappingString,
            };
            existingByKey[normalizedKey] = entry;

            localStorage.setItem(
                CUSTOM_GAMEPAD_MAPPING_KEY,
                JSON.stringify({
                    version: 2,
                    activeKey: normalizedKey,
                    key: normalizedKey,
                    name: entry.name,
                    mapping: mappingString,
                    byKey: existingByKey,
                })
            );
        } catch (e) {
            console.error('Failed to save custom mapping', e);
        }
        this.loadFromStorage();
    }

    loadFromStorage() {
        try {
            this.userCustomKeys.clear();
            const stored = localStorage.getItem(CUSTOM_GAMEPAD_MAPPING_KEY);
            if (stored) {
                const data = JSON.parse(stored);
                if (data.byKey && typeof data.byKey === 'object') {
                    for (const [k, entry] of Object.entries(data.byKey)) {
                        if (entry?.mapping) {
                            this.addMapping(k, entry.name, entry.mapping, { isUserCustom: true });
                        }
                    }
                } else if (data.key && data.mapping) {
                    console.log('Loaded custom mapping for:', data.key);
                    this.addMapping(data.key, data.name, data.mapping, { isUserCustom: true });
                }
            }
        } catch (e) {
            console.error('Failed to load custom mapping', e);
        }
        this.version += 1;
    }

    resolveMappingMatch(gamepad) {
        if (!gamepad || !gamepad.id) {
            return { key: 'default', source: 'default-fallback', mapping: null };
        }
        const id = gamepad.id.toLowerCase();
        const isBrowserStandard = gamepad.mapping === 'standard';
        const vpKey = extractVendorProductKey(id);

        // 1. User-calibrated mapping for this specific controller (vendor-product or exact id)
        if (vpKey && this.userCustomKeys.has(vpKey) && this.mappings[vpKey]) {
            return { key: vpKey, source: 'user-custom', mapping: this.mappings[vpKey] };
        }
        if (this.userCustomKeys.has(id) && this.mappings[id]) {
            return { key: id, source: 'user-custom', mapping: this.mappings[id] };
        }

        // 2. Built-in vendor-product preset (skip raw HID presets if browser already uses standard layout)
        if (vpKey && this.mappings[vpKey]) {
            if (!isBrowserStandard || !RAW_HID_ONLY_PRESETS.has(vpKey)) {
                return { key: vpKey, source: 'vendor-product', mapping: this.mappings[vpKey] };
            }
        }

        // 3. Generic legacy user-custom mapping (takes priority over raw name fallbacks,
        // but avoid overriding browser-standard controllers that were never keyed to user-custom)
        if (!isBrowserStandard && this.userCustomKeys.has('user-custom') && this.mappings['user-custom']) {
            return { key: 'user-custom', source: 'user-custom', mapping: this.mappings['user-custom'] };
        }

        // 4. Name fallback for raw non-standard 8BitDo devices only
        if (!isBrowserStandard && (id.includes('8bitdo') || id.includes('pro 2') || id.includes('pro 3'))) {
            return { key: '2dc8-6009', source: 'name-fallback', mapping: this.mappings['2dc8-6009'] };
        }

        // 5. Fallback to generic user-custom if not browser-standard (already covered above) or browser-standard default
        if (isBrowserStandard) {
            return {
                key: 'default',
                source: 'browser-standard',
                mapping: null,
            };
        }

        if (this.mappings['user-custom']) {
            return { key: 'user-custom', source: 'user-custom', mapping: this.mappings['user-custom'] };
        }

        return {
            key: 'default',
            source: 'default-fallback',
            mapping: null,
        };
    }

    getMappingDescription(gamepad) {
        const { key, source } = this.resolveMappingMatch(gamepad);
        return { key, source };
    }

    findMapping(gamepad) {
        return this.resolveMappingMatch(gamepad).mapping;
    }

    parseMapping(str) {
        const map = { buttons: {}, axes: {} };
        const parts = str.split(',');
        const dpadTargets = new Set(['dpup', 'dpdown', 'dpleft', 'dpright']);

        parts.forEach(part => {
            if (!part.includes(':')) return;
            const [target, source] = part.split(':');

            if (source.startsWith('b')) {
                map.buttons[target] = parseInt(source.substring(1));
            } else if ((source.startsWith('+a') || source.startsWith('-a')) && dpadTargets.has(target)) {
                map.buttons[target] = source;
            } else if (source.startsWith('a')) {
                map.axes[target] = parseInt(source.substring(1));
            } else if (source.startsWith('+a')) {
                map.axes[target] = { index: parseInt(source.substring(2)), range: 'positive' };
            } else if (source.startsWith('-a')) {
                map.axes[target] = { index: parseInt(source.substring(2)), range: 'negative' };
            } else if (source.startsWith('h')) {
                map.buttons[target] = { type: 'hat', val: source };
            }
        });

        return map;
    }

    apply(gamepad, mapping, state) {
        // Primary consumption happens through getIndices
    }

    getIndices(gamepad) {
        const mapping = this.findMapping(gamepad);
        if (!mapping) return null; // Use standard/fallback

        // Return a map of logical inputs to physical properties
        return {
            axes: {
                lx: mapping.axes.leftx ?? 0,
                ly: mapping.axes.lefty ?? 1,
                rx: mapping.axes.rightx ?? 2,
                ry: mapping.axes.righty ?? 3,
                lt: mapping.axes.lefttrigger, // might be undefined if button
                rt: mapping.axes.righttrigger
            },
            buttons: {
                south: mapping.buttons.a ?? 0,
                east: mapping.buttons.b ?? 1,
                west: mapping.buttons.x ?? 2,
                north: mapping.buttons.y ?? 3,
                lb: mapping.buttons.leftshoulder ?? 4,
                rb: mapping.buttons.rightshoulder ?? 5,
                select: mapping.buttons.back ?? 8,
                start: mapping.buttons.start ?? 9,
                l3: mapping.buttons.leftstick ?? 10,
                r3: mapping.buttons.rightstick ?? 11,
                lt: mapping.buttons.lefttrigger, // might be defined if button
                rt: mapping.buttons.righttrigger,
                dpad: {
                    up: mapping.buttons.dpup,
                    down: mapping.buttons.dpdown,
                    left: mapping.buttons.dpleft,
                    right: mapping.buttons.dpright,
                },
            }
        };
    }
}
