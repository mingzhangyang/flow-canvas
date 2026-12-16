import { useLayoutEffect, useRef } from 'react';

// A search or selection supersedes previous results, including failures.
// IndexedDB reads cannot be cancelled once dispatched.
export function useLatestRequest() {
  const version = useRef(0);
  useLayoutEffect(() => () => { version.current += 1; }, []);
  return () => {
    const current = ++version.current;
    return () => current === version.current;
  };
}
