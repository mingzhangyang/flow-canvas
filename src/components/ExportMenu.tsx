import { type KeyboardEvent, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Download, FileCode2, FileImage, Images, Link2, Share } from 'lucide-react';
import { canShareLink } from '../utils/web-share';
import type { ExportFormat } from '../utils/diagram-export';
import { setExportSettings, useExportSettings } from '../hooks/useExportSettings';

const MENU_MAX = 416; // 26rem
const MENU_GAP = 16; // mr-4: clears the pill around the button
const IS_APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
// The shortcut itself is App's: it works whether the menu is open or not.
const COPY_LINK_KEYS = IS_APPLE ? 'Meta+Shift+C' : 'Control+Shift+C';
const COPY_LINK_HINT = IS_APPLE ? '⇧⌘C' : 'Ctrl+Shift+C';

interface ExportMenuProps {
  /** A verified result for the current text exists (the FC1.3 export path). */
  canExport: boolean;
  isExportingPng: boolean;
  onDownload: (format: ExportFormat) => void;
  onCopyShareLink: () => void;
  /** FC4.4: shown only where the browser has a system share sheet. */
  onShareLink: () => void;
  /** FC4.5: opens the Share image panel (a lazy chunk). */
  onShareImage: () => void;
  /** FC4.5: the menu opened; a good moment to fetch the panel's chunk. */
  onOpen?: () => void;
}

const itemClass = [
  'group/item flex w-full select-none items-center gap-3 rounded-fc-md px-3 py-2 text-left text-sm outline-none transition-colors',
  'min-h-10 pointer-coarse:min-h-12',
  'hover:bg-primary/8 focus-visible:bg-primary/10 focus:bg-primary/10',
  'aria-disabled:cursor-not-allowed aria-disabled:text-muted-foreground aria-disabled:hover:bg-transparent',
].join(' ');
const iconClass = 'size-4 shrink-0 text-muted-foreground group-focus/item:text-primary group-aria-disabled/item:opacity-60';

/**
 * FC4.3: the viewer's single Export button (WAI-ARIA menu button). Its menu
 * holds the downloads, Share image… (FC4.5), the transparent-background
 * preference and the link actions.
 * Built by hand rather than with a menu library: it always opens upward from
 * the bottom-right controls, so it needs no positioning engine, and the entry
 * bundle stays small.
 *
 * Disabled items stay focusable (aria-disabled), so a screen reader finds them
 * and hears why, and focus is never lost when a render changes what's allowed.
 */
