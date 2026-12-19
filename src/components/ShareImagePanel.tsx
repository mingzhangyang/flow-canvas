import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Copy, Download, ImageIcon, Share, TriangleAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { DiagramDocument } from '../domain/document';
import { currentResult, type PreviewState, type VerifiedPreview } from '../utils/preview';
import { getExportSettings } from '../hooks/useExportSettings';
import { PngSizeError, rasterizeSvg, renderExportSvg, type ExportSvg, type RasterText } from '../utils/diagram-export';
import { downloadBlob } from '../utils/download';
import {
  DEFAULT_SHARE_LAYOUT, SHARE_LAYOUTS, computeShareFrame, createLruCache, diagramTitle, effectiveTransparent, inkFor,
  normalizeCaption, shareFileName, shareImageKey, smallTextAdvice, type ShareFrame, type ShareLayoutId,
} from '../utils/share-layout';
import { canCopyImage, canShareFiles, copyImage, probeFiles, shareFiles } from '../utils/share-image';

// FC4.5: "Share image…". The PNG is prepared as soon as the panel opens or
// a choice changes, so the Share button can call navigator.share inside its
// click with a ready File (Safari opens the sheet only within the click).

interface ShareImage {
  key: string;
  blob: Blob;
  file: File;
  url: string;
  width: number;
  height: number;
  /** What to say about small text, or null. */
  advice: string | null;
}

// Kept for the page's lifetime, so reopening the panel is instant. Three
// images at most; their object URLs are released when they fall out.
const images = createLruCache<ShareImage>(3, (image) => URL.revokeObjectURL(image.url));
let imagesFor: symbol | null = null;
// The expensive part (re-rendering without HTML labels) is shared by every
// layout of one result.
let sources: {
  result: VerifiedPreview;
  byGround: Map<boolean, { promise: Promise<ExportSvg | null>; signal: AbortSignal }>;
} | null = null;
// The layout is remembered while the page is open (not stored).
let lastLayout: ShareLayoutId = DEFAULT_SHARE_LAYOUT;

const MARK_TEXT = 'Made with FlowCanvas';
const CAPTION_DELAY = 300;

// The caption and mark as plain text lines; the export service draws them on
// the canvas after the validated SVG. They never go into the SVG.
function textLines(frame: ShareFrame, caption: string | null, color: string): RasterText[] {
  const lines: RasterText[] = [];
  if (caption && frame.caption) lines.push({ text: caption, ...frame.caption, fontWeight: 600, color, opacity: 1 });
  if (frame.mark) lines.push({ text: MARK_TEXT, ...frame.mark, fontWeight: 500, color, opacity: 0.62 });
  return lines;
}

function exportSource(doc: DiagramDocument, preview: PreviewState, result: VerifiedPreview, transparent: boolean, signal: AbortSignal) {
  if (sources?.result !== result) sources = { result, byGround: new Map() };
  const byGround = sources.byGround;
  const reusable = byGround.get(transparent);
  // Only a render that is still running or finished is reused; an aborted or
  // failed one is started again.
  if (reusable && !reusable.signal.aborted) return reusable.promise;
  const promise = renderExportSvg(doc, preview, signal, { transparent });
  const entry = { promise, signal };
  byGround.set(transparent, entry);
  const forget = () => { if (byGround.get(transparent) === entry) byGround.delete(transparent); };
  promise.then((value) => { if (value === null) forget(); }, forget);
  return promise;
}

type Status =
  | { kind: 'waiting' } // no verified result for the current text
  | { kind: 'idle' } // paused preview: preparing waits for the user
  | { kind: 'preparing' }
  | { kind: 'ready'; image: ShareImage }
  | { kind: 'failed'; message: string };

interface ShareImagePanelProps {
  doc: DiagramDocument;
  preview: PreviewState;
  /** FC3.2: the live preview is paused for a slow diagram; don't start work unasked. */
  paused: boolean;
  onClose: () => void;
}

