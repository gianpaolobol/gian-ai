// [Codex] Un totale verticale in fondo alla tabella termina alla riga precedente.
// Non riscrivere espressioni composte, riferimenti esterni o somme intermedie.
import { inizioTabella } from './testo';

const somma = /^(\s*(?:\*\*)?=\s*(?:SOMMA|SUM)\s*\(\s*\$?([A-Z]{1,3})\$?(\d+)\s*:\s*\$?\2\$?)(\d+)(\s*\)(?:\*\*)?\s*)$/i;
const indice = (s: string) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

export function sistemaTotali(testo: string) {
  const righe = testo.split('\n');
  let prima = true;
  for (let i = 0; i < righe.length; i++) {
    if (!righe[i].trim()) continue;
    if (/^\s*#{1,6}\s+/.test(righe[i])) { prima = true; continue; }
    const tabella = prima && inizioTabella(righe, i);
    prima = false;
    if (!tabella) continue;
    const inizio = i;
    i++;
    while (righe[i + 1]?.includes('|')) i++;
    const riga = i - inizio; // salta il separatore Markdown, intestazione in riga 1
    if (riga < 3) continue;
    const celle = righe[i].split(/(?<!\\)\|/);
    const base = celle[0].trim() ? 0 : 1;
    righe[i] = celle.map((c, j) => {
      const m = somma.exec(c);
      if (!m || indice(m[2]) !== j - base + 1 || +m[3] < 1 || +m[3] >= riga || +m[4] < riga) return c;
      return m[1] + (riga - 1) + m[5];
    }).join('|');
  }
  return righe.join('\n');
}
