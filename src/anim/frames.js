import { buildBoxTree, reparentAbsolute } from '../layout/boxes.js';
import { layoutDocument, prepareContext } from '../layout/index.js';
import { createPaintContext, buildScene, sceneToSvg } from '../paint/scene.js';
import { svgToRGBA } from '../raster/resvg.js';
import { collectAnimations, totalDuration, initOverrideState, applyTime } from './timeline.js';

export async function renderAnimatedFrames(result, input, opts = {}) {
  const { doc, sheets, fonts: fm, net, warnings, root, resolveImage } = result;
  opts = { ...opts, deadline: opts.deadline ?? result.deadline };
  const animate = typeof opts.animate === 'object' ? opts.animate : {};
  const anims = collectAnimations(doc, sheets?.keyframes || {});

  const baseWidth = result.width;
  const baseHeight = result.height;
  const scale = opts.scale ?? result.scale ?? 1;

  throwIfAborted(opts);
  if (!anims.length) {
    const { data, width, height } = await svgToRGBA(result.svg, baseWidth, baseHeight, scale);
    throwIfAborted(opts);
    return { frames: [data], width, height, fps: animate.fps || 20, durationMs: 0, delays: [1000] };
  }

  const { duration } = totalDuration(anims);
  const total = Math.max(0.1, animate.duration ?? duration);
  const fps = Math.max(1, Math.min(60, animate.fps ?? 20));
  const count = Math.max(1, Math.ceil(total * fps));
  const maxFrames = opts.maxFrames ?? 300;
  if (count > maxFrames) throw new RangeError(`La animación solicita ${count} frames; el límite es ${maxFrames}`);
  const delays = new Array(count).fill(Math.round(1000 / fps));
  const state = initOverrideState(anims);
  const frames = [];
  const idMap = result.idMap || new WeakMap();
  const nodeCounter = { n: 0 };
  let outW = Math.round(baseWidth * scale), outH = Math.round(baseHeight * scale);

  // Si ninguna animación toca propiedades de layout, el árbol de cajas y el
  // layout se calculan una vez y se reutilizan; solo se repinta cada frame.
  const needsLayout = anims.some(a => a.hasLayout);
  let cachedRoot = null;
  let cachedLayout = null;

  for (let i = 0; i < count; i++) {
    throwIfAborted(opts);
    const t = i / fps;
    const { overrides, relayout } = applyTime(state, t);
    const restore = [];
    for (const [el, map] of overrides) {
      const orig = {};
      const origAnimOverrides = el.__animOverrides;
      el.__animOverrides = { ...(origAnimOverrides || {}), ...map };
      for (const [p, v] of Object.entries(map)) {
        orig[p] = el.__s[p];
        el.__s[p] = v;
      }
      restore.push([el, orig, origAnimOverrides]);
    }
    try {
      let rroot = cachedRoot;
      let layout = cachedLayout;
      if (!rroot || needsLayout || relayout) {
        rroot = buildBoxTree(doc, { width: baseWidth });
        reparentAbsolute(rroot, baseWidth);
        const ctx = prepareContext(rroot, {
          width: baseWidth, height: baseHeight, fm, warnings, resolveImage, doc, opts,
          useTwemoji: !!opts.emoji,
        });
        layout = layoutDocument(rroot, { width: baseWidth, height: baseHeight }, fm, ctx);
        if (!needsLayout && !relayout) { cachedRoot = rroot; cachedLayout = layout; }
      }
      const paintCtx = createPaintContext({ fm, warnings, resolveImage, width: layout.width, height: layout.height, opts });
      paintCtx.nextNodeId = box => {
        if (box.el) {
          if (idMap.has(box.el)) return idMap.get(box.el);
          const id = `n${nodeCounter.n++}`;
          idMap.set(box.el, id);
          return id;
        }
        return `n${nodeCounter.n++}`;
      };
      const scene = buildScene(rroot, layout.width, layout.height, paintCtx);
      if (result.canvasBackground) scene.nodes.unshift({ tag: 'rect', attrs: { x: 0, y: 0, width: layout.width, height: layout.height, fill: result.canvasBackground } });
      const svg = sceneToSvg(scene);
      const framePixels = Math.round(layout.width * scale) * Math.round(layout.height * scale);
      if (opts.maxPixels != null && framePixels > Number(opts.maxPixels)) {
        throw new RangeError(`El frame requiere ${framePixels} píxeles; el límite es ${opts.maxPixels}`);
      }
      const rgba = await svgToRGBA(svg, layout.width, layout.height, scale);
      outW = rgba.width; outH = rgba.height;
      frames.push(rgba.data);
      throwIfAborted(opts);
    } finally {
      for (const [el, orig, origAnimOverrides] of restore) {
        for (const [p, v] of Object.entries(orig)) {
          if (v === undefined) delete el.__s[p]; else el.__s[p] = v;
        }
        if (origAnimOverrides === undefined) delete el.__animOverrides;
        else el.__animOverrides = origAnimOverrides;
      }
    }
  }

  return { frames, width: outW, height: outH, fps, durationMs: Math.round(count / fps * 1000), delays };
}

function throwIfAborted(opts = {}) {
  if (!opts.signal?.aborted && !(opts.deadline && Date.now() >= opts.deadline)) return;
  const error = new Error('Render cancelado');
  error.name = 'AbortError';
  error.code = 'ABORT_ERR';
  error.deadline = true;
  throw error;
}
