import { splitTopLevel, tokens, parseTime, parseNumber } from '../css/values.js';
import { easingFunction } from './timing.js';
import { interpolateValue, isLayoutProp } from './keyframes.js';

const KEYWORDS = new Set(['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'infinite', 'normal', 'reverse', 'alternate', 'alternate-reverse', 'none', 'forwards', 'backwards', 'both', 'running', 'paused', 'step-start', 'step-end']);

export function parseAnimationList(value) {
  if (!value || value === 'none') return [];
  const items = [];
  for (const part of splitTopLevel(value, ',')) {
    const toks = tokens(part.trim());
    const item = { name: null, duration: 0, delay: 0, timing: 'ease', iterations: 1, direction: 'normal', fill: 'none', playState: 'running' };
    const times = [];
    for (const tok of toks) {
      const low = tok.toLowerCase();
      if (/^cubic-bezier\(/.test(low) || /^steps\(/.test(low)) item.timing = tok;
      else if (/^step-(start|end)$/.test(low)) item.timing = low;
      else if (/^[-\d.]+m?s$/.test(low)) times.push(parseTime(low));
      else if (low === 'infinite') item.iterations = Infinity;
      else if (/^[-\d.]+$/.test(low)) item.iterations = parseFloat(low);
      else if (['normal', 'reverse', 'alternate', 'alternate-reverse'].includes(low)) item.direction = low;
      else if (['none', 'forwards', 'backwards', 'both'].includes(low)) item.fill = low;
      else if (['running', 'paused'].includes(low)) item.playState = low;
      else if (['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'].includes(low)) item.timing = low;
      else if (!KEYWORDS.has(low)) item.name = tok;
    }
    item.duration = times[0] || 0;
    item.delay = times[1] || 0;
    items.push(item);
  }
  return items;
}

export function collectAnimations(doc, keyframes) {
  const anims = [];
  let order = 0;
  const walk = (el, parent = null) => {
    const s = el.__s;
    if (el.name === 'animate' && parent) {
      const smil = buildSmilAnimation(el, parent, order++);
      if (smil) anims.push(smil);
    }
    if (s) {
      let list = parseAnimationList(s['animation'] || '');
      if (!list.length) {
        let names = splitTopLevel(s['animation-name'] || '', ',').filter(Boolean);
        if (names.length) {
          const durs = splitTopLevel(s['animation-duration'] || '0s', ',');
          const delays = splitTopLevel(s['animation-delay'] || '0s', ',');
          const timings = splitTopLevel(s['animation-timing-function'] || 'ease', ',');
          const iters = splitTopLevel(s['animation-iteration-count'] || '1', ',');
          const dirs = splitTopLevel(s['animation-direction'] || 'normal', ',');
          const fills = splitTopLevel(s['animation-fill-mode'] || 'none', ',');
          list = names.map((name, i) => ({
            name,
            duration: parseTime(durs[i % durs.length]) || 0,
            delay: parseTime(delays[i % delays.length]) || 0,
            timing: timings[i % timings.length] || 'ease',
            iterations: /infinite/i.test(iters[i % iters.length]) ? Infinity : parseNumber(iters[i % iters.length], 1),
            direction: dirs[i % dirs.length] || 'normal',
            fill: fills[i % fills.length] || 'none',
            playState: 'running',
          }));
        }
      }
      for (const item of list) {
        if (!item.name) continue;
        const kf = keyframes[item.name];
        if (!kf || !kf.length) continue;
        const frames = buildFrames(kf);
        if (!frames.length) continue;
        anims.push({ el, ...item, frames, order: order++, hasLayout: frames.some(f => Object.keys(f.decls).some(isLayoutProp)) });
      }
    }
    for (const c of el.children || []) if (c.type === 'tag') walk(c, el);
  };
  const root = (doc.children || []).find(n => n.type === 'tag');
  if (root) walk(root);
  return anims;
}


function buildSmilAnimation(node, parent, order) {
  const attrs = node.attribs || {};
  const property = attrs.attributename || attrs.attributeName;
  if (!property) return null;
  const rawValues = attrs.values ? attrs.values.split(';').map(v => v.trim()).filter(Boolean) : [attrs.from, attrs.to].filter(v => v != null);
  if (!rawValues.length) return null;
  const values = rawValues.length === 1 ? [rawValues[0], rawValues[0]] : rawValues;
  const rawTimes = attrs.keytimes ? attrs.keytimes.split(';').map(Number) : attrs.keyTimes?.split(';').map(Number);
  const frames = values.map((value, i) => ({
    offset: rawTimes?.[i] != null && Number.isFinite(rawTimes[i]) ? rawTimes[i] * 100 : i * 100 / (values.length - 1),
    decls: { [property]: value },
  }));
  const dur = parseTime(attrs.dur || '0s') || 0;
  const rep = attrs.repeatcount ?? attrs.repeatCount ?? '1';
  const iterations = /^(indefinite|infinite)$/i.test(rep) ? Infinity : Math.max(0, parseNumber(rep, 1));
  return {
    el: parent, name: null, duration: dur, delay: parseTime(attrs.begin || '0s') || 0,
    timing: 'linear', iterations, direction: 'normal', fill: /freeze/i.test(attrs.fill || '') ? 'forwards' : 'none',
    frames, order, hasLayout: false, smil: true,
  };
}

function buildFrames(kf) {
  const byOffset = new Map();
  for (const fr of kf) {
    const map = byOffset.get(fr.offset) || {};
    for (const [p, v] of fr.decls) map[p] = v;
    byOffset.set(fr.offset, map);
  }
  const offsets = [...byOffset.keys()].sort((a, b) => a - b);
  if (!offsets.includes(0)) { byOffset.set(0, { ...byOffset.get(offsets[0]) }); offsets.unshift(0); }
  if (!offsets.includes(100)) { byOffset.set(100, { ...byOffset.get(offsets[offsets.length - 1]) }); offsets.push(100); }
  return offsets.map(o => ({ offset: o, decls: byOffset.get(o) }));
}

export function totalDuration(anims) {
  let max = 0;
  let hasInfinite = false;
  for (const a of anims) {
    if (a.iterations === Infinity) { hasInfinite = true; max = Math.max(max, (a.delay || 0) + (a.duration || 0)); }
    else max = Math.max(max, (a.delay || 0) + (a.duration || 0) * Math.max(1, a.iterations));
  }
  if (anims.length && max === 0) max = 1;
  return { duration: hasInfinite ? Math.min(10, max || 1) : max, hasInfinite };
}

export function initOverrideState(anims) {
  return anims.map(a => ({ anim: a, base: { ...a.el.__s } }));
}

export function applyTime(state, t) {
  const overrides = new Map();
  let relayout = false;
  for (const a of state) {
    const anim = a.anim;
    const el = anim.el;
    const local = t - (anim.delay || 0);
    let progress;
    if (local < 0) {
      if (anim.fill === 'backwards' || anim.fill === 'both') progress = 0;
      else continue;
    } else if (!anim.duration || anim.duration <= 0) {
      progress = 1;
    } else {
      const rawIter = local / anim.duration;
      if (anim.iterations !== Infinity && rawIter >= anim.iterations) {
        if (anim.fill === 'forwards' || anim.fill === 'both' || anim.fill === 'auto') progress = 1;
        else continue;
      } else {
        const iter = Math.floor(rawIter);
        progress = rawIter - iter;
        if (anim.direction === 'reverse' || (anim.direction === 'alternate' && iter % 2 === 1) || (anim.direction === 'alternate-reverse' && iter % 2 === 0)) progress = 1 - progress;
      }
    }
    progress = Math.max(0, Math.min(1, progress));
    const eased = easingFunction(anim.timing)(progress);
    const values = sampleFrames(anim.frames, eased * 100, anim.el.__s);
    const el2 = el;
    let map = overrides.get(el2);
    if (!map) { map = {}; overrides.set(el2, map); }
    for (const [p, v] of Object.entries(values)) {
      map[p] = v;
      if (isLayoutProp(p)) relayout = true;
    }
  }
  return { overrides, relayout };
}

function sampleFrames(frames, offset, baseStyle) {
  let before = frames[0], after = frames[0];
  for (let i = 0; i < frames.length; i++) {
    if (frames[i].offset <= offset) before = frames[i];
    if (frames[i].offset >= offset) { after = frames[i]; break; }
  }
  if (before === after) return { ...before.decls };
  const span = after.offset - before.offset || 1;
  const t = Math.max(0, Math.min(1, (offset - before.offset) / span));
  const props = new Set([...Object.keys(before.decls), ...Object.keys(after.decls)]);
  const out = {};
  for (const p of props) {
    const va = before.decls[p] ?? after.decls[p];
    const vb = after.decls[p] ?? before.decls[p];
    out[p] = interpolateValue(p, va, vb, t);
  }
  return out;
}

export function computeSnapshot(anims, t) {
  const state = initOverrideState(anims);
  return applyTime(state, t);
}
