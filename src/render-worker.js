import { parentPort } from 'node:worker_threads';
import { render } from './index.js';

parentPort.on('message', async ({ id, html, options }) => {
  try {
    const output = await render(html, options);
    parentPort.postMessage({ id, output });
  } catch (error) {
    parentPort.postMessage({
      id,
      error: {
        message: error?.message || 'Error de render',
        name: error?.name,
        code: error?.code,
        deadline: !!error?.deadline,
      },
    });
  }
});

// Calentamiento: carga perezosa de fuentes/WASM fuera del primer timeout real.
render('<html><body style="font-family:Inter"><p>Warmup</p><strong>Bold</strong></body></html>', { width: 64, height: 32, warnings: () => {} })
  .catch(() => {})
  .finally(() => parentPort.postMessage({ ready: true }));
