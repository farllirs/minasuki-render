import { parentPort } from 'node:worker_threads';
import { render } from '../../src/index.js';

parentPort.on('message', async ({ id, html, options }) => {
  try {
    const output = await render(html, options);
    parentPort.postMessage({ id, output });
  } catch (error) {
    parentPort.postMessage({ id, error: error.message });
  }
});
