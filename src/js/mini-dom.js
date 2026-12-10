// Source of the mini DOM that runs *inside* QuickJS. Kept as a string so the
// sandbox has no host<->guest object bridges.
export const MINI_DOM = String.raw`
const __logs = [];
let __timers = [];
let __timerId = 1;
let __now = 0;

class ClassList {
  constructor(el) { this.el = el; }
  _get() { return (this.el.getAttribute('class') || '').split(/\s+/).filter(Boolean); }
  _set(a) { this.el.setAttribute('class', a.join(' ')); }
  add(...n) { const a = this._get(); for (const x of n) if (!a.includes(x)) a.push(x); this._set(a); }
  remove(...n) { this._set(this._get().filter(x => !n.includes(x))); }
  contains(n) { return this._get().includes(n); }
  toggle(n, force) {
    const has = this.contains(n);
    const want = force === undefined ? !has : !!force;
    if (want) this.add(n); else this.remove(n);
    return want;
  }
  get length() { return this._get().length; }
  item(i) { return this._get()[i] || null; }
}

function parseStyleText(t) {
  const o = {};
  for (const p of String(t || '').split(';')) {
    const i = p.indexOf(':');
    if (i < 0) continue;
    const k = p.slice(0, i).trim();
    const v = p.slice(i + 1).trim();
    if (k) o[k] = v;
  }
  return o;
}
function styleToText(o) { return Object.entries(o).map(([k, v]) => k + ':' + v).join(';'); }

class Style {
  constructor(el) {
    this.el = el;
    return new Proxy(this, {
      get(t, p) {
        if (p === 'cssText') return t.el.getAttribute('style') || '';
        if (p === 'setProperty') return (k, v) => t._set(k, v);
        if (p === 'getPropertyValue') return k => t._get(k);
        if (p === 'removeProperty') return k => t._remove(k);
        if (typeof p === 'symbol') return undefined;
        return t._get(p);
      },
      set(t, p, v) {
        if (p === 'cssText') { t.el.setAttribute('style', String(v)); return true; }
        if (p === 'setProperty') return true;
        t._set(p, v);
        return true;
      },
    });
  }
  _map() { return parseStyleText(this.el.getAttribute('style')); }
  _get(p) { const m = this._map(); return m[String(p).replace(/[A-Z]/g, c => '-' + c.toLowerCase())] || ''; }
  _set(p, v) {
    const m = this._map();
    const k = String(p).replace(/[A-Z]/g, c => '-' + c.toLowerCase());
    if (v == null || v === '') delete m[k]; else m[k] = String(v);
    this.el.setAttribute('style', styleToText(m));
  }
  _remove(p) { const m = this._map(); delete m[p]; this.el.setAttribute('style', styleToText(m)); }
}

class Node {
  constructor(type, name) {
    this.nodeType = type;
    this.tagName = name ? String(name).toUpperCase() : undefined;
    this._name = name ? String(name).toLowerCase() : undefined;
    this.childNodes = [];
    this.parentNode = null;
    this.attributes = {};
    this._text = '';
    this._listeners = {};
  }
  get children() { return this.childNodes.filter(n => n.nodeType === 1); }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get nextSibling() { if (!this.parentNode) return null; const a = this.parentNode.childNodes; return a[a.indexOf(this) + 1] || null; }
  get previousSibling() { if (!this.parentNode) return null; const a = this.parentNode.childNodes; return a[a.indexOf(this) - 1] || null; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get id() { return this.getAttribute('id') || ''; }
  set id(v) { this.setAttribute('id', v); }
  get className() { return this.getAttribute('class') || ''; }
  set className(v) { this.setAttribute('class', v); }
  get classList() { return new ClassList(this); }
  get style() { return new Style(this); }
  get dataset() {
    const el = this;
    return new Proxy({}, {
      get(t, p) { return el.getAttribute('data-' + String(p).replace(/[A-Z]/g, c => '-' + c.toLowerCase())) || undefined; },
      set(t, p, v) { el.setAttribute('data-' + String(p).replace(/[A-Z]/g, c => '-' + c.toLowerCase()), v); return true; },
    });
  }
  getAttribute(n) { n = String(n).toLowerCase(); return Object.prototype.hasOwnProperty.call(this.attributes, n) ? this.attributes[n] : null; }
  setAttribute(n, v) { this.attributes[String(n).toLowerCase()] = String(v); }
  removeAttribute(n) { delete this.attributes[String(n).toLowerCase()]; }
  hasAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attributes, String(n).toLowerCase()); }
  appendChild(c) {
    if (c.parentNode) c.parentNode.removeChild(c);
    c.parentNode = this;
    this.childNodes.push(c);
    return c;
  }
  insertBefore(c, ref) {
    if (!ref) return this.appendChild(c);
    if (c.parentNode) c.parentNode.removeChild(c);
    const i = this.childNodes.indexOf(ref);
    c.parentNode = this;
    if (i < 0) this.childNodes.push(c); else this.childNodes.splice(i, 0, c);
    return c;
  }
  removeChild(c) {
    const i = this.childNodes.indexOf(c);
    if (i >= 0) this.childNodes.splice(i, 1);
    c.parentNode = null;
    return c;
  }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  replaceChild(n, old) { this.insertBefore(n, old); this.removeChild(old); return old; }
  cloneNode(deep) {
    const n = this.nodeType === 3 ? new Text(this._text) : new Element(this._name);
    if (this.nodeType === 1) n.attributes = Object.assign({}, this.attributes);
    if (deep) for (const c of this.childNodes) n.appendChild(c.cloneNode(true));
    return n;
  }
  get textContent() {
    if (this.nodeType === 3) return this._text;
    return this.childNodes.map(c => c.textContent).join('');
  }
  set textContent(v) {
    this.childNodes = [];
    if (v !== '' && v != null) this.appendChild(new Text(String(v)));
  }
  get innerText() { return this.textContent; }
  set innerText(v) { this.textContent = v; }
  get innerHTML() { return this.childNodes.map(c => c.outerHTML || c.textContent).join(''); }
  set innerHTML(v) { this.childNodes = []; for (const n of parseHTML(String(v))) this.appendChild(n); }
  get outerHTML() {
    if (this.nodeType === 3) return this._text;
    const attrs = Object.entries(this.attributes).map(([k, v]) => ' ' + k + '="' + String(v).replace(/"/g, '&quot;') + '"').join('');
    return '<' + this._name + attrs + '>' + this.innerHTML + '</' + this._name + '>';
  }
  addEventListener(type, fn) { (this._listeners[type] || (this._listeners[type] = [])).push(fn); }
  removeEventListener(type, fn) { const a = this._listeners[type] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
  dispatchEvent(ev) {
    if (typeof ev === 'string') ev = { type: ev };
    ev.target = ev.target || this;
    const a = this._listeners[ev.type] || [];
    for (const fn of a) { try { fn.call(this, ev); } catch (e) { __logs.push('event error: ' + e.message); } }
    return true;
  }
  getBoundingClientRect() { return { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }; }
  getClientRects() { return []; }
  querySelector(s) { return queryAll(this, s)[0] || null; }
  querySelectorAll(s) { return queryAll(this, s); }
  getElementsByTagName(t) { return queryAll(this, t); }
  getElementsByClassName(c) { return queryAll(this, '.' + c); }
}

class Text extends Node {
  constructor(t) { super(3); this._text = String(t); this.nodeValue = this._text; this.data = this._text; }
  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v); }
  get nodeValue() { return this._text; }
  set nodeValue(v) { this._text = String(v); }
  get outerHTML() { return this._text; }
}

class Element extends Node {
  constructor(name) { super(1, name); }
  get offsetWidth() { return 0; }
  get offsetHeight() { return 0; }
  get clientWidth() { return 0; }
  get clientHeight() { return 0; }
  focus() {}
  blur() {}
  click() { this.dispatchEvent({ type: 'click' }); }
}

function queryAll(root, selector) {
  const out = [];
  const parts = String(selector || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return out;
  const matchOne = (el, sel) => {
    if (!el || el.nodeType !== 1) return false;
    if (sel === '*') return true;
    const m = /^(?:([\w-]+)|(\*))?(?:#([\w-]+))?((?:\.[\w-]+)*)(?:\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\])?$/.exec(sel);
    if (!m) return false;
    if (m[1] && el._name !== m[1].toLowerCase()) return false;
    if (m[3] && el.getAttribute('id') !== m[3]) return false;
    if (m[4]) for (const cls of m[4].split('.').filter(Boolean)) if (!new ClassList(el).contains(cls)) return false;
    if (m[5]) { if (el.getAttribute(m[5]) == null) return false; if (m[6] != null && el.getAttribute(m[5]) !== m[6]) return false; }
    return true;
  };
  const walk = (node, idx) => {
    for (const c of node.childNodes) {
      if (c.nodeType !== 1) continue;
      if (idx === parts.length - 1) {
        if (matchOne(c, parts[idx])) out.push(c);
        walk(c, idx);
      } else if (matchOne(c, parts[idx])) {
        walk(c, idx + 1);
      } else {
        walk(c, idx);
      }
    }
  };
  walk(root, 0);
  return out;
}

function parseHTML(html) {
  const nodes = [];
  const stack = [];
  const re = /<\/?([a-zA-Z][\w-]*)((?:\s+[\w-]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[3] != null) {
      const t = m[3];
      if (t.trim() || t.includes(' ')) nodes.push(new Text(t));
      continue;
    }
    const name = m[1].toLowerCase();
    if (m[0][1] === '/') { stack.pop(); continue; }
    const el = new Element(name);
    const attrRe = /([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let am;
    while ((am = attrRe.exec(m[2] || ''))) el.setAttribute(am[1], am[2] ?? am[3] ?? am[4] ?? true);
    const parent = stack.length ? stack[stack.length - 1] : null;
    if (parent) parent.appendChild(el);
    nodes.push(el);
    const selfClose = /\/>$/.test(m[0]);
    if (!selfClose && !/^(img|br|hr|input|meta|link|source)$/.test(name)) stack.push(el);
  }
  return nodes;
}

class Document extends Node {
  constructor() { super(9); this.documentElement = new Element('html'); this.appendChild(this.documentElement); this.head = new Element('head'); this.body = new Element('body'); this.documentElement.appendChild(this.head); this.documentElement.appendChild(this.body); }
  getElementById(id) { return queryAll(this, '#' + id)[0] || null; }
  createElement(n) { return new Element(n); }
  createTextNode(t) { return new Text(t); }
  createDocumentFragment() { return new Element('fragment'); }
  getElementsByTagName(t) { return queryAll(this, t); }
  getElementsByClassName(c) { return queryAll(this, '.' + c); }
}

function build(input) {
  const doc = new Document();
  doc.documentElement = fromJson(input);
  doc.documentElement.parentNode = doc;
  doc.childNodes = [doc.documentElement];
  doc.body = queryAll(doc.documentElement, 'body')[0] || doc.body;
  doc.head = queryAll(doc.documentElement, 'head')[0] || doc.head;
  return doc;
}
function fromJson(j) {
  if (j.type === 'text') return new Text(j.text || '');
  const el = new Element(j.name || 'div');
  el.attributes = Object.assign({}, j.attrs || {});
  for (const c of j.children || []) el.appendChild(fromJson(c));
  return el;
}
function toJson(n) {
  if (n.nodeType === 3) return { type: 'text', text: n._text };
  const kind = n._name === 'style' || n._name === 'script' ? n._name : 'tag';
  return { type: kind, name: n._name, attrs: Object.assign({}, n.attributes), children: n.childNodes.map(toJson) };
}

function __build(input) {
  __doc = build(input);
  globalThis.document = __doc;
  window.document = __doc;
  return true;
}
function __run(code) {
  try { (0, eval)(code); } catch (e) { __logs.push('script error: ' + (e && e.message ? e.message : String(e))); }
}
function __flush() {
  const MAX = 10000; let steps = 0;
  while (__timers.length && steps < MAX) {
    __timers.sort((a, b) => a.time - b.time);
    const t = __timers.shift();
    __now = t.time; steps++;
    if (t.interval) t.time += t.interval;
    try { t.fn(); } catch (e) { __logs.push('timer error: ' + e.message); }
    if (__now > 5000) break;
  }
}
function __dumpJson() { return JSON.stringify(toJson(__doc.documentElement)); }
function __logsJson() { return JSON.stringify(__logs); }

const window = globalThis;
window.window = window;
window.console = { log: (...a) => __logs.push(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')), error: (...a) => __logs.push('error: ' + a.map(String).join(' ')), warn: (...a) => __logs.push('warn: ' + a.map(String).join(' ')) };
window.navigator = { userAgent: 'minasuki-render' };
window.setTimeout = (fn, ms) => { const id = __timerId++; __timers.push({ id, fn, time: __now + (ms || 0) }); return id; };
window.setInterval = (fn, ms) => { const id = __timerId++; __timers.push({ id, fn, time: __now + (ms || 0), interval: ms || 1 }); return id; };
window.clearTimeout = id => { __timers = __timers.filter(t => t.id !== id); };
window.clearInterval = window.clearTimeout;
window.requestAnimationFrame = fn => window.setTimeout(() => fn(__now), 16);
window.getComputedStyle = el => el.style;
window.addEventListener = (t, fn) => __doc.addEventListener(t, fn);
window.dispatchEvent = ev => __doc.dispatchEvent(ev);
window.innerWidth = 800;
window.innerHeight = 600;
globalThis.window = window;
`;
