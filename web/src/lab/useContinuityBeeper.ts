import { useCallback, useEffect, useRef } from 'react';

/**
 * Provides a real Web Audio API continuity piezo beep for the lab multimeter.
 * Lazily creates/resumes AudioContext on user gestures to satisfy browser autoplay rules.
 */
export function useContinuityBeeper(active: boolean, muted: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  const oscRef = useRef<OscillatorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);

  const unlockAudio = useCallback(() => {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!ctxRef.current) {
      try {
        ctxRef.current = new AudioCtx();
      } catch {
        return;
      }
    }
    if (ctxRef.current.state === 'suspended') {
      void ctxRef.current.resume().catch(() => {});
    }
  }, []);

  const stopTone = useCallback(() => {
    try {
      if (oscRef.current) {
        oscRef.current.stop();
        oscRef.current.disconnect();
        oscRef.current = null;
      }
      if (gainRef.current) {
        gainRef.current.disconnect();
        gainRef.current = null;
      }
    } catch {
      oscRef.current = null;
      gainRef.current = null;
    }
  }, []);

  useEffect(() => {
    const shouldSound = active && !muted;
    if (!shouldSound) {
      stopTone();
      return;
    }
    unlockAudio();
    const ctx = ctxRef.current;
    if (!ctx || ctx.state !== 'running') return;
    if (oscRef.current) return;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2400, ctx.currentTime);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.025);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      oscRef.current = osc;
      gainRef.current = gain;
    } catch {
      stopTone();
    }
  }, [active, muted, stopTone, unlockAudio]);

  useEffect(() => () => {
    stopTone();
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
  }, [stopTone]);

  return { unlockAudio };
}
