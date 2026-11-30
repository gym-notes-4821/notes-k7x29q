// Kopiert die Web-App in den Ordner www/, den Capacitor in die iOS-App packt.
// Die Web-App selbst (GitHub Pages) läuft weiter direkt aus dem Hauptordner.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'www');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
for (const f of ['index.html', 'app.js', 'logic.js', 'native.js', 'styles.css', 'manifest.webmanifest'])
  if (fs.existsSync(path.join(root, f))) fs.copyFileSync(path.join(root, f), path.join(out, f));
for (const f of fs.readdirSync(path.join(root, 'icons'))) fs.copyFileSync(path.join(root, 'icons', f), path.join(out, 'icons', f));
console.log('www/ erstellt');
