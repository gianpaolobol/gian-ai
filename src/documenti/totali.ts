// [Codex] Un totale verticale in fondo alla tabella termina alla riga precedente.
// Non riscrivere espressioni composte, riferimenti esterni o somme intermedie.
import { celle, inizioTabella, nudo, tratti } from './testo';

const somma = /^(\s*(?:\*\*)?=\s*(?:SOMMA|SUM)\s*\(\s*\$?([A-Z]{1,3})\$?(\d+)\s*:\s*\$?\2\$?)(\d+)(\s*\)(?:\*\*)?\s*)$/i;
const indice = (s: string) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

type Riga = { valori: string[]; testa?: boolean };
type Scheda = { nome: string; righe: Riga[] };

// Lo stesso parser genera il testo corretto e le celle per l'anteprima e il file.
export function analizzaFogli(testo: string) {
  const righe = testo.replace(/\r\n/g, '\n').split('\n'), fogli: Scheda[] = [];
  const nuovo = (nome: string): Scheda => {
    const f: Scheda = { nome, righe: [] };
    fogli.push(f);
    return f;
  };
  for (let i = 0; i < righe.length; i++) {
    const r = righe[i], titolo = /^\s*#{1,6}\s+(.*)$/.exec(r);
    if (!r.trim() || /^\s*\x60{3}/.test(r)) continue;
    if (titolo) { nuovo(nudo(tratti(titolo[1]))); continue; }
    const foglio = fogli.at(-1) ?? nuovo('Foglio 1');
    const tabella = inizioTabella(righe, i);
    if (foglio.righe.length && (tabella || !r.includes('|'))) foglio.righe.push({ valori: [] });
    if (!tabella) {
      foglio.righe.push({ valori: r.includes('|') ? celle(r) : [r.replace(/^\s*[-*•]\s+/, '')] });
      continue;
    }
    const valori = celle(r);
    foglio.righe.push({ valori, testa: true });
    i++;
    while (righe[i + 1]?.includes('|')) {
      i++;
      const riga = foglio.righe.length + 1;
      if (!righe[i + 1]?.includes('|')) {
        const parti = righe[i].split(/(?<!\\)\|/);
        const base = parti[0].trim() ? 0 : 1;
        righe[i] = parti.map((c, j) => {
          const col = j - base + 1;
          if (col < 1 || col > valori.length || !c.includes('=')) return c;
          const formula = nudo(tratti(c.trim()));
          const m = somma.exec(formula);
          if (!m || indice(m[2]) !== col || +m[3] < 1 || +m[3] >= riga || +m[4] < riga) return c;
          return c.replace(formula, () => m[1] + (riga - 1) + m[5]);
        }).join('|');
      }
      foglio.righe.push({ valori: celle(righe[i]).slice(0, valori.length) });
    }
  }
  return { fogli, testo: righe.join('\n') };
}
export const sistemaTotali = (testo: string) => analizzaFogli(testo).testo;
