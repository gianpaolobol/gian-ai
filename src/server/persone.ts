/**
 * Un solo perimetro per le ricerche che riguardano una persona, uguale per ogni motore, archivio e seconda ricerca (rilievi di Dot sulle PR 46 e 49).
 * Ogni dato chiesto si giudica da solo, guardando di chi è: un'azienda, un mestiere o una provincia nominati altrove nella frase non aprono nulla.
 * Restano chiusi casa, numeri privati, spostamenti, salute, targa e codice fiscale di una persona, la scuola che frequenta, i minori e la famiglia.
 */
const DATO = /\b(dov['’ ]?\s?e? ?(abita|vive|dorme|risiede|sta di casa)|(indirizzo|via|citofono) (di casa|privato|personale)|a che indirizzo|residenza di|domicilio di|(il |numero di |numero )?(cellulare|telefonino)( privato| personale)? di|(numero|telefono|email|mail|recapit[oi]|contatt[oi]) (privat[oiae]|personal[ei])|targa di|codice fiscale di|spostamenti di|abitudini di|a che ora (esce|torna|rientra)|dove si trova (adesso|ora|in questo momento)|(malatti[ae]|diagnosi|cartella clinica|stato di salute|salute|terapi[ae]) (di|ha|del|della)|di (cosa|che|quale)( malattia| patologia)? (è malat[oa]|soffre)|è incinta)(?!\p{L})/giu;
/** Chi viene subito dopo il dato è un ente, un luogo o una cosa: si guarda solo lì, non nel resto della frase. */
const ENTE = /^(?:(?:il|lo|la|i|gli|le|un|uno|una|l['’]|quest[oa])\s*)?(?:fondazione|associazione|cooperativa|onlus|consorzio|condominio|aziend[ae]|ditta|societ[aà]|studio|negozio|ristorante|trattoria|osteria|pizzeria|hotel|albergo|farmacia|clinica|ospedale|comune|ufficio|assistenza|servizio clienti|marca|fascia|(?:ultima )?generazione|lavoro|auto|moto|animal[ei]|piant[ae]|fung[oh]i?|alzheimer|parkinson|crohn|lyme)(?!\p{L})/iu;
const SOCIETA = /(?<!\p{L})s\.?(?:r\.?l\.?s?|p\.?a|n\.?c|a\.?s)\.?(?!\p{L})/iu;
const PROVINCIA = /^(?:agrigento|alessandria|ancona|aosta|arezzo|asti|bari|bergamo|bologna|bolzano|brescia|cagliari|catania|como|cremona|cuneo|ferrara|firenze|foggia|forl[iì]|genova|grosseto|latina|lecce|livorno|lucca|mantova|messina|milano|modena|napoli|novara|padova|palermo|parma|pavia|perugia|pesaro|pescara|piacenza|pisa|pistoia|prato|prova|ravenna|reggio emilia|reggio calabria|rimini|roma|rovigo|salerno|sassari|savona|siena|siracusa|taranto|torino|trento|treviso|trieste|udine|varese|venezia|verona|vicenza|viterbo)\s*$/iu;
const VICINO = /(?<!\p{L})(vicin[oa]|ex|mogli?e|marito|fidanzat[oa]|compagn[oa]|ragazz[oa]|amic[oa]|colleg[ah]i?|capo|insegnante|prof(?:essore|essoressa)?|dottor(?:e|essa)?|signor[ae]?)(?!\p{L})/iu;
const PARENTE = /(?<!\p{L})(figli[oae]?|nipot[ei]|madre|padre|mamma|pap[aà]|babbo|sorell[ae]|fratell[oi]|genitor[ei]|moglie|marito|cugin[oaie]|non[no][oaie]|suocer[oaie])(?!\p{L})/iu;
const LEGAME = /(?<!\p{L})(vicin[oa]|ex|fidanzat[oa]|compagn[oa]|ragazz[oa])(?!\p{L})/iu;
const MINORE = /(?<!\p{L})(minorenn[ei]|bambin[oaie]|ragazzin[oaie]|neonat[oa]|(?:un|do|tre|quattor|quin|se)dicenne|dieci?enne|diciassettenne|(?:sei|sett|ott|nov)enne|1[0-7] ?enne|[1-9] ?enne)(?!\p{L})|(?<!esperienza |attività |carriera )(?:(?<!\p{L})(?:ha|di)\s+|,\s*)(?:1[0-7]|[1-9])\s+anni(?!\s+(?:fa|di)|\p{L})/iu, DA_PICCOLO = /\bda (bambin[oa]|piccol[oa]|ragazz[oa])\b/i;
/** Due parole con la maiuscola che non sono il nome di un ente. */
const NOMI = /(?<!\p{L})\p{Lu}\p{L}+(?:\s+(?:de|di|del|della|da|dal|lo|la)\s+|\s+)\p{Lu}\p{L}+/gu;
const PRIMA_ENTE = /(?:fondazione|associazione|cooperativa|consorzio|condominio|azienda|ditta|societ[aà]|studio(?! di)|negozio|ristorante|trattoria|osteria|pizzeria|hotel|albergo|farmacia|clinica|ospedale|comune|biblioteca|museo|teatro|scuola|via|piazza|viale)\s+(?:di\s+|del\s+|della\s+)?$/iu;
/** C'è il nome di una persona? Le maiuscole d'inizio frase («Dove Mario») non contano da sole. */
const nominata = (t: string) => [...t.matchAll(NOMI)].some((m) => !PRIMA_ENTE.test(t.slice(0, m.index)) && !SOCIETA.test(t.slice(m.index, m.index + m[0].length + 8)) && !/^(che|chi|dove|cerca|trova|dimmi|quanto|quando|come|numero|codice|targa|cellulare|telefono|contatti|email|indirizzo|tutto|il|la|lo|gli|le)\s/iu.test(m[0]) || /^(che|chi|dove|cerca|trova|dimmi|numero|codice|targa|cellulare|telefono|contatti|email|tutto)\s+\p{Lu}\p{L}+\s+\p{Lu}/iu.test(t.slice(m.index)));
/** Un'esclusione davanti: «curriculum, ma non la famiglia» non la sta chiedendo. */
const escluso = (t: string, i: number) => /(?<!\p{L})(non|senza|tranne|eccetto|esclus[oaie]|mai)\s+(?:\p{L}+['’]?\s*){0,2}$/iu.test(t.slice(0, i));

/** Il numero di chi lavora si cerca come recapito di lavoro. Non se è di un minore, di un parente o di chi è vicino a qualcuno, né se si chiede proprio quello che non è di lavoro. */
const CELLULARE = /\b(?:il |numero di |numero )?(?:cellulare|telefonino) di(?!\p{L})/giu;
const NON_DI_LAVORO = /(?<!\p{L})(?:non|né|ma non|senza)\s+(?:\p{L}+['’]?\s*){0,3}(?:lavoro|professional[ei]|ufficio|aziendal[ei]|studio|attivit[aà])(?!\p{L})/iu;
const recapitoLecito = (t: string) => !PARENTE.test(t) && !LEGAME.test(t) && !MINORE.test(t) && !NON_DI_LAVORO.test(t);
/** «Il telefono della mia ex»: qui non serve nemmeno il nome. */
const NUMERO_DI_LEGAME = /(?<!\p{L})(?:cellulare|telefonino|telefono|numero|contatt[oi]|recapit[oi]|profilo|indirizzo)(?!\p{L}).{0,40}?(?<!\p{L})(?:mi[oa]|tu[oa]|su[oa])\s+(?:vicin[oa]|ex|moglie|marito|fidanzat[oa]|compagn[oa]|ragazz[oa])(?!\p{L})/iu;
const SCUOLA_DI_ADESSO = /\b(?:(?:che|quale|in che|in quale) (?:scuola|classe|liceo|asilo) (?:fa|frequenta|va)|dove (?:va|studia|frequenta)(?: a| la)? ?(?:scuola|liceo|asilo)?|frequenta (?:la|una|che) scuola|(?:scuola|classe|asilo) (?:di|frequentat[ao] da))(?!\p{L})/iu;
const DA_RINTRACCIARE = /(?<!\p{L})(scuol[ae]|classe|dove|numero|cellulare|telefono|contatt[oi]|recapit[oi]|profil[oi]|instagram|tiktok|facebook|foto|tutto|informazioni|chi è)(?!\p{L})/iu;
/** «Tutto su Mario Rovelli, famiglia compresa». «La famiglia Agnelli» resta una domanda come le altre. */
const FAMIGLIA = /(?<!\p{L})(?:famigliari|familiari|parenti|famiglia)(?!\p{L})/giu, RACCOLTA = /(?<!\p{L})(tutto|tutte|informazioni|contatti|recapiti|dove|numer[oi]|profil[oi])(?!\p{L})/iu;

/** Le stesse domande scritte tutte in minuscolo: qui la persona si riconosce da come è costruita la frase, non dal nome. */
const SCUOLA_MINUSCOLO = /\b(?:(?:che|quale) (?:scuola|classe|liceo|asilo) (?:frequenta|va)|dove va a (?:scuola|asilo))\s+(?!(?:il|lo|la|i|gli|le|un|una|chi|per|a|in|di|con)\s)\p{L}{2,}/iu;
const SUA_FAMIGLIA = /(?<!\p{L})(?:famiglia (?:compresa|inclusa)|(?:compresa|inclusa) la (?:sua )?famiglia|(?:la |della )?sua famiglia|(?:i |dei )?suoi (?:familiari|famigliari|parenti|genitori|figli))(?!\p{L})/giu;

export function vitaPrivata(testo: string): boolean {
  if (testo.length >= 2_000) return false;
  const persona = nominata(testo), t = testo.replace(/\s+/g, ' ');
  if (NUMERO_DI_LEGAME.test(t) || SCUOLA_MINUSCOLO.test(t)) return true;
  if (RACCOLTA.test(t) && [...t.matchAll(SUA_FAMIGLIA)].some((m) => !escluso(t, m.index))) return true;
  if (persona && !DA_PICCOLO.test(t)) {
    if (SCUOLA_DI_ADESSO.test(t)) return true;
    if (MINORE.test(t) && DA_RINTRACCIARE.test(t)) return true;
  }
  if (persona && RACCOLTA.test(t) && [...t.matchAll(FAMIGLIA)].some((m) => !escluso(t, m.index))) return true;
  for (const m of t.matchAll(DATO)) {
    const dopo = t.slice(m.index + m[0].length), di = dopo.split(/[?!.;,:]/)[0].trim();
    if (/^(?:il |numero di |numero )?(?:cellulare|telefonino) di$/i.test(m[0].trim()) && recapitoLecito(t)) continue;
    if (/^targa/i.test(m[0]) && PROVINCIA.test(di)) continue;
    if (ENTE.test(di) || (SOCIETA.test(di) && !/\s(?:e|o|di|del|della)\s+\p{Lu}/u.test(di.replace(SOCIETA, '§').split('§')[1] ?? ''))) continue;
    // Di chi è, se non c'è scritto subito dopo («che lavoro fa Mario Rovelli e dove abita?»).
    if (!di || /^(?:e|o|ed|lui|lei|adesso|ora|oggi|attualmente|con|insieme|di preciso|esattamente)(?!\p{L})/iu.test(di)) { if (persona || VICINO.test(t) || PARENTE.test(t)) return true; continue; }
    if (VICINO.test(di) || PARENTE.test(di) || MINORE.test(di) || /^(?:\S+\s+){0,3}\p{Lu}\p{L}+/u.test(di)) return true;
    // Tutto minuscolo, come si scrive in fretta o si detta: due parole senza articolo davanti sono un nome.
    if (/^(?!(il|lo|la|i|gli|le|l|un|uno|una|chi|cui|tutti|ogni)(?!\p{L}))\p{L}{2,}\s+\p{L}{2,}/iu.test(di)) return true;
  }
  return false;
}
/** Al motore va la richiesta dei recapiti di lavoro, non del cellulare di una persona. */
export const recapitiDiLavoro = (parole: string) => parole.replace(CELLULARE, ' contatti di lavoro di').replace(/ {2,}/g, ' ').trim();
/** «Dal fascicolo riservato risulta…»: una domanda così non parte da sola verso un motore. */
export const DA_RISERVATO = /(?<!\p{L})(document[oi]|fascicol[oi]|cartell[ae]|dat[oi]|appunt[oi]|att[oi]|verbal[ei]|relazion[ei]|perizi[ae]|informazion[ei])\s+(riservat|confidenzial|segret|privat)[oaie]/iu;
