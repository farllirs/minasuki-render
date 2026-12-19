import opentype from 'opentype.js';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const FONTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fonts');

// Cachés compartidas entre renders (LRU acotada para no crecer sin límite).
const parsedFaces = new Map();
const measureCache = new Map();
const shapeCache = new Map();
const pathCache = new Map();
const PARSE_LIMIT = 200;
const MEASURE_LIMIT = 20000;
const SHAPE_LIMIT = 8000;
const PATH_LIMIT = 8000;

function lruGet(map, key) {
  if (!map.has(key)) return undefined;
  const v = map.get(key);
  map.delete(key);
  map.set(key, v);
  return v;
}

function lruSet(map, key, value, limit) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > limit) map.delete(map.keys().next().value);
  return value;
}

const GENERIC_MAP = [
  [/^(sans-serif|system-ui|-apple-system|segoe ui|roboto|arial|helvetica|verdana|tahoma|trebuchet ms|noto sans|inter)$/i, 'Inter'],
  [/^(serif|georgia|times|times new roman|noto serif|garamond|palatino)$/i, 'NotoSerif'],
  [/^(monospace|courier|courier new|consolas|menlo|monaco|jetbrains mono|sf mono)$/i, 'JetBrainsMono'],
];

const BUNDLED = [
  { family: 'Inter', weight: 400, style: 'normal', file: 'Inter-Regular.ttf' },
  { family: 'Inter', weight: 700, style: 'normal', file: 'Inter-Bold.ttf' },
  { family: 'Inter', weight: 400, style: 'italic', file: 'Inter-Italic.ttf' },
  { family: 'Inter', weight: 700, style: 'italic', file: 'Inter-BoldItalic.ttf' },
  { family: 'NotoSerif', weight: 400, style: 'normal', file: 'NotoSerif-Regular.ttf' },
  { family: 'NotoSerif', weight: 700, style: 'normal', file: 'NotoSerif-Bold.ttf' },
  { family: 'NotoSerif', weight: 400, style: 'italic', file: 'NotoSerif-Italic.ttf' },
  { family: 'NotoSerif', weight: 700, style: 'italic', file: 'NotoSerif-BoldItalic.ttf' },
  { family: 'JetBrainsMono', weight: 400, style: 'normal', file: 'JetBrainsMono-Regular.ttf' },
  { family: 'JetBrainsMono', weight: 700, style: 'normal', file: 'JetBrainsMono-Bold.ttf' },
  { family: 'JetBrainsMono', weight: 400, style: 'italic', file: 'JetBrainsMono-Italic.ttf' },
  { family: 'JetBrainsMono', weight: 700, style: 'italic', file: 'JetBrainsMono-BoldItalic.ttf' },
  { family: "Urbanist", weight: 400, style: 'normal', file: 'Urbanist.ttf' },
  { family: "Rajdhani", weight: 400, style: 'normal', file: 'Rajdhani.ttf' },
  { family: "Lato", weight: 400, style: 'normal', file: 'Lato.ttf' },
  { family: "Lora", weight: 400, style: 'normal', file: 'Lora.ttf' },
  { family: "Manrope", weight: 400, style: 'normal', file: 'Manrope.ttf' },
  { family: "Caveat", weight: 400, style: 'normal', file: 'Caveat.ttf' },
  { family: "Montserrat", weight: 400, style: 'normal', file: 'Montserrat.ttf' },
  { family: "Nunito", weight: 400, style: 'normal', file: 'Nunito.ttf' },
  { family: "Oswald", weight: 400, style: 'normal', file: 'Oswald.ttf' },
  { family: "Raleway", weight: 400, style: 'normal', file: 'Raleway.ttf' },
  { family: "Rubik", weight: 400, style: 'normal', file: 'Rubik.ttf' },
  { family: "IBM Plex Mono", weight: 400, style: 'normal', file: 'IBMPlexMono.ttf' },
  { family: "IBM Plex Sans", weight: 400, style: 'normal', file: 'IBMPlexSans.ttf' },
  { family: "Playfair Display", weight: 400, style: 'normal', file: 'PlayfairDisplay.ttf' },
  { family: "Source Sans 3", weight: 400, style: 'normal', file: 'SourceSans3.ttf' },
  { family: "DM Sans", weight: 400, style: 'normal', file: 'DMSans.ttf' },
  { family: "DM Mono", weight: 400, style: 'normal', file: 'DMMono.ttf' },
  { family: "Lexend", weight: 400, style: 'normal', file: 'Lexend.ttf' },
  { family: "Red Hat Display", weight: 400, style: 'normal', file: 'RedHatDisplay.ttf' },
  { family: "Plus Jakarta Sans", weight: 400, style: 'normal', file: 'PlusJakartaSans.ttf' },
  { family: "Bangers", weight: 400, style: 'normal', file: 'Bangers-Regular.ttf' },
  { family: "Comic Neue", weight: 400, style: 'normal', file: 'ComicNeue-Regular.ttf' },
  { family: "Press Start 2P", weight: 400, style: 'normal', file: 'PressStart2P-Regular.ttf' },
  { family: "Silkscreen", weight: 400, style: 'normal', file: 'Silkscreen-Regular.ttf' },
  { family: "VT323", weight: 400, style: 'normal', file: 'VT323-Regular.ttf' },
  { family: "Pixelify Sans", weight: 400, style: 'normal', file: 'PixelifySanswght.ttf' },
  { family: "Audiowide", weight: 400, style: 'normal', file: 'Audiowide-Regular.ttf' },
  { family: "Oxanium", weight: 400, style: 'normal', file: 'Oxaniumwght.ttf' },
  { family: "Russo One", weight: 400, style: 'normal', file: 'RussoOne-Regular.ttf' },
  { family: "Righteous", weight: 400, style: 'normal', file: 'Righteous-Regular.ttf' },
  { family: "Bungee", weight: 400, style: 'normal', file: 'Bungee-Regular.ttf' },
  { family: "Chakra Petch", weight: 400, style: 'normal', file: 'ChakraPetch-Regular.ttf' },
  { family: "Share Tech Mono", weight: 400, style: 'normal', file: 'ShareTechMono-Regular.ttf' },
  { family: "Space Mono", weight: 400, style: 'normal', file: 'SpaceMono-Regular.ttf' },
  { family: "Fredoka", weight: 400, style: 'normal', file: 'Fredokawdth-wght.ttf' },
  { family: "Lilita One", weight: 400, style: 'normal', file: 'LilitaOne-Regular.ttf' },
  { family: "Jersey10", weight: 400, style: 'normal', file: 'Jersey10-Regular.ttf' },
  { family: "Boogaloo", weight: 400, style: 'normal', file: 'Boogaloo-Regular.ttf' },
  { family: "Black Ops One", weight: 400, style: 'normal', file: 'BlackOpsOne-Regular.ttf' },
  { family: "Tiny5", weight: 400, style: 'normal', file: 'Tiny5BLED-JITT-ROND-wdth-wght.ttf' },
  { family: "Micro5", weight: 400, style: 'normal', file: 'Micro5-Regular.ttf' },
  { family: "Sixtyfour", weight: 400, style: 'normal', file: 'SixtyfourBLED-SCAN.ttf' },
  { family: "Jacquard12", weight: 400, style: 'normal', file: 'Jacquard12-Regular.ttf' },
  { family: "Jacquard24", weight: 400, style: 'normal', file: 'Jacquard24-Regular.ttf' },
  { family: "Knewave", weight: 400, style: 'normal', file: 'Knewave-Regular.ttf' },
  { family: "Bungee Inline", weight: 400, style: 'normal', file: 'BungeeInline-Regular.ttf' },
  { family: "Bowlby One", weight: 400, style: 'normal', file: 'BowlbyOne-Regular.ttf' },
  { family: "Bungee Outline", weight: 400, style: 'normal', file: 'BungeeOutline-Regular.ttf' },
  { family: "BebasNeue", weight: 400, style: 'normal', file: 'BebasNeue-Regular.ttf' },
  { family: "SpaceGrotesk", weight: 400, style: 'normal', file: 'SpaceGrotesk-Variable.ttf' },
  { family: "InstrumentSerif", weight: 400, style: 'normal', file: 'InstrumentSerif-Regular.ttf' },
  { family: "InstrumentSerif", weight: 400, style: 'italic', file: 'InstrumentSerif-Italic.ttf' },
  { family: "BarlowCondensed", weight: 400, style: 'normal', file: 'BarlowCondensed-Regular.ttf' },
  { family: "BarlowCondensed", weight: 600, style: 'normal', file: 'BarlowCondensed-SemiBold.ttf' },
  { family: "Orbitron", weight: 400, style: 'normal', file: 'Orbitron-Variable.ttf' },
];
const BUNDLED_FAMILIES = new Map();
for (const b of BUNDLED) {
  const k = b.family.toLowerCase();
  if (!BUNDLED_FAMILIES.has(k)) BUNDLED_FAMILIES.set(k, []);
  BUNDLED_FAMILIES.get(k).push(b);
}
const FALLBACK_FAMILIES = ['Inter', 'NotoSerif', 'JetBrainsMono'];

