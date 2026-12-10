import { getQuickJS } from 'quickjs-emscripten';
import { MINI_DOM } from './mini-dom.js';
import { walk, attr, textOf } from '../dom.js';

let quickjsPromise = null;
function getQuickJSInstance() {
  if (!quickjsPromise) quickjsPromise = getQuickJS();
  return quickjsPromise;
}

export async function runScripts(doc, opts = {}) {
  const warnings = opts.warnings || (() => {});
  const scripts = [];
  walk(doc, node => {
    if ((node.type === 'tag' || node.type === 'script') && node.name === 'script') {
      const type = (attr(node, 'type') || '').toLowerCase();
      if (type && !/javascript|ecmascript|module|^$/.test(type)) return;
      if (type === 'module') { warnings({ code: 'js-module', message: '<script type="module"> no soportado' }); return; }
      const src = attr(node, 'src');
      const code = src ? null : textOf(node);
      if (code == null && !src) return;
      scripts.push({ code, src });
    }
  });
  if (!scripts.length) return doc;

  const resolved = [];
  for (const s of scripts) {
    if (s.code != null) { resolved.push(s.code); continue; }
    try {
      const res = await opts.net?.fetch(s.src);
      if (!res || res.status >= 400) { warnings({ code: 'js-src', message: `No se pudo cargar ${s.src}` }); continue; }
      resolved.push(res.text);
    } catch (e) {
      warnings({ code: 'js-src', message: `No se pudo cargar ${s.src}: ${e.message}` });
    }
  }
  if (!resolved.length) return doc;

  const QuickJS = await getQuickJSInstance();
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit((opts.js && opts.js.memoryMb ? opts.js.memoryMb : 32) * 1024 * 1024);
  runtime.setMaxStackSize(1024 * 1024);
  const deadline = Date.now() + (opts.js && opts.js.timeoutMs ? opts.js.timeoutMs : 1000);
  runtime.setInterruptHandler(() => Date.now() > deadline);
  const ctx = runtime.newContext();

  const evalCode = (code, name = 'script.js') => {
    const res = ctx.evalCode(code, name);
    if (res.error) {
      let msg = 'error desconocido';
      try { msg = ctx.dump(res.error); } catch { /* */ }
      res.error.dispose();
      if (msg && typeof msg === 'object') msg = msg.message || JSON.stringify(msg);
      throw new Error(String(msg));
    }
    return res.value;
  };

  const evalSimple = (code, name) => {
    const h = evalCode(code, name);
    try { h.dispose?.(); } catch { /* */ }
  };
  try {
    const input = serializeDoc(doc);
    evalSimple(`const __INPUT=${JSON.stringify(input)};`, 'input.js');
    evalSimple(MINI_DOM, 'mini-dom.js');
    evalSimple('__build(__INPUT);', 'build.js');
    for (let i = 0; i < resolved.length; i++) evalSimple(`__run(${JSON.stringify(resolved[i])});`, `inline-${i}.js`);
    evalSimple('__doc.dispatchEvent({type:"DOMContentLoaded"});', 'dcl.js');
    evalSimple('__flush();', 'timers.js');
    evalSimple('__doc.dispatchEvent({type:"load"});', 'load.js');
    const outHandle = evalCode('__dumpJson();', 'dump.js');
    const jsonText = ctx.getString(outHandle);
    outHandle.dispose();
    const logsHandle = evalCode('__logsJson();', 'logs.js');
    const logs = JSON.parse(ctx.getString(logsHandle) || '[]');
    logsHandle.dispose();
    for (const line of logs) warnings({ code: 'js-console', message: line });
    const data = JSON.parse(jsonText);
    rebuildDoc(doc, data);
  } catch (e) {
    warnings({ code: 'js', message: `JS falló: ${e.message}` });
  } finally {
    try {
      ctx.dispose();
      runtime.dispose();
    } catch { /* */ }
  }
  return doc;
}

function serializeDoc(doc) {
  const root = (doc.children || []).find(n => n.type === 'tag' && n.name === 'html') || (doc.children || []).find(n => n.type === 'tag');
  return toJson(root);
}

function toJson(node) {
  if (!node) return null;
  if (node.type === 'text') return { type: 'text', text: node.data || '' };
  const type = node.type === 'style' || node.type === 'script' ? node.type : 'tag';
  return {
    type,
    name: node.name || 'div',
    attrs: { ...(node.attribs || {}) },
    children: (node.children || []).filter(n => ['tag', 'text', 'style', 'script'].includes(n.type)).map(toJson).filter(Boolean),
  };
}

function fromJson(j, parent = null) {
  if (!j) return null;
  if (j.type === 'text') return { type: 'text', data: j.text || '', parent };
  const el = {
    type: j.type === 'style' || j.type === 'script' ? j.type : 'tag',
    name: j.name || 'div',
    attribs: { ...(j.attrs || {}) },
    children: [],
    parent,
  };
  if (process.env.MINASUKI_DEBUG && (j.name === 'style' || j.name === 'head')) console.log('FROMJSON', j.name, 'type', j.type);
  for (const c of j.children || []) {
    const cc = fromJson(c, el);
    if (cc) el.children.push(cc);
  }
  return el;
}

function rebuildDoc(doc, json) {
  const newRoot = fromJson(json, doc);
  if (!newRoot) return;
  newRoot.parent = doc;
  doc.children = [newRoot];
}
