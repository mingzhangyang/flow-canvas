import { useSyncExternalStore } from 'react';

// FC4.4: the system "reduce motion" setting, for motion that CSS cannot reach
// (the preview zoom is animated in JavaScript). CSS motion is handled by the
// `prefers-reduced-motion` rule in index.css.
const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const query = window.matchMedia(QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(QUERY).matches;
}

export function useReducedMotion() {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}
