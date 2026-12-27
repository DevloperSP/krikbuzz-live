import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { BallEvent, MatchData } from '../types';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function playWicketChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.11);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.29);
    setTimeout(() => void ctx.close().catch(() => undefined), 500);
  } catch {
    // Audio playback blocked or unavailable
  }
}

async function showBrowserNotification(title: string, body: string, tag: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: '/icon.svg',
          badge: '/icon.svg',
          tag,
        });
        return;
      }
    }
    new Notification(title, { body, icon: '/icon.svg', tag });
  } catch {
    // Ignore OS notification errors
  }
}

export interface WicketAlertBanner {
  id: number;
  title: string;
  body: string;
}

export function usePushAlerts(matchId: string) {
  const supported = typeof window !== 'undefined';
  const notificationApiAvailable =
    typeof window !== 'undefined' && 'Notification' in window;

  const [enabled, setEnabled] = useState<boolean>(() => {
    if (!supported) return false;
    return localStorage.getItem('krikbuzz:wicketAlerts') === 'true';
  });
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [wicketBanner, setWicketBanner] = useState<WicketAlertBanner | null>(null);

  const statusTimerRef = useRef<number | null>(null);
  const wicketTimerRef = useRef<number | null>(null);

  const flashStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    statusTimerRef.current = window.setTimeout(() => setStatusMessage(null), 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
      if (wicketTimerRef.current) window.clearTimeout(wicketTimerRef.current);
    };
  }, []);

  const toggleAlerts = useCallback(async () => {
    if (enabled) {
      localStorage.setItem('krikbuzz:wicketAlerts', 'false');
      setEnabled(false);
      flashStatus('Wicket alerts turned off.');
      return;
    }

    setBusy(true);
    try {
      let permission: NotificationPermission = 'denied';
      if (notificationApiAvailable) {
        permission = await Notification.requestPermission();
      }

      // Always enable at least In-App + Sound Wicket Alerts so Incognito / blocked browsers never fail silently
      localStorage.setItem('krikbuzz:wicketAlerts', 'true');
      setEnabled(true);
      playWicketChime();

      if (permission === 'granted') {
        let pushSubscribed = false;
        if ('serviceWorker' in navigator && 'PushManager' in window) {
          try {
            const reg = await navigator.serviceWorker.ready;
            const { publicKey } = await api.getVapidKey();
            if (publicKey) {
              const existingSub = await reg.pushManager.getSubscription();
              if (existingSub) {
                await existingSub.unsubscribe().catch(() => undefined);
              }
              const freshSub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
              });
              await api.subscribePush(matchId, freshSub.toJSON());
              pushSubscribed = true;
            }
          } catch {
            // Foreground Notification API still fires below
          }
        }

        await showBrowserNotification(
          'Krikbuzz Wicket Alerts Active',
          'You will get instant alerts whenever a wicket falls!',
          'krikbuzz-test-alert',
        );
        flashStatus(
          pushSubscribed
            ? 'Wicket alerts ON (Web Push + In-App banner enabled)!'
            : 'Wicket alerts ON (Browser + In-App banner enabled)!',
        );
      } else {
        flashStatus(
          'Browser push blocked (Incognito or browser settings) — In-App Wicket Banner + Sound Alerts enabled!',
        );
      }
    } finally {
      setBusy(false);
    }
  }, [enabled, flashStatus, matchId, notificationApiAvailable]);

  const triggerWicketNotification = useCallback(
    async (ball: BallEvent, match: MatchData | null) => {
      if (!enabled) return;

      const title = `WICKET! ${ball.dismissedPlayer || ball.striker} OUT`;
      const body = `${match?.battingTeam || 'Batting'} ${ball.teamRuns}/${ball.teamWickets} (${ball.oversDisplay} ov) — ${ball.bowler} strikes!`;

      setWicketBanner({ id: ball.seq, title, body });
      if (wicketTimerRef.current) window.clearTimeout(wicketTimerRef.current);
      wicketTimerRef.current = window.setTimeout(() => setWicketBanner(null), 6500);

      playWicketChime();
      await showBrowserNotification(title, body, `wicket-${ball.seq}`);
    },
    [enabled],
  );

  const dismissWicketBanner = useCallback(() => setWicketBanner(null), []);
  const dismissStatus = useCallback(() => setStatusMessage(null), []);

  return {
    supported,
    enabled,
    busy,
    statusMessage,
    wicketBanner,
    toggleAlerts,
    triggerWicketNotification,
    dismissWicketBanner,
    dismissStatus,
  };
}
