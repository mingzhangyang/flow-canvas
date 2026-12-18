// A signal can unlink waiting work. Once taken, only settlement frees Mermaid.
// FC4.2: background jobs (gallery thumbnails) start only when no foreground
// job (preview, export) is waiting, so the editor waits for at most the one
// thumbnail already running.
export function createRenderQueue() {
  const foreground = new Set<() => Promise<void>>();
  const background = new Set<() => Promise<void>>();
  let running = false;

  const next = () => foreground.values().next().value ?? background.values().next().value;

  async function drain() {
    if (running) return;
    running = true;
    for (let job = next(); job; job = next()) {
      foreground.delete(job);
      background.delete(job);
      await job();
    }
    running = false;
  }

  return <T extends string>(render: () => Promise<T | null>, signal?: AbortSignal, options: { background?: boolean } = {}) =>
    new Promise<T | null>((resolve, reject) => {
      if (signal?.aborted) return resolve(null);
      const pending = options.background ? background : foreground;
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
