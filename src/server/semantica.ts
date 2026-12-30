// [Codex] Relazioni verificabili localmente prima della consegna. Per un
// eventuale nuovo tentativo usare solo istruzioni fisse, mai dati delle fonti.
import { giornoRoma } from './coerenza';

export function verificaSignificato(q: string, risposta: string, ora: Date) {
  const prosa = risposta.split(/(?:^|\n)\s*(?:#{1,6}\s*)?\**fonti\**\s*:/i)[0]
    .replace(/https?:\/\/\S+|[*_]/g, '').replace(/\s+/g, ' ').trim();
  const frasi = prosa.split(/[.!?;]+/);
  if (/\b(?:ricett\w*|cucin\w*|menu|menù|cena|pranzo|piatt\w*)/i.test(q) &&
      /\b(?:tutt[ei] (?:le ricette|i piatti|le proposte) |le ricette |i piatti )non (?:contengono|prevedono) (?:[^.!?]{0,60}\b)?derivati animali\b/i.test(prosa) &&
      frasi.some(f => !/\b(?:evita\w*|non|senza|sostitui\w*|vegetal[ei]|vegan\w*|di soia|di arachidi|di cacao|di mandorle)\b/i.test(f) &&
        /\b(?:con|aggiungi|usa|unisci) (?:il |le |del )?(?:uova|burro|parmigiano|ricotta|mozzarella)\b|\buova strapazzate\b/i.test(f)))
    return 'Distingui una dieta vegetariana da una vegana. Uova e latticini sono di origine animale.';
  if (/\bcodice civile\b|art\.?\s*873\b/i.test(q) && /\b(?:costruzioni|fabbricati|edifici)\b/i.test(q) &&
      frasi.some(f => !/\b(?:comunal\w*|local[ei]|regolament\w*|non|mai|errat\w*|sbagliat\w*)\b/i.test(f) &&
        /\b(?:la distanza|tale distanza|i (?:tre|3) metri)\b.{0,50}\b(?:si (?:calcola|misura)|deve essere (?:misurata|osservata)|vanno misurati) (?:a partire )?dal confine\b/i.test(f)))
    return 'Distingui la distanza tra fabbricati dalla distanza dal confine prevista da eventuali norme locali.';
  const giorni = q.match(/\b(?:oggi|stasera|domani|dopodomani|ieri)\b/gi);
  if (giorni?.length !== 1 || !/\b(?:notizie|eventi|meteo|tempo|concerti|previsioni|tv|programmi|spettacoli)\b|^e (?:dopo)?domani/i.test(q)) return null;
  const quando = giorni[0].toLowerCase();
  const data = giornoRoma(ora, ({ ieri: -1, domani: 1, dopodomani: 2 } as Record<string, number>)[quando] ?? 0);
  // Vincolo esplicito tra giorno relativo e data. Una data di pubblicazione
  // o di prevendita separata non è un errore.
  const legame = /\b(oggi|domani|dopodomani|stasera|ieri)\s*[(,:\-–]*\s*(?:(?:lunedì|martedì|mercoledì|giovedì|venerdì|sabato|domenica)\s+)?(\d{1,2}°? (?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre) \d{4})\b|\b(\d{1,2}°? (?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre) \d{4})\s*\((oggi|domani|dopodomani|stasera|ieri)\)/gi;
  for (const m of prosa.matchAll(legame)) {
    const scritta = (m[2] || m[3]).toLowerCase().replace('°', '').replace(/^0/, '');
    if ((m[1] || m[4]).toLowerCase() === quando && scritta !== data)
      return 'Correggi la data del giorno richiesto usando il calendario italiano.';
  }
  return null;
}

export function avverti(q: string, t: string) {
  if (!/\b(?:sindrome falloidea|amanita (?:falloide|phalloides)|intossicazione da funghi)\b/i.test(q)) return t;
  const avviso = 'Se sospetti un’ingestione, chiama subito il 112 o un Centro Antiveleni senza aspettare i sintomi.';
  return t.startsWith(avviso) ? t : avviso + '\n\n' + t;
}
