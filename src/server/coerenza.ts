// [Codex] Controlli locali sulla risposta, indipendenti dal modello scelto.
const mesi = 'gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre'.split(' ');
const roma = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', year: 'numeric', month: 'numeric', day: 'numeric' });

/** Si sommano giorni di calendario, anche nelle notti di cambio dell'ora. */
export function dataRoma(ora: Date, delta: number) {
  const [g, m, a] = roma.format(ora).split('/').map(Number);
  const d = new Date(Date.UTC(a, m - 1, g + delta));
  return { giorno: d.getUTCDate(), mese: d.getUTCMonth() + 1, anno: d.getUTCFullYear() };
}
export function giornoRoma(ora: Date, delta: number) {
  const { giorno, mese, anno } = dataRoma(ora, delta);
  return `${giorno} ${mesi[mese - 1]} ${anno}`;
}

export const papaAttuale = (q: string) => /^(?:dimmi )?chi (?:è|e['’]) (?:oggi )?(?:il |l['’])(?:attuale |nuovo )?(?:papa|pontefice)(?: oggi| attuale| in carica)?[?.! ]*$/i.test(q.trim());
export const viaggio = (q: string) => /\b(?:passaporto|carta d['’]identità|documento scaduto)/i.test(q) && /\b(?:volare|viaggiare|imbarco|espatrio|aereo|frontiera)\b/i.test(q);

const dataScritta = /\b(\d{1,2})(?:\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\b|\/(\d{1,2})\b)(?:[\s/.\-]+(\d{4})\b)?/gi;
const cucina = /\b(?:cucin\w*|ricett\w*|cena|pranzo|piatto|menu|menù|mangiare)\b/i;
const animale = /\b(?:pollo|manzo|maiale|prosciutto|pancetta|guanciale|tonno|salmone|speck|bacon|salsiccia|tacchino|gamberi|acciughe|merluzzo|pesce|carne|vitello|bresaola|salame|trota|orata|ragù di carne)\b/gi;

export function vegetariano(q: string, ricordi: { testo: string }[]) {
  if (!cucina.test(q) || /\bnon sono (?:più )?vegetarian[oa]\b/i.test(q)) return false;
  return /\b(?:sono|ricetta|cena|pranzo|piatto|men[ùu]|dieta|pasto|opzione) vegetarian[oa]\b/i.test(q) ||
    ricordi.some(r => /^(?:(?:l['’]utente )?(?:è|sono) )?vegetarian[oa][.! ]*$/i.test(r.testo.trim()));
}

export function incongruenza(q: string, risposta: string, veg: boolean, ora: Date): string | null {
  const prosa = risposta.replace(/[*_]/g, '').split(/(?:^|\n)\s*(?:#{1,6}\s*)?fonti\s*:/i)[0];
  const t = prosa.replace(/\s+/g, ' ').trim();
  if (/^(?:【[^】]*】\s*)*$/.test(t)) return 'Manca il testo della risposta.';
  if (veg) {
    // Una negazione si estende agli ingredienti coordinati, non al piatto successivo.
    for (const frase of prosa.split(/[.!?;\n]|\b(?:ma|però|invece)\b/i)) {
      let fine = 0, escluso = false;
      for (const m of frase.matchAll(animale)) {
        const prima = frase.slice(fine, m.index);
        const dopo = frase.slice(m.index! + m[0].length);
        fine = m.index! + m[0].length;
        escluso = /\b(?:senza|evita(?:re)?|escludi|niente|non usare|non mangiare)\s*:?\s*(?:(?:il|la|lo|i|gli|le)\s+)?$/i.test(prima) ||
          (escluso && /^\s*,?\s*(?:(?:e|o|né|ed)\s+)?(?:(?:il|la|lo|i|gli|le)\s+)?$/i.test(prima));
        if (escluso || /^\s+(?:vegetal[ei]|vegan[oa]?|di soia)\b/i.test(dopo)) continue;
        return 'Proponi solo ingredienti vegetariani, senza carne o pesce.';
      }
    }
  }
  // Un predecessore può essere citato come tale. Non fissiamo il successore nel codice.
  const predecessore = /(?:^|\b(?:papa|pontefice|santo padre)(?: (?:attuale|in carica))?\s*(?:è|si chiama|:)\s*(?:papa )?)(?:francesco|bergoglio|benedetto xvi)\b/i;
  if (papaAttuale(q) && t.split(/[.!?]/).some(frase => predecessore.test(frase.trim()) &&
      !/^(?:francesco|bergoglio|benedetto xvi)\b.{0,30}\b(?:predecessore|precedente|morto|era|fu|pontificato)\b/i.test(frase.trim())))
    return 'Verifica il pontefice in carica presso la Santa Sede, non un predecessore.';
  const quando = q.match(/\b(?:domani|dopodomani|oggi|stasera|ieri)\b/gi);
  if (quando?.length === 1 && /\b(?:meteo|tempo|concert\w*|event\w*|spettacol\w*|previsioni|tv|programma\w*)\b|^e (?:dopo)?domani/i.test(q)) {
    const delta = ({ ieri: -1, domani: 1, dopodomani: 2 } as Record<string, number>)[quando[0].toLowerCase()] ?? 0;
    const attesa = dataRoma(ora, delta);
    // Una data esatta in premessa non convalida i singoli eventi di altri giorni.
    for (const frase of prosa.replace(/https?:\/\/\S+/g, '').split(/[.!?;\n]/)) {
      const date = [...frase.matchAll(dataScritta)];
      if (/\b(?:pubblicato|aggiornato|annullato|rinviato|nessun evento)\b/i.test(frase)) continue;
      if (date.some(m => Number(m[1]) !== attesa.giorno ||
        (m[2] ? mesi.indexOf(m[2].toLowerCase()) + 1 : Number(m[3])) !== attesa.mese ||
        (m[4] && Number(m[4]) !== attesa.anno)))
        return `Usa solo risultati per il ${giornoRoma(ora, delta)}. Se non ne trovi, dichiaralo.`;
    }
  }
  return null;
}
