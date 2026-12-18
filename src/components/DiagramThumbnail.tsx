import { useEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { chartGround, normalizeRenderConfig } from '../config/mermaid-config';
import { svgBlob } from '../utils/diagram-export';
import { thumbnailKey, thumbnailService, type Thumbnail, type ThumbnailSource } from '../utils/thumbnails';

// FC4.2: a gallery card's rendered preview. Rendered only while the card is
// near the viewport, through the shared thumbnail service (FC1.3 path, behind
// the editor's renders). The image is an inert <img> of the validated SVG, on
// the theme's ground, like the preview. Decorative: the card title names it.
export function DiagramThumbnail({ source }: { source: ThumbnailSource | null }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [isNear, setIsNear] = useState(false);
  const [result, setResult] = useState<{ key: string; value: Thumbnail } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const key = source ? thumbnailKey(source) : null;
  const current = result && result.key === key ? result.value : null;

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    if (typeof IntersectionObserver === 'undefined') {
      setIsNear(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      setIsNear(entries.some((entry) => entry.isIntersecting));
    }, { rootMargin: '200px 0px' });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!source || !key || !isNear || current) return;
    const controller = new AbortController();
    void thumbnailService().request(source, controller.signal).then((value) => {
      if (value && !controller.signal.aborted) setResult({ key, value });
    });
    return () => controller.abort();
    // `source` is identified by `key`.
  }, [key, isNear, current]);

  const svg = current?.ok ? current.svg : null;
  useEffect(() => {
    if (!svg) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(svgBlob(svg));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [svg]);

  const theme = current?.ok ? current.theme : normalizeRenderConfig(source?.config).theme;
  const state = !source ? 'unavailable' : !current ? 'pending' : current.ok ? (url ? 'ready' : 'pending') : 'failed';

  return (
    <div
      ref={frameRef}
      data-thumbnail={state}
      className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border/60"
      style={{ backgroundColor: state === 'ready' || state === 'pending' ? chartGround(theme) : undefined }}
    >
      {state === 'ready' ? (
        <img src={url!} alt="" draggable={false} className="fc-thumb-in absolute inset-0 h-full w-full object-contain p-3" />
      ) : state === 'pending' ? (
        <div aria-hidden="true" className="absolute inset-0 animate-pulse bg-foreground/[0.04]" />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-muted/40 text-[11px] text-muted-foreground">
          <ImageOff aria-hidden="true" className="h-4 w-4" />
          {state === 'failed' ? 'Preview unavailable' : 'Open to preview'}
        </div>
      )}
    </div>
  );
}
