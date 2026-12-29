import { useCallback, useEffect, useRef } from 'react';

export function useWindowMouseDrag() {
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => cleanupRef.current?.();
  }, []);

  return useCallback((onMove: (event: MouseEvent) => void) => {
    cleanupRef.current?.();
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (cleanupRef.current === onUp) {
        cleanupRef.current = null;
      }
    };
    cleanupRef.current = onUp;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, []);
}
