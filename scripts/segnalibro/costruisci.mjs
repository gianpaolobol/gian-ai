// Trasforma strumento.js nel segnalibro che l'app fa copiare: npm run segnalibro
import { readFileSync, writeFileSync } from 'node:fs';
import { minify } from 'terser';
const { code } = await minify(readFileSync(new URL('./strumento.js', import.meta.url), 'utf8'), { ecma: 2020, compress: { passes: 2, global_defs: { 'window.__gianaiProva': undefined, 'window.__gianaiEstensione': undefined } }, mangle: true, format: { ascii_only: true, quote_style: 1 } });
const url = `javascript:${encodeURI(code).replace(/#/g, '%23').replace(/'/g, '%27')}`;
const testo = `/** Creato da scripts/segnalibro/costruisci.mjs: non si modifica a mano. */\nexport const SEGNALIBRO = '${url}';\n`;
if (process.argv.includes('--prova')) { if (readFileSync('src/pagina/segnalibro.ts', 'utf8') !== testo) { console.error('Il segnalibro non è aggiornato: npm run segnalibro'); process.exit(1); } } else writeFileSync('src/pagina/segnalibro.ts', testo);
console.log(`segnalibro: ${url.length} caratteri`);
