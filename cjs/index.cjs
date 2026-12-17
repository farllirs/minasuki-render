'use strict';

let modPromise;
function lib() {
  if (!modPromise) modPromise = import('../src/index.js');
  return modPromise;
}

const pendingFonts = [];

function registerFont(spec) {
  pendingFonts.push(spec);
  lib().then(m => m.registerFont(spec)).catch(() => {});
  return spec;
}

async function render(input, opts = {}) {
  const m = await lib();
  return m.render(input, opts);
}

async function renderFrames(input, opts = {}) {
  const m = await lib();
  return m.renderFrames(input, opts);
}

function createRenderer(defaults = {}) {
  return {
    render: (input, opts = {}) => render(input, { ...defaults, ...opts }),
    renderFrames: (input, opts = {}) => renderFrames(input, { ...defaults, ...opts }),
    registerFont,
    async close() {},
  };
}

async function serve(opts = {}) {
  const m = await lib();
  return m.serve(opts);
}

async function search(query, opts = {}) {
  const m = await lib();
  return m.search(query, opts);
}

module.exports = { render, renderFrames, createRenderer, registerFont, serve, search };
module.exports.default = module.exports;
