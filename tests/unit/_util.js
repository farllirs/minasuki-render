import { renderDocument } from '../../src/pipeline.js';

export async function layoutOf(html, opts = {}) {
  return renderDocument(html, { width: 400, height: 'auto', ...opts });
}

export function findBox(root, pred) {
  if (!root) return null;
  if (pred(root)) return root;
  for (const c of root.children || []) {
    const r = findBox(c, pred);
    if (r) return r;
  }
  return null;
}

export function boxById(root, id) {
  return findBox(root, b => b.el && b.el.name && b.el.attribs && b.el.attribs.id === id);
}

export function page(body, head = '') {
  return `<!doctype html><html><head><style>html,body{margin:0;padding:0}${head}</style></head><body>${body}</body></html>`;
}

export function near(actual, expected, tol = 1) {
  return Math.abs(actual - expected) <= tol;
}