function parseFamilyList(value) {
  return String(value || '').split(',').map(s => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
}

export function normalizeWeight(w) {
  const n = parseInt(w, 10);
  return Number.isFinite(n) ? n : 400;
}

export class FontManager {
  constructor(opts = {}) {
    this.warnings = opts.warnings || (() => {});
    this.faces = [];
    this.cache = new Map();
    this.resolveCache = new Map();
    this.bundledLoaded = false;
    this.loadedFamilies = new Set();
    this.missingGlyphs = new Set();
    this.reportedFontFallbacks = new Set();
    this.extraFonts = opts.fonts || [];
  }

  async init() {
    // Las fuentes empaquetadas se cargan de forma perezosa por familia al
    // resolverlas (evita parsear 12 TTF en renders que solo usan una).
    for (const spec of this.extraFonts) {
      try { await this.register(spec); } catch (e) { this.warnings({ code: 'font', message: `Fuente no cargada: ${e.message}` }); }
    }
  }

  ensureFamily(family) {
    const key = String(family || '').toLowerCase();
    if (!key || this.loadedFamilies.has(key)) return;
    this.loadedFamilies.add(key);
    const list = BUNDLED_FAMILIES.get(key);
    if (!list) return;
    for (const b of list) {
      try {
        const bundleKey = `bundled|${b.file}`;
        const cached = lruGet(parsedFaces, bundleKey);
        if (cached) {
          if (!this.faces.some(f => f.key === cached.key)) this.faces.push(cached);
          continue;
        }
        const data = readFileSync(path.join(FONTS_DIR, b.file));
        this.addFace({ family: b.family, weight: b.weight, style: b.style, data, source: b.file, bundleKey });
      } catch (e) {
        this.warnings({ code: 'font-bundled', message: `No se pudo cargar ${b.file}: ${e.message}` });
      }
    }
  }

  loadBundled() {
    if (this.bundledLoaded) return;
    this.bundledLoaded = true;
    for (const b of BUNDLED) this.ensureFamily(b.family);
  }

  addFace({ family, weight = 400, style = 'normal', data, source, bundleKey }) {
    let buffer;
    if (data instanceof ArrayBuffer) buffer = data;
    else if (ArrayBuffer.isView(data)) buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    else buffer = data;
    const styleNorm = /italic|oblique/i.test(style) ? 'italic' : 'normal';
    const weightNorm = normalizeWeight(weight);
    let key = bundleKey;
    if (!key) {
      const hash = createHash('sha1').update(Buffer.from(buffer)).digest('hex');
      key = `${family.toLowerCase()}|${weightNorm}|${styleNorm}|${hash}`;
    }
    const cached = lruGet(parsedFaces, key);
    if (cached) {
      this.faces.push(cached);
      return cached;
    }
    let font;
    try { font = opentype.parse(buffer); } catch (e) {
      this.warnings({ code: 'font-parse', family, source, message: `Fuente inválida ${family} (${source || 'inline'}): ${e.message}` });
      return null;
    }
    const face = {
      family,
      weight: weightNorm,
      style: styleNorm,
      font,
      data: buffer,
      source,
      key,
      syntheticBold: false,
      syntheticItalic: false,
    };
    lruSet(parsedFaces, key, face, PARSE_LIMIT);
    this.faces.push(face);
    return face;
  }

  async register(spec) {
    const family = spec.name || spec.family;
    if (!family) throw new Error('registerFont requiere name');
    let data = spec.data;
    const source = spec.path || spec.url || 'inline';
    if (!data && spec.path) data = readFileSync(spec.path);
    if (!data && spec.url) {
      const res = await spec.fetchFn?.(spec.url);
      if (!res) throw new Error(`No se pudo descargar ${spec.url}`);
      data = res.data;
    }
    if (!data) throw new Error('registerFont requiere data, path o url');
    if (isWoff2(data, source)) data = await decompressWoff2(data);
    const face = this.addFace({ family, weight: spec.weight, style: spec.style, data, source });
    if (!face && spec.required) {
      const error = new Error(`No se pudo cargar la fuente obligatoria ${family} (${source})`);
      error.code = 'FONT_REQUIRED';
      throw error;
    }
    if (face) this.warnings({ code: 'font-loaded', family, source, weight: face.weight });
    return face;
  }

  async registerFontFace(ff, fetchFn) {
    let buffer = null;
    for (const src of ff.srcs || []) {
      try {
        if (src.local) continue;
        let url = src.url;
        const res = await fetchFn(url);
        if (!res || res.status >= 400) continue;
        buffer = res.data;
        if (isWoff2(buffer, url, src.format, res.contentType)) {
          try {
            buffer = await decompressWoff2(buffer);
          } catch (e) {
            this.warnings({ code: 'font-woff2', message: `WOFF2 no se pudo descomprimir (${url}): ${e.message}` });
            buffer = null;
            continue;
          }
        } else if (src.format === 'woff' || /\.woff($|\?)/i.test(url)) {
          this.warnings({ code: 'font-woff', message: `WOFF no soportado: ${url}` });
          continue;
        } else if (src.format === 'ttc' || /\.ttc($|\?)/i.test(url)) {
          this.warnings({ code: 'font-ttc', message: `TTC no soportado: ${url}` });
          continue;
        }
        if (buffer) break;
      } catch (e) {
        this.warnings({ code: 'font-src', message: `Fuente remota falló (${src.url}): ${e.message}` });
      }
    }
    if (!buffer) {
      this.warnings({ code: 'font-face', message: `@font-face ${ff.family} sin archivo utilizable` });
      return;
    }
    const source = ff.srcs?.[0]?.url;
    const face = this.addFace({ family: ff.family, weight: ff.weight, style: ff.style, data: buffer, source });
    if (face) this.warnings({ code: 'font-loaded', family: ff.family, source, weight: face.weight });
  }

  familyFor(familyList) {
    const names = parseFamilyList(familyList);
    let missing = null;
    for (const name of names) {
      let mappedName = name;
      for (const [re, mapped] of GENERIC_MAP) if (re.test(name)) { mappedName = mapped; break; }
      this.ensureFamily(mappedName);
      if (BUNDLED_FAMILIES.has(mappedName.toLowerCase())) {
        const family = BUNDLED_FAMILIES.get(mappedName.toLowerCase())[0].family;
        if (missing) this.warnFontFallback(missing, family);
        return family;
      }
      const found = this.faces.find(f => f.family.toLowerCase() === name.toLowerCase());
      if (found) {
        if (missing) this.warnFontFallback(missing, found.family);
        return found.family;
      }
      if (!missing) missing = name;
    }
    this.ensureFamily('Inter');
    if (missing) this.warnFontFallback(missing, 'Inter');
    return 'Inter';
  }

  warnFontFallback(requested, fallback) {
    const key = `${requested.toLowerCase()}|${fallback.toLowerCase()}`;
    if (this.reportedFontFallbacks.has(key)) return;
    this.reportedFontFallbacks.add(key);
    this.warnings({ code: 'font-fallback', family: requested, fallback, message: `Fuente ${requested} no disponible; se usa ${fallback}` });
  }

  resolve(familyList, weight = '400', style = 'normal') {
    const rkey = `${familyList || ''}|${weight}|${style}`;
    const rcached = lruGet(this.resolveCache, rkey);
    if (rcached !== undefined) return rcached;
    const names = parseFamilyList(familyList);
    const wantItalic = /italic|oblique/i.test(style);
    const wantWeight = normalizeWeight(weight);
    const candidates = [];
    for (const name of names) {
      let fam = name;
      for (const [re, mapped] of GENERIC_MAP) if (re.test(name)) fam = mapped;
      this.ensureFamily(fam);
      let faces = this.faces.filter(f => f.family.toLowerCase() === fam.toLowerCase());
      if (!faces.length) continue;
      candidates.push(...faces);
      if (candidates.length) break;
    }
    if (!candidates.length) {
      this.ensureFamily('Inter');
      candidates.push(...this.faces.filter(f => f.family === 'Inter'));
    }
    if (!candidates.length) return null;

    let pool = candidates.filter(f => f.style === (wantItalic ? 'italic' : 'normal'));
    if (!pool.length) { pool = candidates.filter(f => f.style === 'normal'); }
    if (!pool.length) pool = candidates;
    pool = [...pool].sort((a, b) => Math.abs(a.weight - wantWeight) - Math.abs(b.weight - wantWeight));
    const face = pool[0];
    const resolved = {
      ...face,
      syntheticBold: wantWeight >= 600 && face.weight < 600,
      syntheticItalic: wantItalic && face.style !== 'italic',
    };
    lruSet(this.resolveCache, rkey, resolved, 200);
    return resolved;
  }

  measure(text, face, size, letterSpacing = 0) {
    if (!face) return 0;
    const key = `${face.key}|${size}|${letterSpacing}|${text}`;
    const cached = lruGet(measureCache, key);
    if (cached !== undefined) return cached;
    let w = 0;
    try { w = face.font.getAdvanceWidth(text, size, { kerning: true }); } catch { w = text.length * size * 0.5; }
    w += (letterSpacing || 0) * Math.max(0, [...text].length - 0);
    return lruSet(measureCache, key, w, MEASURE_LIMIT);
  }

  warnMissingGlyph(ch, primary) {
    const missingKey = `${primary?.key || 'none'}|${ch}`;
    if (this.missingGlyphs.has(missingKey)) return;
    this.missingGlyphs.add(missingKey);
    const cp = ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
    this.warnings({ code: 'font-glyph', message: `No hay glifo para U+${cp} en las fuentes disponibles; el carácter puede aparecer como un cuadro vacío (tofu) o quedar en blanco.` });
  }

  /** Shape text into runs using per-character fallback. */
  shape(text, familyList, weight, style, size, letterSpacing = 0) {
    if (!text) return [];
    const primary = this.resolve(familyList, weight, style);
    if (!primary) return [{ text, face: null, width: this.measure(text, null, size), fallback: true }];
    const key = `${primary.key}|${size}|${letterSpacing}|${text}`;
    const hit = lruGet(shapeCache, key);
    if (hit !== undefined) {
      for (const ch of hit.missingGlyphs || []) this.warnMissingGlyph(ch, primary);
      return hit;
    }
    const runs = [];
    const missingGlyphs = [];
    const fallbackCache = new Map();
    let cur = { face: primary, text: '' };
    const chars = [...text];
    for (const ch of chars) {
      let face = primary;
      let gi = 0;
      try { gi = primary.font.charToGlyphIndex(ch); } catch { gi = 0; }
      let hasGlyph = gi !== 0;
      if (!hasGlyph && !/\s/.test(ch)) {
        for (const famName of FALLBACK_FAMILIES) {
          let fb = fallbackCache.get(famName);
          if (fb === undefined) {
            fb = this.resolve(famName, weight, style);
            fallbackCache.set(famName, fb);
          }
          if (!fb) continue;
          let g = 0;
          try { g = fb.font.charToGlyphIndex(ch); } catch { g = 0; }
          if (g) { face = fb; hasGlyph = true; break; }
        }
        if (!hasGlyph && !/[\u200B-\u200F\uFE00-\uFE0F]/u.test(ch)) {
          missingGlyphs.push(ch);
          this.warnMissingGlyph(ch, primary);
        }
      }
      if (face !== cur.face && cur.text) { runs.push(closeRun(cur, size, letterSpacing, this)); cur = { face, text: '' }; }
      cur.text += ch;
    }
    if (cur.text) runs.push(closeRun(cur, size, letterSpacing, this));
    runs.missingGlyphs = missingGlyphs;
    return lruSet(shapeCache, key, runs, SHAPE_LIMIT);
  }

  pathFor(text, face, size) {
    if (!face || !text) return '';
    const key = `${face.key}|${size}|${text}`;
    const cached = lruGet(pathCache, key);
    if (cached !== undefined) return cached;
    let d = '';
    try { d = face.font.getPath(text, 0, 0, size).toPathData(2); } catch { d = ''; }
    return lruSet(pathCache, key, d, PATH_LIMIT);
  }

  ascent(face, size) {
    if (!face) return size * 0.8;
    return (face.font.ascender / face.font.unitsPerEm) * size;
  }

  descent(face, size) {
    if (!face) return size * 0.2;
    return (-face.font.descender / face.font.unitsPerEm) * size;
  }

  lineHeight(face, size) {
    if (!face) return size * 1.2;
    const upm = face.font.unitsPerEm;
    return ((face.font.ascender - face.font.descender + (face.font.lineGap || 0)) / upm) * size;
  }
}

function closeRun(run, size, ls, fm) {
  return { text: run.text, face: run.face, width: fm.measure(run.text, run.face, size, ls) };
}

function isWoff2(data, source = '', format = '', contentType = '') {
  const bytes = data instanceof ArrayBuffer
    ? new Uint8Array(data, 0, Math.min(data.byteLength, 4))
    : ArrayBuffer.isView(data)
      ? new Uint8Array(data.buffer, data.byteOffset, Math.min(data.byteLength, 4))
      : Buffer.isBuffer(data) ? data.subarray(0, 4) : [];
  return String(format).toLowerCase() === 'woff2'
    || String(contentType).toLowerCase().includes('woff2')
    || /\.woff2(?:$|[?#])/i.test(String(source))
    || (bytes[0] === 0x77 && bytes[1] === 0x4f && bytes[2] === 0x46 && bytes[3] === 0x32);
}

async function decompressWoff2(data) {
  const woff2 = await import('wawoff2');
  const decompress = woff2.decompress || woff2.default?.decompress || woff2.default;
  if (typeof decompress !== 'function') throw new TypeError('wawoff2 no exporta una función decompress compatible');
  const bytes = data instanceof ArrayBuffer
    ? new Uint8Array(data)
    : ArrayBuffer.isView(data)
      ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      : new Uint8Array(data);
  const out = await decompress(bytes);
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
}
