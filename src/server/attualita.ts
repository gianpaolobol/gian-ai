// [Codex] Le citazioni scritte dal modello non costituiscono prova.
import type { Fonte } from './ricerca';

const pulisci = (s: string) => s.replace(/[*_]/g, '').replace(/\s+/g, ' ').trim();

export function confermaNome(testo: string, fonti: Fonte[]) {
  const frase = pulisci(testo.split(/fonti\s*:/i)[0]);
  const nome = /(?:^|(?:[Pp]apa|[Pp]ontefice|è|da|:)\s+)(?:Papa )?([A-ZÀ-Ú][a-zà-ú]+(?: [A-Z][a-z]+)? [IVXLCDM]+)\b/.exec(frase)?.[1];
  if (!nome || /^(?:Benedetto XVI|Giovanni Paolo II)$/i.test(nome)) return false;
  const riscontro = new RegExp('\\b' + nome + '\\b(?!\\s+[IVXLCDM]+\\b)', 'i');
  return fonti.some(f => {
    if (!URL.canParse(f.url) || !/(^|\.)vatican(?:news)?\.va$/i.test(new URL(f.url).hostname)) return false;
    const estratto = pulisci(f.titolo + ' ' + f.testo);
    return /\b(papa|pontefice|santo padre|pontificato)\b/i.test(estratto) && riscontro.test(estratto);
  });
}

export function soloConferma(domande: string, testo: string) {
  const risposta = pulisci(testo.split(/fonti\s*:/i)[0]);
  return !/(?:quale|dove|che località|che città)/i.test(risposta) && /\b(meteo|tempo fa|previsioni|che tempo)\b/i.test(domande) &&
    /^(?:vuoi|ti interessa|intendi|mi (?:chiedi|confermi)|vorresti|desideri)\b[^.!?]+\?$/i.test(risposta);
}
