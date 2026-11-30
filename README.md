# Gym Notes

Deutschsprachige, offline-fähige Trainings-App fürs iPhone – als Web-App (GitHub Pages) und als iOS-App (Capacitor).
Ohne Build-Schritt und ohne externe Bibliotheken in der Oberfläche. Daten liegen nur auf dem Gerät –
Sicherung über „Trainingspläne › Daten exportieren“.

Tests: `node tests/logic.test.js` (ohne Abhängigkeiten); `tests/ui.test.js` benötigt Playwright.

## iOS-App bauen (Mac)

Einmalig installieren:
1. **Xcode** aus dem Mac App Store (danach einmal öffnen, Lizenz bestätigen).
2. **Node.js** (LTS) von nodejs.org.
3. Repository holen: `git clone https://github.com/gym-notes-4821/notes-k7x29q.git` und `cd notes-k7x29q`.
4. `npm install`

App öffnen: `npm run ios` – baut den Ordner `www/`, kopiert ihn ins Xcode-Projekt und öffnet Xcode.

In Xcode (einmalig):
1. Links „App“ anklicken → Reiter **Signing & Capabilities** → **Team**: deinen Entwickler-Account wählen.
2. **Bundle Identifier** ist `de.gymnotes4821.app` (darf so bleiben, muss aber weltweit einmalig sein).
3. Oben als Ziel ein iPhone wählen (Simulator oder dein per Kabel verbundenes iPhone) → ▶︎ zum Testen.

Ins App Store hochladen:
1. Bei https://appstoreconnect.apple.com → **Apps › +** → Neue App: Plattform iOS, Name „Gym Notes“,
   Sprache Deutsch, Bundle-ID `de.gymnotes4821.app`, SKU z. B. `gymnotes1`.
2. In Xcode als Ziel **Any iOS Device (arm64)** wählen → Menü **Product › Archive**.
3. Im Fenster „Organizer“: **Distribute App › App Store Connect › Upload**.
4. In App Store Connect Texte, Screenshots und Datenschutzangaben aus `appstore/` eintragen,
   den Build auswählen und **Zur Prüfung einreichen**.

Neue Version: Änderungen machen → `npm run sync` → in Xcode bei „General“ **Version** (z. B. 1.1) und
**Build** erhöhen → erneut archivieren und hochladen.

Daten vom Home-Bildschirm-Web-App in die iOS-App übernehmen: In der Web-App „Daten exportieren“ →
in „Dateien“ sichern → in der iOS-App unter „Trainingspläne“ „Sicherung importieren“.
