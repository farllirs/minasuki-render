import { Worker } from 'node:worker_threads';
import { cpus, availableParallelism } from 'node:os';

/**
 * Reparte renders entre varios worker_threads. Cada worker tiene su propio
 * heap y su propia instancia de WASM, así que el paralelismo es real.
 * En Android/Termux os.cpus() suele devolver []: availableParallelism() sí
 * informa los núcleos reales.
 */
export function createRenderPool(size = Math.max(1, (availableParallelism?.() ?? cpus().length) - 1)) {
  const workers = [];
  const idle = [];
  const queue = [];
  const pending = new Map();
  let nextId = 0;
  let closed = false;

  const spawn = () => {
    const worker = new Worker(new URL('./render-worker.mjs', import.meta.url));
    worker.on('message', ({ id, output, error }) => {
      const task = pending.get(id);
      pending.delete(id);
      if (!task) return;
      if (error) task.reject(new Error(error));
      else task.resolve(output);
      idle.push(worker);
      drain();
    });
    worker.on('error', error => {
      for (const task of pending.values()) task.reject(error);
      pending.clear();
    });
    workers.push(worker);
    return worker;
  };

  const drain = () => {
    while (idle.length && queue.length) {
      const worker = idle.pop();
      const task = queue.shift();
      pending.set(task.id, task);
      worker.postMessage({ id: task.id, html: task.html, options: task.options });
    }
  };

  for (let i = 0; i < size; i++) idle.push(spawn());

  return {
    size,
    render(html, options = {}) {
      if (closed) return Promise.reject(new Error('El pool está cerrado'));
      return new Promise((resolve, reject) => {
        queue.push({ id: ++nextId, html, options, resolve, reject });
        drain();
      });
    },
    async close() {
      closed = true;
      await Promise.all(workers.map(worker => worker.terminate()));
      workers.length = 0;
      idle.length = 0;
    },
  };
}
