// Prepara la cartella da caricare in Chrome e il suo zip: npm run estensione  (in dist/)
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const APP = 'https://gian-ai.expo.app';
/** `app` e `siti` servono solo alle prove: indirizzi finti al posto di quelli veri. */
export function costruisci(dove, app = APP, siti = []) {
  rmSync(dove, { recursive: true, force: true }); mkdirSync(dove, { recursive: true }); cpSync('estensione', dove, { recursive: true });
  // Uno strumento solo per segnalibro ed estensione.
  cpSync('scripts/segnalibro/strumento.js', path.join(dove, 'strumento.js'));
  if (app !== APP) {
    const p = path.join(dove, 'pannello.js'), m = path.join(dove, 'manifest.json'), j = JSON.parse(readFileSync(m, 'utf8'));
    writeFileSync(p, readFileSync(p, 'utf8').replace(`'${APP}'`, `'${app}'`)); j.host_permissions = [`${app}/*`, ...siti]; writeFileSync(m, JSON.stringify(j));
  }
  return dove;
}
if (process.argv[1]?.endsWith('estensione/costruisci.mjs')) {
  const d = costruisci('dist/Gian AI estensione'); rmSync('dist/Gian AI estensione.zip', { force: true });
  execFileSync('zip', ['-qr', 'Gian AI estensione.zip', 'Gian AI estensione'], { cwd: 'dist' }); console.log(`pronta: ${d}.zip`);
}
