// Serviti dalla stessa origine e caricati solo alla scelta di un PDF.
import { copyFileSync, mkdirSync } from 'node:fs';
const dir = 'public/lettore-pdf';
mkdirSync(dir, { recursive: true });
for (const nome of ['pdf', 'pdf.worker']) copyFileSync('node_modules/pdfjs-dist/legacy/build/' + nome + '.min.mjs', dir + '/' + nome + '.mjs');
copyFileSync('node_modules/pdfjs-dist/LICENSE', dir + '/LICENSE.txt');
