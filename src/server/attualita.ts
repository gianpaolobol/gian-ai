// [Codex] Le citazioni scritte dal modello non costituiscono prova.
import type { Fonte } from './ricerca';

const pulisci = (s: string) => s.replace(/[*_]/g, '').replace(/\s+/g, ' ').trim();

export function confermaNome(testo: string, fonti: Fonte[]) {
  const frase = pulisci(testo.split(/fonti\s*:/i)[0]);
  // Una sola identità e una dichiarazione attuale nella stessa frase.
  // Una pagina biografica o d'archivio può contenere nomi di più pontefici.
  const nomi = (s: string) => new Set([...s.matchAll(/\b([A-ZÀ-Ú][a-zà-ú]+(?: [A-Z][a-z]+)? [IVXLCDM]+)\b/g)]
    .map(m => m[1].replace(/^(?:Papa|Pontefice|Padre|Oggi) /, '')));
  const candidati = nomi(frase);
  if (candidati.size !== 1) return false;
  const [nome] = candidati;
  return fonti.some(f => {
    if (!URL.canParse(f.url) || !/(^|\.)vatican(?:news)?\.va$/i.test(new URL(f.url).hostname)) return false;
    return [f.titolo, f.testo].some(t => pulisci(t).split(/[.!?;]/).some(parte => {
      const citati = nomi(parte);
      return citati.size === 1 && citati.has(nome) &&
        /\b(?:papa|pontefice|santo padre)\b/i.test(parte) &&
        /\b(?:attuale|attualmente|in carica|regnante)\b/i.test(parte) &&
        !/\b(?:non|era|fu|storico|precedente|predecessore|successore|morto|dal .+ al|\d{4}\s*[-–]\s*\d{4})\b/i.test(parte);
    }));
  });
}

export function soloConferma(domande: string, testo: string) {
  const risposta = pulisci(testo.split(/fonti\s*:/i)[0]);
  return !/(?:quale|dove|che località|che città)/i.test(risposta) && /\b(meteo|tempo fa|previsioni|che tempo)\b/i.test(domande) &&
    /^(?:vuoi|ti interessa|intendi|mi (?:chiedi|confermi)|vorresti|desideri)\b[^.!?]+\?$/i.test(risposta);
}
