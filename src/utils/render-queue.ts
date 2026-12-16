// A signal can unlink waiting work. Once taken, only settlement frees Mermaid.
export function createRenderQueue() {
  const pending = new Set<() => Promise<void>>();
  let running = false;

  async function drain() {
    if (running) return;
    running = true;
    for (const job of pending) {
      pending.delete(job);
      await job();
    }
    running = false;
  }

  return <T extends string>(render: () => Promise<T | null>, signal?: AbortSignal) =>
    new Promise<T | null>((resolve, reject) => {
      if (signal?.aborted) return resolve(null);
      const cancel = () => {
        pending.delete(job);
        resolve(null);
      };
      const job = async () => {
        signal?.removeEventListener('abort', cancel);
        try {
          resolve(await render());
        } catch (error) {
          reject(error);
        }
      };
      signal?.addEventListener('abort', cancel, { once: true });
      pending.add(job);
      void drain();
    });
}