export default function ShareImagePanel({ doc, preview, paused, onClose }: ShareImagePanelProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<Element | null>(null);
  const composing = useRef(false);
  const result = currentResult(preview, doc);
  const [layout, setLayout] = useState<ShareLayoutId>(lastLayout);
  const [transparentPreference] = useState(() => getExportSettings().transparent);
  const [captionOn, setCaptionOn] = useState(false);
  // What the field shows, and the text the image uses: the image follows
  // typing after a short pause instead of on every key.
  const [captionDraft, setCaptionDraft] = useState(() => diagramTitle(doc.code, doc.currentFileName));
  const [captionText, setCaptionText] = useState(captionDraft);
  useEffect(() => {
    const timer = setTimeout(() => setCaptionText(captionDraft), CAPTION_DELAY);
    return () => clearTimeout(timer);
  }, [captionDraft]);
  const [mark, setMark] = useState(false);
  const [notice, setNotice] = useState('');
  const [requested, setRequested] = useState(!paused);
  const [canShare] = useState(() => canShareFiles(probeFiles()));
  const [canCopy] = useState(canCopyImage);

  const transparent = effectiveTransparent(layout, transparentPreference);
  // Everything that decides the picture, for a given caption text.
  const partsFor = (text: string) => {
    const caption = captionOn ? normalizeCaption(text) || null : null;
    const key = result ? shareImageKey({ contentVersion: result.contentVersion, theme: result.theme, transparent, layout, caption, mark }) : null;
    return { caption, key };
  };
  const { caption, key } = partsFor(captionText);
  if (result && imagesFor !== result.lineage) {
    images.clear();
    imagesFor = result.lineage;
  }
  const cached = key ? images.get(key) ?? null : null;
  const [status, setStatus] = useState<Status>({ kind: 'waiting' });
  // The image being made, for Copy image and Download before it is ready.
  const pending = useRef<{ key: string; promise: Promise<ShareImage | null>; signal: AbortSignal } | null>(null);

  // The render of the export SVG outlives layout changes; it stops when the
  // panel closes or the result changes.
  const lifetime = useRef(new AbortController());
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, [result]);

  const make = (signal: AbortSignal, parts: { caption: string | null; key: string | null } = { caption, key }): Promise<ShareImage | null> | null => {
    const imageKey = parts.key;
    if (!result || !imageKey) return null;
    const run = async () => {
      const source = await exportSource(doc, preview, result, transparent, lifetime.current.signal);
      if (!source || signal.aborted) return null;
      const size = { width: source.width, height: source.height };
      const frame = computeShareFrame({ ...size, layout, caption: parts.caption !== null, mark });
      const blob = await rasterizeSvg(source.svg, signal, source.ground, {
        ...frame,
        text: textLines(frame, parts.caption, inkFor(source.ground)),
      });
      if (signal.aborted) return null;
      const file = new File([blob], shareFileName(doc.currentFileName, layout, parts.caption !== null), { type: 'image/png' });
      const originalTooSmall = computeShareFrame({ ...size, layout: 'original' }).tooSmall;
      const image: ShareImage = {
        key: imageKey, blob, file, url: URL.createObjectURL(blob), width: frame.width, height: frame.height,
        advice: smallTextAdvice(frame, layout, originalTooSmall),
      };
      images.set(imageKey, image);
      return image;
    };
    const promise = run();
    pending.current = { key: imageKey, promise, signal };
    return promise;
  };

  useEffect(() => {
    if (!result || !key) return setStatus({ kind: 'waiting' });
    if (cached) return setStatus({ kind: 'ready', image: cached });
    if (!requested) return setStatus({ kind: 'idle' });
    const controller = new AbortController();
    setStatus({ kind: 'preparing' });
    // Copy image or Download may have started this image already.
    const running = pending.current?.key === key && !pending.current.signal.aborted ? pending.current.promise : null;
    (running ?? make(controller.signal))?.then((image) => {
      if (controller.signal.aborted) return;
      setStatus(image ? { kind: 'ready', image } : { kind: 'waiting' });
    }, (error) => {
      if (controller.signal.aborted) return;
      setStatus({ kind: 'failed', message: error instanceof PngSizeError
        ? 'This diagram is too large for an image. Download it as SVG instead.'
        : 'The image couldn\'t be made. Try again, or download the SVG.' });
    });
    return () => controller.abort();
    // `cached` and `make` follow from `key`: only a new key or a request starts work.
  }, [key, requested]);

  useEffect(() => { lastLayout = layout; }, [layout]);
  useEffect(() => { setNotice(''); }, [key]);

  // Native modal dialog: the page behind is inert, Tab stays inside, and it
  // sits in the top layer (also over the full-screen preview).
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    returnFocus.current = document.activeElement;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLInputElement>('input[name$="layout"]:checked')?.focus();
    return () => {
      if (dialog.open) dialog.close();
      const target = returnFocus.current;
      if (target instanceof HTMLElement && target.isConnected) target.focus();
    };
  }, []);

  // Read from the cache first, so a click right after a change never shares
  // the previous choice's image. While the caption waits for typing to
  // pause, the image doesn't match the field yet, so it isn't offered.
  const settling = captionOn && captionDraft !== captionText;
  const ready = settling ? null
    : cached ?? (status.kind === 'ready' && status.image.key === key ? status.image : null);

  /**
   * The image for what the panel shows now, or the one being made (started
   * if needed). Copy and Download use it, so while the caption waits for
   * typing to pause they apply the typed text at once instead of the old one.
   */
  const whenReady = (): Promise<ShareImage | null> => {
    if (ready) return Promise.resolve(ready);
    const parts = settling ? partsFor(captionDraft) : { caption, key };
    if (settling) setCaptionText(captionDraft);
    const cachedNow = parts.key ? images.get(parts.key) : undefined;
    if (cachedNow) return Promise.resolve(cachedNow);
    if (pending.current?.key === parts.key && !pending.current.signal.aborted) return pending.current.promise;
    setRequested(true);
    return make(new AbortController().signal, parts) ?? Promise.resolve(null);
  };

  const onShare = () => {
    if (!ready) {
      if (result) setRequested(true);
      setNotice(result ? 'Preparing image… Tap Share again when it\'s ready.' : 'Waiting for the diagram to render.');
      return;
    }
    // Synchronous in the click: nothing async may come before navigator.share.
    // Only the file: some iOS targets treat extra text differently (FC4.5 review).
    void shareFiles([ready.file]).then((outcome) => {
      if (outcome === 'shared') setNotice('Image shared.');
      else if (outcome === 'unavailable') setNotice('The share sheet didn\'t open. Copy or download the image instead.');
      // 'cancelled': the user closed the sheet; nothing to say.
    });
  };

  const onCopy = () => {
    if (!result) return setNotice('Waiting for the diagram to render.');
    const png = ready ? ready.blob : whenReady().then((image) => {
      if (!image) throw new Error('No image.');
      return image.blob;
    });
    void copyImage(png).then((ok) => setNotice(ok ? 'Image copied. Paste it into a post or chat.' : 'The image couldn\'t be copied. Download it instead.'));
  };

  const onDownload = () => {
    if (!result) return setNotice('Waiting for the diagram to render.');
    void whenReady().then((image) => {
      if (!image) return;
      downloadBlob(image.blob, image.file.name);
      setNotice('PNG download started.');
    }, () => setNotice('The image couldn\'t be made.'));
  };

  // The thumbnail keeps the last image while the caption settles.
  const shown = ready ?? (settling && status.kind === 'ready' ? status.image : null);
  const statusText = settling ? 'Preparing image…'
    : status.kind === 'waiting' ? 'Waiting for the diagram to render…'
    : status.kind === 'idle' ? 'This diagram is slow to render. Prepare the image when you\'re ready.'
      : status.kind === 'preparing' ? 'Preparing image…'
        : status.kind === 'failed' ? status.message
          : `${status.image.width} × ${status.image.height} PNG`;
  const shareHint = `${id}-share-hint`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-intro`}
      data-testid="share-image-panel"
      // Marks an open panel so the Alt view shortcuts don't act behind it.
      data-menu-open=""
      // 'close' is queued; ignore one that arrives after the dialog reopened
      // (StrictMode runs the open effect twice in development).
      onClose={() => { if (!dialogRef.current?.open) onClose(); }}
      onCancel={(event) => {
        event.preventDefault();
        // Escape while an input method composes (pinyin, kana) only cancels
        // the candidates; it must not close the panel and lose the caption.
        if (!composing.current) dialogRef.current?.close();
      }}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={() => { composing.current = false; }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing || composing.current) return;
        // Handled here, so Escape doesn't also leave the full-screen preview.
        event.preventDefault();
        event.stopPropagation();
        dialogRef.current?.close();
      }}
      // A press on the backdrop (the dialog element itself) closes it.
      onClick={(event) => { if (event.target === event.currentTarget) dialogRef.current?.close(); }}
      className={cn(
        'm-auto w-[min(27rem,calc(100vw-2rem))] max-h-[min(44rem,calc(100dvh-2rem))] overflow-y-auto overscroll-contain rounded-fc-lg border border-border/70 bg-background p-0 text-foreground shadow-lg ring-1 ring-foreground/8',
        'backdrop:bg-foreground/35',
        'animate-in fade-in-0 zoom-in-95 duration-200 motion-reduce:animate-none',
        // Phones: a sheet along the bottom edge.
        'max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:rounded-t-fc-xl max-sm:pb-[var(--fc-safe-bottom,0px)] max-sm:slide-in-from-bottom-4 max-sm:zoom-in-100',
      )}
    >
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <header className="flex items-start gap-3">
          <span aria-hidden="true" className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-fc-md bg-primary/10 text-primary">
            <ImageIcon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={`${id}-title`} className="text-base font-semibold leading-tight">Share image</h2>
            <p id={`${id}-intro`} className="mt-1 text-xs leading-relaxed text-muted-foreground">
              A PNG for Xiaohongshu, Instagram or any app in your share sheet. It's made on this device; FlowCanvas uploads nothing.
            </p>
          </div>
          <Button variant="ghost" size="icon-sm" aria-label="Close" title="Close (Esc)" className="rounded-fc-full" onClick={() => dialogRef.current?.close()}>
            <X />
          </Button>
        </header>

        <fieldset>
          <legend className="mb-1.5 text-[11px] font-medium text-muted-foreground">Layout</legend>
          <div className="grid grid-cols-5 gap-1.5">
            {SHARE_LAYOUTS.map((option) => {
              const checked = option.id === layout;
              const ratio = option.size ? option.size.width / option.size.height : null;
              return (
                <label
                  key={option.id}
                  className={cn(
                    'relative flex cursor-pointer flex-col items-center gap-1 rounded-fc-md border px-1 pt-2 pb-1.5 text-center transition-colors duration-[var(--fc-motion-fast)]',
                    'has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
                    checked ? 'border-primary/60 bg-primary/8' : 'border-border/70 bg-background/70 hover:border-primary/35 hover:bg-primary/5',
                  )}
                >
                  <input
                    type="radio"
                    name={`${id}-layout`}
                    value={option.id}
                    checked={checked}
                    aria-label={`${option.label}, ${option.spokenHint ?? option.hint}`}
                    onChange={() => setLayout(option.id)}
                    className="absolute inset-0 z-10 m-0 size-full cursor-pointer appearance-none rounded-fc-md opacity-0"
                  />
                  <span aria-hidden="true" className="flex h-8 items-center">
                    <span
                      className={cn('block w-5 rounded-[3px] border-[1.5px]', checked ? 'border-primary bg-primary/15' : 'border-muted-foreground/60')}
                      style={ratio ? { aspectRatio: String(ratio), width: ratio > 1 ? '1.75rem' : undefined } : { height: '1.25rem', width: '1.75rem', borderStyle: 'dashed' }}
                    />
                  </span>
                  <span aria-hidden="true" className="text-[11px] font-semibold leading-none">{option.label}</span>
                  <span aria-hidden="true" lang={option.hintLang} className="w-full truncate text-[10px] leading-tight text-muted-foreground">{option.hint}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <figure className="flex flex-col gap-1.5">
          <div
            data-testid="share-image-preview"
            className="flex h-44 items-center justify-center sm:h-52 overflow-hidden rounded-fc-md border border-border/70 bg-muted/40 p-3"
          >
            {shown ? (
              <img
                src={shown.url}
                width={shown.width}
                height={shown.height}
                alt={`Preview of the image to share, ${shown.width} by ${shown.height} pixels`}
                className={cn(
                  'block h-auto max-h-full w-auto max-w-full rounded-fc-sm ring-1 ring-foreground/10',
                  transparent && 'fc-checkerboard',
                  !ready && 'opacity-60',
                )}
              />
            ) : status.kind === 'preparing' ? (
              <span aria-hidden="true" className="size-5 animate-spin rounded-full border-2 border-primary border-t-transparent motion-reduce:animate-none" />
            ) : status.kind === 'idle' ? (
              <Button size="sm" variant="outline" onClick={() => setRequested(true)}>Prepare image</Button>
            ) : (
              <ImageIcon aria-hidden="true" className="size-6 text-muted-foreground/60" />
            )}
          </div>
          <figcaption role="status" className="min-h-4 text-center text-xs text-muted-foreground">{statusText}</figcaption>
        </figure>

        {ready?.advice ? (
          <p className="flex items-start gap-2 rounded-fc-md bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            <TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <span>{ready.advice}</span>
          </p>
        ) : null}

        <div className="flex flex-col gap-2">
          <label className="flex cursor-pointer items-center gap-3 rounded-fc-md border border-border/70 bg-background/60 px-3 py-2 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
            <span className="min-w-0 flex-1 text-sm font-medium">Caption</span>
            <input type="checkbox" role="switch" checked={captionOn} onChange={(event) => setCaptionOn(event.target.checked)} className="peer sr-only" />
            <Switch on={captionOn} />
          </label>
          {captionOn ? (
            <input
              type="text"
              aria-label="Caption text"
              value={captionDraft}
              maxLength={80}
              placeholder="Diagram title"
              onChange={(event) => setCaptionDraft(event.target.value)}
              className="h-9 rounded-fc-md border border-border/80 bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/35"
            />
          ) : null}
          <label className="flex cursor-pointer items-center gap-3 rounded-fc-md border border-border/70 bg-background/60 px-3 py-2 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
            <span className="min-w-0 flex-1 text-sm font-medium">“{MARK_TEXT}” mark</span>
            <input type="checkbox" role="switch" checked={mark} onChange={(event) => setMark(event.target.checked)} className="peer sr-only" />
            <Switch on={mark} />
          </label>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            {canShare ? (
              <Button
                className="h-10 flex-1 rounded-fc-md"
                aria-disabled={!ready || undefined}
                aria-describedby={ready ? undefined : shareHint}
                onClick={onShare}
              >
                <Share /> Share
              </Button>
            ) : null}
            {canCopy ? (
              <Button variant="outline" className={cn('h-10 rounded-fc-md', canShare ? '' : 'flex-1')} onClick={onCopy}>
                <Copy /> Copy image
              </Button>
            ) : null}
            <Button variant="outline" className={cn('h-10 rounded-fc-md', canShare ? '' : 'flex-1')} onClick={onDownload}>
              <Download /> Download PNG
            </Button>
          </div>
          {canShare && !ready ? <span id={shareHint} className="sr-only">Preparing image…</span> : null}
          {canShare ? null : (
            <p className="text-xs leading-relaxed text-muted-foreground">
              This browser can't share files. Copy the image or download it, then post it from your device.
            </p>
          )}
          <p aria-live="polite" className="min-h-4 text-xs text-muted-foreground" data-testid="share-image-notice">{notice}</p>
        </div>
      </div>
    </dialog>
  );
}

function Switch({ on }: { on: boolean }) {
  return (
    <span aria-hidden="true" className={cn('flex h-5 w-9 shrink-0 items-center rounded-fc-full p-0.5 transition-colors duration-[var(--fc-motion-fast)]', on ? 'bg-primary' : 'bg-muted-foreground/30')}>
      <span className={cn('size-4 rounded-fc-full bg-background shadow-sm transition-transform duration-[var(--fc-motion-fast)]', on && 'translate-x-4')} />
    </span>
  );
}