export function ExportMenu({ canExport, isExportingPng, onDownload, onCopyShareLink, onShareLink, onShareImage, onOpen }: ExportMenuProps) {
  const [canShare] = useState(canShareLink);
  const { transparent } = useExportSettings();
  const [open, setOpen] = useState(false);
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Where focus goes when the menu opens: the first item, or the last for ArrowUp.
  const initialFocus = useRef<'first' | 'last'>('first');
  // The preview clips what overflows it, so the menu's size is capped by the
  // room left of the button and above its bottom edge inside it, not by the
  // window (short windows, a phone in landscape). FC4.4: the controls are a
  // vertical pill, so the menu opens to its left, bottom-aligned.
  const [room, setRoom] = useState<{ height: number; width: number } | null>(null);

  const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const trigger = triggerRef.current;
      const bounds = trigger?.closest('[data-export-menu-bounds]');
      if (!trigger || !bounds) return setRoom(null);
      const button = trigger.getBoundingClientRect();
      const pane = bounds.getBoundingClientRect();
      // MENU_GAP left of the button (clear of the pill), and 8 px clear of the
      // preview's top and left edges.
      setRoom({
        height: Math.max(120, Math.min(MENU_MAX, Math.floor(button.bottom - pane.top - 8))),
        width: Math.max(200, Math.floor(button.left - pane.left - MENU_GAP - 8)),
      });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    onOpen?.();
    const list = items();
    (initialFocus.current === 'last' ? list.at(-1) : list[0])?.focus();
    // A press anywhere else closes the menu and still does what it was for.
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, close]);

  const show = (focus: 'first' | 'last') => {
    initialFocus.current = focus;
    setOpen(true);
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      show(event.key === 'ArrowUp' ? 'last' : 'first');
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      close(true);
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLElement);
    const move = (next: number) => {
      event.preventDefault();
      list[(next + list.length) % list.length]?.focus();
    };
    if (event.key === 'ArrowDown') move(index + 1);
    else if (event.key === 'ArrowUp') move(index < 0 ? -1 : index - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(-1);
    else if (event.key === 'Escape') {
      // Handled here, so Escape doesn't also leave full screen.
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') {
      close(false);
    } else if (event.key.length === 1 && /\S/.test(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey) {
      // Type-ahead: the next item whose label starts with the letter.
      const letter = event.key.toLowerCase();
      const order = [...list.slice(index + 1), ...list.slice(0, index + 1)];
      const match = order.find((item) => item.dataset.label?.toLowerCase().startsWith(letter));
      if (match) {
        event.preventDefault();
        match.focus();
      }
    }
  };

  const activate = (action: () => void, disabled = false) => () => {
    if (disabled) return;
    close(true);
    action();
  };

  const downloadsHint = `${id}-downloads-hint`;
  const pngDisabled = !canExport || isExportingPng;
  const pngHint = `${id}-png-hint`;

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(event) => {
        // Focus moved out of the button and menu (Tab, or a click elsewhere).
        if (open && event.relatedTarget && !rootRef.current?.contains(event.relatedTarget as Node)) close(false);
      }}
    >
      <button
        ref={triggerRef}
        id={`${id}-trigger`}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        aria-busy={isExportingPng || undefined}
        // Whether the downloads in the menu are enabled, readable while it's closed.
        data-can-export={canExport}
        aria-label="Export"
        title="Export"
        onClick={() => (open ? close(false) : show('first'))}
        onKeyDown={onTriggerKeyDown}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-fc-full text-primary outline-none transition-colors duration-[var(--fc-motion-fast)] select-none hover:bg-primary/14 focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-primary/14 pointer-coarse:size-10 max-[22.5rem]:pointer-coarse:size-9 [&_svg]:pointer-events-none [&_svg]:shrink-0"
      >
        {isExportingPng ? (
          <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        ) : (
          <Download aria-hidden="true" className="size-4" />
        )}
      </button>

      {open ? (
        <div
          ref={menuRef}
          id={`${id}-menu`}
          role="menu"
          aria-labelledby={`${id}-trigger`}
          data-testid="export-menu"
          // Marks an open menu so the Alt view shortcuts don't act behind it.
          data-menu-open=""
          onKeyDown={onMenuKeyDown}
          style={{ maxHeight: room?.height ?? MENU_MAX, maxWidth: room?.width }}
          className="absolute animate-in fade-in-0 zoom-in-95 slide-in-from-right-1 duration-150 motion-reduce:animate-none right-full bottom-0 z-30 mr-4 w-[min(17.5rem,calc(100vw-1.5rem))] origin-bottom-right overflow-y-auto overscroll-contain rounded-fc-lg border border-border/70 bg-background bg-[linear-gradient(var(--popover),var(--popover))] p-1.5 text-popover-foreground shadow-2xl shadow-foreground/18 ring-1 ring-foreground/8"
        >
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-label="Download SVG"
            aria-disabled={!canExport || undefined}
            aria-describedby={canExport ? undefined : downloadsHint}
            className={itemClass}
            onClick={activate(() => onDownload('svg'), !canExport)}
          >
            <FileCode2 aria-hidden="true" className={iconClass} />
            <span className="flex-1">Download SVG</span>
          </button>
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-label="Download PNG"
            aria-disabled={pngDisabled || undefined}
            aria-describedby={canExport ? (isExportingPng ? pngHint : undefined) : downloadsHint}
            className={itemClass}
            onClick={activate(() => onDownload('png'), pngDisabled)}
          >
            <FileImage aria-hidden="true" className={iconClass} />
            <span className="flex-1">Download PNG</span>
            {isExportingPng ? (
              <>
                {/* Out of the item's name, but read as its description: why it's disabled. */}
                <span id={pngHint} aria-hidden="true" className="text-xs text-muted-foreground">Exporting…</span>
                <span aria-hidden="true" className="size-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </>
            ) : null}
          </button>
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-label="Share image…"
            aria-disabled={!canExport || undefined}
            aria-describedby={canExport ? undefined : downloadsHint}
            className={itemClass}
            onClick={activate(onShareImage, !canExport)}
          >
            <Images aria-hidden="true" className={iconClass} />
            <span className="flex-1">Share image…</span>
          </button>
          {canExport ? null : (
            <p id={downloadsHint} className="px-3 pt-0.5 pb-1.5 text-xs text-muted-foreground">
              Available once the diagram renders.
            </p>
          )}

          <button
            type="button"
            role="menuitemcheckbox"
            tabIndex={-1}
            data-label="Transparent background"
            aria-checked={transparent}
            aria-describedby={`${id}-transparent-hint`}
            className={`${itemClass} items-start`}
            // Stays open: a preference, not a command.
            onClick={() => setExportSettings({ transparent: !transparent })}
          >
            <span className="min-w-0 flex-1">
              <span className="block">Transparent background</span>
              <span id={`${id}-transparent-hint`} className="mt-0.5 block text-xs text-muted-foreground">
                SVG and PNG leave out the theme's background color.
              </span>
            </span>
            {/* Drawn as a switch; announced as a checked menu item. */}
            <span
              aria-hidden="true"
              className={`mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${transparent ? 'bg-primary' : 'bg-muted-foreground/30'}`}
            >
              <span className={`size-4 rounded-full bg-background shadow-sm transition-transform ${transparent ? 'translate-x-4' : ''}`} />
            </span>
          </button>

          <div role="separator" className="mx-3 my-1.5 h-px bg-border/80" />

          {canShare ? (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              data-label="Share…"
              className={itemClass}
              onClick={activate(onShareLink)}
            >
              <Share aria-hidden="true" className={iconClass} />
              <span className="flex-1">Share…</span>
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            data-label="Copy link"
            aria-keyshortcuts={COPY_LINK_KEYS}
            className={itemClass}
            onClick={activate(onCopyShareLink)}
          >
            <Link2 aria-hidden="true" className={iconClass} />
            <span className="flex-1">Copy link</span>
            <kbd aria-hidden="true" className="font-sans text-xs text-muted-foreground">{COPY_LINK_HINT}</kbd>
          </button>
        </div>
      ) : null}
    </div>
  );
}
