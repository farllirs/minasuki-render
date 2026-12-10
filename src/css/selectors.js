import { compile } from 'css-select';
import { splitTopLevel } from './values.js';

const PSEUDO_EL = /(::?(?:before|after|marker|first-line|first-letter|selection|placeholder|backdrop|file-selector-button))\b/gi;

export function splitSelectorList(sel) {
  return splitTopLevel(sel, ',').map(s => s.trim()).filter(Boolean);
}

/** Extract pseudo-elements (::before/::after) from a selector, returning the base selector. */
export function stripPseudoElements(sel) {
  const pseudos = [];
  const base = sel.replace(PSEUDO_EL, (m, p) => {
    const name = p.replace(/^:+/, '').toLowerCase();
    pseudos.push(name);
    return '';
  }).trim();
  return { base: base || '*', pseudos };
}

function maxSpec(list) {
  let best = [0, 0, 0];
  for (const s of splitSelectorList(list)) {
    const sp = mediaSpec(s);
    if (cmp(sp, best) > 0) best = sp;
  }
  return best;
}

function cmp(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/** Compute [ids, classes, types] specificity for a single selector. */
export function specificity(selector) {
  let ids = 0, cls = 0, types = 0;
  let s = String(selector);
  // Functions with selector arguments: :is(), :not(), :has(), :where()
  s = s.replace(/:(is|not|has|where)\(([^)]*)\)/gi, (m, fn, args) => {
    if (fn.toLowerCase() === 'where') return ' ';
    const sp = maxSpec(args);
    ids += sp[0]; cls += sp[1]; types += sp[2];
    return ' ';
  });
  // Attribute selectors
  s = s.replace(/\[[^\]]*\]/g, () => { cls++; return ' '; });
  // Pseudo elements
  s = s.replace(/::[a-z-]+(\([^)]*\))?/gi, () => { types++; return ' '; });
  // Pseudo classes (single colon, not part of ::)
  s = s.replace(/(?<!:):(?!:)([a-z-]+)(\([^)]*\))?/gi, (m, name) => {
    if (/^(nth-child|nth-last-child|nth-of-type|nth-last-of-type|lang)$/i.test(name)) cls++;
    else cls++;
    return ' ';
  });
  s = s.replace(/#[\w-]+/g, () => { ids++; return ' '; });
  s = s.replace(/\.[\w-]+/g, () => { cls++; return ' '; });
  s = s.replace(/[>+~*,]/g, ' ');
  for (const tok of s.trim().split(/\s+/)) {
    if (!tok) continue;
    if (/^[a-z][\w-]*$/i.test(tok)) types++;
  }
  return [ids, cls, types];
}

export function specificityValue(sp) {
  return sp[0] * 10000 + sp[1] * 100 + sp[2];
}

export function compareSpecificity(a, b) {
  return cmp(a, b);
}

const compileCache = new Map();

/** Compile a selector for matching; returns null when unsupported (e.g. :hover). */
export function compileSelector(sel) {
  if (compileCache.has(sel)) return compileCache.get(sel);
  let fn = null;
  try { fn = compile(sel); } catch { fn = null; }
  compileCache.set(sel, fn);
  return fn;
}

export function matches(el, sel) {
  const fn = compileSelector(sel);
  if (!fn) return false;
  try { return !!fn(el); } catch { return false; }
}
