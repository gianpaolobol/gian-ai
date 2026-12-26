/** Il markdown scritto dall'AI diventa blocchi neutri, da cui escono Word, PDF ed Excel. */
export type Tratto = { t: string; b?: boolean; i?: boolean; c?: boolean; url?: string };
export type Blocco =
  | { t: 'titolo'; livello: number; tratti: Tratto[] }
  | { t: 'testo'; tratti: Tratto[] }
  | { t: 'voce'; livello: number; numero: number | null; tratti: Tratto[] }
  | { t: 'tabella'; righe: Tratto[][][]; destra: boolean[] }
  | { t: 'codice'; righe: string[] }
  | { t: 'linea' } | { t: 'pagina' };

const SEGNI = /(\*\*(?=\S)[\s\S]+?\*\*|(?<![\w*])\*(?=[^\s*])[^*\n]+\*(?![\w*])|(?<!\w)_(?=\S)[^_\n]+_(?!\w)|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
export function tratti(testo: string, base: Omit<Tratto, 't'> = {}): Tratto[] {
  return testo.replace(/<br\s*\/?>/gi, ' ').split(SEGNI).flatMap((p): Tratto[] => {
    if (!p) return [];
    const link = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(p);
    if (link) return [{ ...base, t: link[1], url: link[2] }];
    if (/^\*\*[\s\S]+\*\*$/.test(p)) return tratti(p.slice(2, -2), { ...base, b: true });
    if (/^(\*[^*]+\*|_[^_]+_)$/.test(p) && p.length > 2) return tratti(p.slice(1, -1), { ...base, i: true });
    if (/^`[^`]+`$/.test(p)) return [{ ...base, t: p.slice(1, -1), c: true }];
    return [{ ...base, t: p.replace(/\\([*_`|#[\]])/g, '$1') }];
  });
}
export const nudo = (v: Tratto[]) => v.map((x) => x.t).join('').trim();

export const celle = (r: string) => r.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
const SEPARA = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
export const inizioTabella = (righe: string[], i: number) => righe[i].includes('|') && SEPARA.test(righe[i + 1] ?? '') && righe[i + 1].includes('-');

export function leggiBlocchi(testo: string): Blocco[] {
  const righe = testo.replace(/\r\n/g, '\n').split('\n'), b: Blocco[] = [];
  let par: string[] = [];
  const chiudi = () => { if (par.length) b.push({ t: 'testo', tratti: tratti(par.join(' ')) }); par = []; };
  for (let i = 0; i < righe.length; i++) {
    const r = righe[i];
    if (!r.trim()) { chiudi(); continue; }
    if (/^\s*```/.test(r)) { chiudi(); const c: string[] = []; while (++i < righe.length && !/^\s*```/.test(righe[i])) c.push(righe[i]); b.push({ t: 'codice', righe: c }); continue; }
    if (/^\s*(\\pagebreak|---\s*pagina\s*---|<<<PAGINA)\s*$/i.test(r)) { chiudi(); b.push({ t: 'pagina' }); continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(r)) { chiudi(); b.push({ t: 'linea' }); continue; }
    const titolo = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*$/.exec(r);
    if (titolo) { chiudi(); b.push({ t: 'titolo', livello: Math.min(3, titolo[1].length), tratti: tratti(titolo[2].replace(/\*\*/g, '')) }); continue; }
    if (inizioTabella(righe, i)) {
      chiudi(); const testa = celle(r), allinea = celle(righe[i + 1]).map((c) => /:$/.test(c) && !/^:/.test(c)), corpo: string[][] = []; i++;
      while (righe[i + 1]?.includes('|')) corpo.push(celle(righe[++i]));
      const tutte = [testa, ...corpo].map((c) => testa.map((_, j) => c[j] ?? ''));
      // Una colonna di soli numeri si legge meglio a destra, anche se l'AI non lo ha scritto.
      const numeri = testa.map((_, j) => corpo.length > 0 && corpo.every((c) => !c[j] || /^[*\s€$+-]*\d[\d.,\s]*\s*(€|%|\$|mq|m²|m|cm|mm|kg|g)?[*\s]*$/i.test(c[j])));
      b.push({ t: 'tabella', righe: tutte.map((c) => c.map((x) => tratti(x))), destra: testa.map((_, j) => allinea[j] || numeri[j]) }); continue;
    }
    const voce = /^(\s*)(?:[-*•+]|(\d+)[.)])\s+(.*)$/.exec(r);
    if (voce) {
      chiudi(); let t = voce[3];
      while (righe[i + 1]?.trim() && /^\s{2,}/.test(righe[i + 1]) && !/^\s*([-*•+]|\d+[.)])\s/.test(righe[i + 1])) t += ` ${righe[++i].trim()}`;
      b.push({ t: 'voce', livello: Math.min(3, Math.floor(voce[1].replace(/\t/g, '  ').length / 2)), numero: voce[2] ? Number(voce[2]) : null, tratti: tratti(t.replace(/^\[[ x]\]\s*/i, (x) => (/x/i.test(x) ? '☑ ' : '☐ '))) }); continue;
    }
    // Un a capo scritto dall'AI è voluto: indirizzi, intestazioni e firme restano su righe separate.
    par.push(r.trim().replace(/\\$/, '')); chiudi();
  }
  chiudi();
  return b;
}
export const xml = (t: string) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const TESTA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
