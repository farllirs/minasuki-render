import { buildBoxTree, reparentAbsolute } from '../layout/boxes.js';
import { layoutDocument, prepareContext } from '../layout/index.js';
import { createPaintContext, buildScene, sceneToSvg } from '../paint/scene.js';
import { svgToRGBA } from '../raster/resvg.js';
import { collectAnimations, totalDuration, initOverrideState, applyTime } from './timeline.js';

export async function renderAnimatedFrames(result, input, opts = {}) {
  const { doc, sheets, fonts: fm, net, warnings, root, resolveImage } = result;
  const animate = typeof opts.animate === 'object' ? opts.animate : {};
  const anims = collectAnimations(doc, sheets?.keyframes || {});

  const baseWidth = result.width;
  const baseHeight = result.height;
  const scale = opts.scale ?? 1;

  if (!anims.length) {
    const { data, width, height } = await svgToRGBA(result.svg, baseWidth, baseHeight, scale);
    return { frames: [data], width, height, fps: animate.fps || 20, durationMs: 0, delays: [1000] };
  }

  const { duration } = totalDuration(anims);
  const total = Math.max(0.1, animate.duration ?? duration);
  const fps = Math.max(1, Math.min(60, animate.fps ?? 20));
  const count = Math.max(1, Math.min(300, Math.ceil(total * fps)));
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
    const t = i / fps;
    const { overrides, relayout } = applyTime(state, t);
    const restore = [];
    for (const [el, map] of overrides) {
      const orig = {};
      for (const [p, v] of Object.entries(map)) {
        orig[p] = el.__s[p];
        el.__s[p] = v;
      }
      restore.push([el, orig]);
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
      const rgba = await svgToRGBA(svg, layout.width, layout.height, scale);
      outW = rgba.width; outH = rgba.height;
      frames.push(rgba.data);
    } finally {
      for (const [el, orig] of restore) for (const [p, v] of Object.entries(orig)) {
        if (v === undefined) delete el.__s[p]; else el.__s[p] = v;
      }
    }
  }

  return { frames, width: outW, height: outH, fps, durationMs: Math.round(count / fps * 1000), delays };
}
