'use strict';

let modPromise;
function lib() {
  if (!modPromise) modPromise = import('../src/index.js');
  return modPromise;
}

const pendingFonts = [];

function registerFont(spec) {
  const task = lib().then(m => m.registerFont(spec)).then(() => null, error => ({ error }));
  pendingFonts.push(task);
  return spec;
}

async function flushFonts() {
  const results = await Promise.all(pendingFonts.splice(0));
  const failed = results.find(result => result?.error);
  if (failed) throw failed.error;
}

async function render(input, opts = {}) {
  await flushFonts();
  const m = await lib();
  return m.render(input, opts);
}

async function renderFrames(input, opts = {}) {
  await flushFonts();
  const m = await lib();
  return m.renderFrames(input, opts);
}

async function renderDetailed(input, opts = {}) {
  await flushFonts();
  const m = await lib();
  return m.renderDetailed(input, opts);
}

async function renderAnimation(input, opts = {}) {
  await flushFonts();
  const m = await lib();
  return m.renderAnimation(input, opts);
}

function createRenderer(defaults = {}) {
  return {
    render: (input, opts = {}) => render(input, { ...defaults, ...opts }),
    renderFrames: (input, opts = {}) => renderFrames(input, { ...defaults, ...opts }),
    renderDetailed: (input, opts = {}) => renderDetailed(input, { ...defaults, ...opts }),
    renderAnimation: (input, opts = {}) => renderAnimation(input, { ...defaults, ...opts, format: opts.format ?? defaults.format ?? 'gif' }),
    registerFont,
    async close() {},
  };
}

async function serve(opts = {}) {
  await flushFonts();
  const m = await lib();
  return m.serve(opts);
}

async function search(query, opts = {}) {
  const m = await lib();
  return m.search(query, opts);
}

async function renderDocument(input, opts = {}, hooks = {}) {
  await flushFonts();
  const m = await lib();
  return m.renderDocument(input, opts, hooks);
}

function createRenderPool(...args) {
  return lib().then(m => m.createRenderPool(...args));
}

function defaultPoolSize() {
  const os = require('node:os');
  let cores = 0;
  try { cores = os.availableParallelism?.() || 0; } catch { /* fallback */ }
  if (!cores) cores = os.cpus().length || 1;
  return Math.max(1, cores - 1);
}

const api = { render, renderFrames, renderDetailed, renderAnimation, createRenderer, registerFont, serve, search, renderDocument, createRenderPool, defaultPoolSize };
module.exports = api;
module.exports.default = api;
