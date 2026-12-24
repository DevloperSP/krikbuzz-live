import { useCallback, useState } from 'react';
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

export function usePushAlerts(matchId: string) {
  const supported =
    typeof window !== 'undefined' && 'Notification' in window;
  const [enabled, setEnabled] = useState<boolean>(() => {
    if (!supported) return false;
    return (
      Notification.permission === 'granted' &&
      localStorage.getItem('krikbuzz:wicketAlerts') === 'true'
    );
  });
  const [busy, setBusy] = useState(false);

  const toggleAlerts = useCallback(async () => {
    if (!supported) return;
    if (enabled) {
      localStorage.setItem('krikbuzz:wicketAlerts', 'false');
      setEnabled(false);
      return;
    }

    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setEnabled(false);
        return;
      }

      localStorage.setItem('krikbuzz:wicketAlerts', 'true');
      setEnabled(true);

      // Register real Web Push subscription if PushManager & SW are available
      if ('serviceWorker' in navigator && 'PushManager' in window) {
        const reg = await navigator.serviceWorker.ready;
        const { publicKey } = await api.getVapidKey();
        if (publicKey) {
          let sub = await reg.pushManager.getSubscription();
          if (!sub) {
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
            });
          }
          await api.subscribePush(matchId, sub.toJSON());
        }
      }
    } catch {
      // Foreground Notification fallback still works when permission === 'granted'
      if (Notification.permission === 'granted') {
        localStorage.setItem('krikbuzz:wicketAlerts', 'true');
        setEnabled(true);
      }
    } finally {
      setBusy(false);
    }
  }, [enabled, matchId, supported]);

  const triggerWicketNotification = useCallback(
    async (ball: BallEvent, match: MatchData | null) => {
      if (!supported || !enabled || Notification.permission !== 'granted') return;
      const title = `WICKET! ${ball.dismissedPlayer || ball.striker} OUT`;
      const body = `${match?.battingTeam || 'Batting'} ${ball.teamRuns}/${ball.teamWickets} (${ball.oversDisplay} ov) — ${ball.bowler} strikes!`;

      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) {
            await reg.showNotification(title, {
              body,
              icon: '/icon.svg',
              tag: `wicket-${ball.seq}`,
            });
            return;
          }
        }
        new Notification(title, { body, icon: '/icon.svg' });
      } catch {
        // Ignore notification errors
      }
    },
    [enabled, supported],
  );

  return {
    supported,
    enabled,
    busy,
    toggleAlerts,
    triggerWicketNotification,
  };
}
