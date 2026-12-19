import { collectAnimations, totalDuration, initOverrideState, applyTime } from './timeline.js';
import { parseTransform } from '../paint/effects.js';

/**
 * Build a CSS-animated SVG from a static render result.
 * Samples transform/opacity/fill/stroke per animated element and emits @keyframes.
 */
export async function buildAnimatedSvg(result, opts = {}) {
  const { doc, sheets, width, height, idMap } = result;
  const anims = collectAnimations(doc, sheets?.keyframes || {}).filter(animation => !animation.smil);
  if (!anims.length) return result.svg;
  const { duration } = totalDuration(anims);
  const total = Math.max(0.1, (typeof opts.animate === 'object' && opts.animate.duration) || duration);
  const fps = Math.max(2, Math.min(60, (typeof opts.animate === 'object' && opts.animate.fps) || 20));
  const samples = Math.max(2, Math.min(60, Math.round(total * fps)));
  const state = initOverrideState(anims);
  const styles = [];
  const byEl = new Map();
  for (const a of anims) {
    let list = byEl.get(a.el);
    if (!list) { list = []; byEl.set(a.el, list); }
    list.push(a);
  }
  let idx = 0;
  for (const [el, list] of byEl) {
    const id = idMap?.get(el);
    if (!id) continue;
    const frames = [];
    const restore = [];
    const base = {};
    const props = ['transform', 'opacity', 'fill', 'stroke'];
    for (const p of props) base[p] = el.__s?.[p];
    // collect property set used by these animations
    const used = new Set();
    for (const a of list) for (const f of a.frames) for (const p of Object.keys(f.decls)) used.add(p);
    const animProps = ['transform', 'opacity', 'fill', 'stroke'].filter(p => used.has(p) || p === 'opacity');
    if (!animProps.length) continue;
    for (let i = 0; i <= samples; i++) {
      const t = total * i / samples;
      const { overrides } = applyTime(state, t);
      const map = overrides.get(el) || {};
      const frame = {};
      for (const p of animProps) {
        if (map[p] != null) frame[p] = map[p];
      }
      frames.push({ offset: i / samples * 100, props: frame });
    }
    if (!frames.length) continue;
    const name = `anim${idx++}`;
    let transformOrigin = '0 0';
    const kf = frames.map(fr => {
      const decls = [];
      for (const [p, val] of Object.entries(fr.props)) {
        if (p === 'transform') {
          const m = parseTransform(val, 0, 0);
          if (m) decls.push(`transform: ${m.replace('matrix(', 'matrix(')}`);
        } else decls.push(`${p}: ${val}`);
      }
      return `${fr.offset.toFixed(1)}%{${decls.join(';')}}`;
    }).join('');
    styles.push(`@keyframes ${name}{${kf}}`);
    const animList = list.map(a => `${name} ${a.duration}s ${a.timing} ${a.delay}s ${a.iterations === Infinity ? 'infinite' : a.iterations} ${a.direction} ${a.fill === 'none' ? 'both' : a.fill}`).join(',');
    let selector = `#${id}`;
    const needsChild = used.has('fill') || used.has('stroke');
    if (needsChild) styles.push(`${selector}{animation:${animList}}${selector} path{animation:${animList}}`);
    else styles.push(`${selector}{animation:${animList};transform-box:fill-box;transform-origin:${transformOrigin}}`);
  }
  if (!styles.length) return result.svg;
  const styleTag = `<style>${styles.join('')}</style>`;
  if (result.svg.includes('</defs>')) return result.svg.replace('</defs>', `</defs>${styleTag}`);
  return result.svg.replace(/(<svg[^>]*>)/, m => `${m}${styleTag}`);
}
