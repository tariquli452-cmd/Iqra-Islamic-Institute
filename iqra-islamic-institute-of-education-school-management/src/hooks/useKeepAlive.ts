import { useEffect, useRef } from 'react';
import { apiFetch, getAuthToken, setAuthToken } from '../lib/api';

export function useKeepAlive(isAuthenticated: boolean, onWakeRefresh?: () => void): void {
  const onWakeRef = useRef(onWakeRefresh);
  onWakeRef.current = onWakeRefresh;

  useEffect(() => {
    let disposed = false;
    let wakeSentinel: WakeLockSentinel | null = null;
    let worker: Worker | null = null;
    let workerUrl: string | null = null;
    let lastTickAt = Date.now();

    const pingHealth = () => {
      const now = Date.now();
      const sleptMs = now - lastTickAt;
      lastTickAt = now;

      fetch('/ping', { cache: 'no-store', keepalive: true })
        .then(() => {
          if (!disposed && sleptMs > 90_000) {
            if (isAuthenticated) refreshSession();
            onWakeRef.current?.();
          }
        })
        .catch(() => {});
    };

    const refreshSession = () => {
      if (!isAuthenticated || !getAuthToken()) return;
      apiFetch<{ token: string }>('/api/auth/refresh', { method: 'POST' })
        .then((res) => {
          if (!disposed && res?.token) {
            setAuthToken(res.token);
          }
        })
        .catch(() => {});
    };

    const acquireWakeLock = async () => {
      try {
        if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
        if (wakeSentinel && !wakeSentinel.released) return;
        wakeSentinel = await navigator.wakeLock.request('screen');
      } catch {
        // Ignore if battery saver or iframe policy blocks wakeLock
      }
    };

    pingHealth();
    acquireWakeLock();

    // Background-resilient 20s heartbeat timer via Web Worker (with setInterval fallback)
    try {
      const blob = new Blob(
        ['setInterval(() => postMessage("tick"), 20000);'],
        { type: 'application/javascript' }
      );
      workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);
      worker.onmessage = () => {
        if (!disposed) pingHealth();
      };
    } catch {
      // Fallback handled by regular interval below
    }

    const fallbackTimer = window.setInterval(() => {
      if (!worker) pingHealth();
    }, 20_000);

    const sessionRefreshTimer = window.setInterval(() => {
      refreshSession();
    }, 15 * 60 * 1000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        pingHealth();
        acquireWakeLock();
        if (isAuthenticated) {
          refreshSession();
        }
        onWakeRef.current?.();
      }
    };

    const handleOnlineOrShow = () => {
      pingHealth();
      acquireWakeLock();
      if (isAuthenticated) {
        refreshSession();
      }
      onWakeRef.current?.();
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    document.addEventListener('resume', handleOnlineOrShow);
    window.addEventListener('focus', handleVisibilityOrFocus);
    window.addEventListener('pageshow', handleOnlineOrShow);
    window.addEventListener('online', handleOnlineOrShow);

    return () => {
      disposed = true;
      window.clearInterval(fallbackTimer);
      window.clearInterval(sessionRefreshTimer);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      document.removeEventListener('resume', handleOnlineOrShow);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      window.removeEventListener('pageshow', handleOnlineOrShow);
      window.removeEventListener('online', handleOnlineOrShow);
      if (worker) {
        worker.terminate();
        worker = null;
      }
      if (workerUrl) {
        URL.revokeObjectURL(workerUrl);
        workerUrl = null;
      }
      if (wakeSentinel && !wakeSentinel.released) {
        wakeSentinel.release().catch(() => {});
      }
    };
  }, [isAuthenticated]);
}
