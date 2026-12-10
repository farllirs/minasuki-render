import { parse } from 'parse5';
import { adapter } from 'parse5-htmlparser2-tree-adapter';
import domSerialize from 'dom-serializer';
import * as domutils from 'domutils';

export function parseHTML(html) {
  const doc = parse(String(html ?? ''), { treeAdapter: adapter, sourceCodeLocationInfo: false });
  return doc;
}

export function isTag(node) { return !!node && (node.type === 'tag' || node.type === 'script' || node.type === 'style' || node.type === 'root'); }
export function isElement(node) { return !!node && node.type === 'tag'; }
export function isText(node) { return !!node && node.type === 'text'; }

export function attr(el, name) {
  if (!el || !el.attribs) return undefined;
  return el.attribs[name];
}

export function setAttr(el, name, value) {
  if (!el.attribs) el.attribs = {};
  el.attribs[name] = String(value);
}

export function removeAttr(el, name) {
  if (el.attribs) delete el.attribs[name];
}

export function childNodes(el) { return el && el.children ? el.children : []; }

export function elementChildren(el) {
  return childNodes(el).filter(n => n.type === 'tag' || n.type === 'script' || n.type === 'style');
}

export function textOf(node) {
  if (!node) return '';
  if (node.type === 'text') return node.data ?? '';
  let out = '';
  for (const c of childNodes(node)) out += textOf(c);
  return out;
}

export function walk(node, fn, parent = null) {
  fn(node, parent);
  for (const c of childNodes(node)) walk(c, fn, node);
}

export function getDocumentElement(doc) {
  return childNodes(doc).find(n => n.type === 'tag' && n.name === 'html') || childNodes(doc).find(n => n.type === 'tag');
}

export function getHead(doc) {
  const html = getDocumentElement(doc);
  if (!html) return null;
  return elementChildren(html).find(n => n.name === 'head') || null;
}

export function getBody(doc) {
  const html = getDocumentElement(doc);
  if (!html) return null;
  return elementChildren(html).find(n => n.name === 'body') || null;
}

export function serialize(node) {
  return domSerialize(node, { encodeEntities: 'utf8', selfClosingTags: true, xmlMode: false });
}

/** Parse HTML fragment into nodes (used by innerHTML in the JS sandbox). */
export function parseFragment(html) {
  const doc = parseHTML(`<body>${html}</body>`);
  const body = getBody(doc);
  return body ? childNodes(body).map(n => { n.parent = null; return n; }) : [];
}

export function cloneNode(node, deep = true) {
  if (node.type === 'text') return { type: 'text', data: node.data, parent: null };
  const el = {
    type: node.type === 'root' ? 'tag' : node.type,
    name: node.name || 'div',
    attribs: { ...(node.attribs || {}) },
    children: [],
    parent: null,
  };
  if (deep) {
    for (const c of childNodes(node)) {
      const cc = cloneNode(c, true);
      cc.parent = el;
      el.children.push(cc);
    }
  }
  return el;
}

export function removeNode(node) {
  if (!node.parent) return;
  const arr = node.parent.children;
  const i = arr.indexOf(node);
  if (i >= 0) arr.splice(i, 1);
  node.parent = null;
}

export function appendChild(parent, node) {
  if (node.parent) removeNode(node);
  node.parent = parent;
  if (!parent.children) parent.children = [];
  parent.children.push(node);
}

export function insertBefore(parent, node, ref) {
  if (node.parent) removeNode(node);
  node.parent = parent;
  if (!parent.children) parent.children = [];
  const i = ref ? parent.children.indexOf(ref) : -1;
  if (i < 0) parent.children.push(node); else parent.children.splice(i, 0, node);
}

export { domutils };
