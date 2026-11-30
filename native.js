/* Native Zusatzfunktionen der iOS-App (Capacitor). Im Browser bleibt alles beim Alten. */
(function () {
  'use strict';
  const C = window.Capacitor;
  const isNative = !!(C && C.isNativePlatform && C.isNativePlatform());
  const P = isNative ? (C.Plugins || {}) : {};
  const REST_ID = 4821, BACKUP = 'gymnotes-daten.json';
  const safe = fn => async (...a) => { try { return await fn(...a); } catch (e) { console.warn('Native:', e); return null; } };
  let persistTimer = null;

  const Native = {
    isNative,
    /** Benachrichtigung zum Pausenende – kommt auch bei gesperrtem Bildschirm. */
    restSchedule: safe(async (endAt, next) => {
      const LN = P.LocalNotifications; if (!LN) return;
      let perm = await LN.checkPermissions();
      if (perm.display !== 'granted') perm = await LN.requestPermissions();
      if (perm.display !== 'granted') return;
      await LN.cancel({ notifications: [{ id: REST_ID }] });
      if (endAt <= Date.now() + 1500) return;
      await LN.schedule({ notifications: [{ id: REST_ID, title: 'Pause vorbei 💪', body: next ? `Weiter geht's: ${next}` : "Weiter geht's!", schedule: { at: new Date(endAt), allowWhileIdle: true } }] });
    }),
    restCancel: safe(async () => { if (P.LocalNotifications) await P.LocalNotifications.cancel({ notifications: [{ id: REST_ID }] }); }),
    /** Spürbares Feedback. */
    tap: safe(async () => { if (P.Haptics) await P.Haptics.impact({ style: 'LIGHT' }); }),
    success: safe(async () => { if (P.Haptics) await P.Haptics.notification({ type: 'SUCCESS' }); }),
    /** Sicherung über das iOS-Teilen-Menü (z. B. „In Dateien sichern“). */
    shareFile: safe(async (name, text) => {
      const r = await P.Filesystem.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
      await P.Share.share({ title: 'Trainings-Sicherung', url: r.uri, dialogTitle: 'Sicherung speichern' });
      return true;
    }),
    /** Zusätzliche Kopie der Daten im App-Speicher (iOS darf den Web-Speicher bei Platzmangel leeren). */
    persist(json) {
      if (!isNative || !P.Filesystem) return;
      clearTimeout(persistTimer);
      persistTimer = setTimeout(safe(async () => { await P.Filesystem.writeFile({ path: BACKUP, data: json, directory: 'DATA', encoding: 'utf8' }); }), 800);
    },
    restore: safe(async () => {
      if (!P.Filesystem) return null;
      const r = await P.Filesystem.readFile({ path: BACKUP, directory: 'DATA', encoding: 'utf8' });
      return r && r.data ? String(r.data) : null;
    }),
  };
  window.Native = Native;
  if (isNative) {
    document.documentElement.classList.add('native');
    safe(async () => { if (P.StatusBar) await P.StatusBar.setStyle({ style: 'DARK' }); })(); // helle Schrift auf dunklem Grund
  }
})();
