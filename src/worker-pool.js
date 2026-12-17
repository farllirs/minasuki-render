import { Worker } from 'node:worker_threads';
import { availableParallelism, cpus } from 'node:os';

/**
 * Pool de worker_threads para renders. Cada worker tiene su propio heap y su
 * propia instancia de WASM, de modo que el paralelismo es real y el hilo
 * principal del servidor queda libre.
 */
export function createRenderPool(size, opts = {}) {
  const count = Math.max(1, Math.floor(size || defaultPoolSize()));
  const maxQueue = opts.maxQueue ?? 64;
  const workerUrl = new URL('./render-worker.js', import.meta.url);
  const workers = new Set();
  const idle = [];
  const queue = [];
  const pending = new Map();
  let nextId = 0;
  let closed = false;

  const spawn = () => {
    const worker = new Worker(workerUrl);
    const slot = { worker, taskId: null };
    worker.on('message', msg => {
      if (msg.ready) {
        if (!slot.dead && !closed) { idle.push(slot); drain(); }
        return;
      }
      const task = pending.get(msg.id);
      if (!task) {
        // Respuesta tardía de una tarea cuyo timeout ya venció: el slot queda libre.
        if (slot.taskId === null && !slot.dead && !closed) { idle.push(slot); drain(); }
        return;
      }
      pending.delete(msg.id);
      slot.taskId = null;
      clearTimeout(task.timer);
      task.cleanup?.();
      if (msg.error) {
        const err = Object.assign(new Error(msg.error.message || 'Error de render'), {
          name: msg.error.name || 'Error',
          code: msg.error.code,
          deadline: msg.error.deadline,
        });
        if (msg.error.deadline) { err.name = 'AbortError'; err.code = 'ABORT_ERR'; }
        task.reject(err);
      } else {
        task.resolve(msg.output);
      }
      if (!closed) { idle.push(slot); drain(); }
    });
    worker.on('error', err => failSlot(slot, err));
    worker.on('exit', code => {
      if (slot.dead) return;
      failSlot(slot, new Error(`Worker terminado inesperadamente (código ${code})`));
    });
    workers.add(slot);
    return slot;
  };

  const failSlot = (slot, error) => {
    if (slot.dead) return;
    slot.dead = true;
    workers.delete(slot);
    const idx = idle.indexOf(slot);
    if (idx >= 0) idle.splice(idx, 1);
    if (slot.taskId != null) {
      const task = pending.get(slot.taskId);
      pending.delete(slot.taskId);
      if (task) { clearTimeout(task.timer); task.cleanup?.(); task.reject(error); }
      slot.taskId = null;
    }
    if (!closed) {
      // Repone el worker caído; entrará en la cola de libres al calentarse.
      spawn();
    }
  };

  const dispatch = (slot, task) => {
    slot.taskId = task.id;
    pending.set(task.id, task);
    if (task.timeoutMs > 0) {
      task.timer = setTimeout(() => {
        if (!pending.has(task.id)) return;
        pending.delete(task.id);
        slot.taskId = null;
        task.cleanup?.();
        task.reject(Object.assign(new Error('Tiempo de render agotado'), { status: 504, name: 'AbortError', code: 'ABORT_ERR', deadline: true }));
        // Un worker atascado (p. ej. script en bucle) se termina y se repone
        // para que no siga consumiendo CPU ni retenga la cola.
        slot.dead = true;
        workers.delete(slot);
        slot.worker.removeAllListeners();
        slot.worker.terminate().catch(() => {});
        if (!closed) spawn();
      }, task.timeoutMs);
      task.timer.unref?.();
    }
    slot.worker.postMessage({ id: task.id, html: task.html, options: task.options });
  };

  const drain = () => {
    while (!closed && idle.length && queue.length) {
      const slot = idle.pop();
      if (slot.dead) continue;
      const task = queue.shift();
      dispatch(slot, task);
    }
  };

  for (let i = 0; i < count; i++) spawn();

  return {
    size: count,
    render(html, options = {}, meta = {}) {
      if (closed) return Promise.reject(new Error('El pool está cerrado'));
      if (queue.length >= maxQueue) {
        return Promise.reject(Object.assign(new Error('Cola del pool llena'), { status: 503 }));
      }
      return new Promise((resolve, reject) => {
        const task = {
          id: ++nextId, html, options, resolve, reject,
          timeoutMs: Number(meta.timeoutMs ?? options.timeoutMs) || 0,
          timer: null,
          cleanup: typeof meta.onCancel === 'function' ? () => meta.onCancel() : null,
        };
        queue.push(task);
        drain();
      });
    },
    async close() {
      closed = true;
      for (const task of queue.splice(0)) task.reject(new Error('El pool está cerrado'));
      for (const task of pending.values()) { clearTimeout(task.timer); task.reject(new Error('El pool está cerrado')); }
      pending.clear();
      await Promise.all([...workers].map(slot => {
        slot.dead = true;
        return slot.worker.terminate().catch(() => {});
      }));
      workers.clear();
      idle.length = 0;
    },
  };
}

export function defaultPoolSize() {
  const cores = (() => {
    try { const n = availableParallelism?.(); if (n) return n; } catch { /* */ }
    return cpus().length || 1;
  })();
  return Math.max(1, cores - 1);
}
