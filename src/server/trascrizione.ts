import type { Ricordo } from '@/lib/ricordi-formato';

/** Una parte di ciò che Whisper restituisce con `verbose_json`. */
export type Segmento = { text?: string; no_speech_prob?: number; avg_logprob?: number };

/** Whisper legge al massimo 224 token: circa 600 caratteri lasciano margine. */
const SPAZIO_NOMI = 420;
const PAROLA = String.raw`(?=[\p{L}\d.'’-]*\p{Lu})[\p{L}\d][\p{L}\d.'’-]*`;
const MAIUSCOLA = new RegExp(String.raw`(?<=^|\s)${PAROLA}(?: ${PAROLA}){0,2}`, 'gu');

/** Nomi propri e sigle presenti nella memoria: sono le parole che la trascrizione sbaglia di più. */
export function nomiDaRicordi(ricordi: Ricordo[]): string[] {
  const nomi = new Set<string>();
  for (const { testo } of ricordi) {
    for (const [gruppo] of testo.matchAll(MAIUSCOLA)) {
      const nome = gruppo.replace(/[.'’-]+$/, '');
      const prima = testo.trimStart().startsWith(gruppo);
      // La prima parola è maiuscola per ortografia: vale solo se ha una maiuscola anche dentro (GitHub, PHP).
      if (nome.length < 3 || (prima && !/.\p{Lu}/u.test(nome.split(' ')[0]))) continue;
      nomi.add(nome);
    }
  }
  const scelti: string[] = [];
  let resto = SPAZIO_NOMI;
  for (const n of nomi) { if (n.length + 2 > resto) break; resto -= n.length + 2; scelti.push(n); }
  return scelti;
}

/** Un esempio di stile, non un comando: Whisper imita punteggiatura e grafia di ciò che legge qui. */
export const suggerimento = (nomi: string[]) =>
  `Ciao Gian AI, ho una domanda. Mi aiuti, per favore?${nomi.length ? ` Parliamo di ${nomi.join(', ')}.` : ''}`;

/** Frasi che Whisper inventa sul silenzio, imparate dai sottotitoli. */
const INVENTATE = /sottotitoli (?:creati|e revisione|a cura|di)|amara\.org|qtss/i;
const INVENTATE_DA_SOLE = /^(?:grazie (?:per aver guardato|per la visione|a tutti per la visione).*|iscriv\w+ al (?:nostro )?canale.*)$/i;

/** Toglie i pezzi senza parlato e le frasi inventate. Stringa vuota = non si è sentito nulla. */
export function ripulisci(testo: string, segmenti: Segmento[] | undefined, spunto: string): string {
  const buoni = segmenti?.length
    ? segmenti.filter((s) => !INVENTATE.test(s.text ?? '') && !((s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -1)).map((s) => s.text ?? '').join('')
    : INVENTATE.test(testo) ? '' : testo;
  const pulito = buoni.replace(/\s+/g, ' ').trim();
  const eco = pulito.length > 12 && spunto.includes(pulito);
  return INVENTATE_DA_SOLE.test(pulito) || eco ? '' : pulito;
}
