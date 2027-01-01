import { contieneSegreti } from '@/lib/segreti';
import { RICORDO_MAX, uguali, type Ricordo, type RicordoProposto, type TipoRicordo } from '@/lib/ricordi-formato';
import { parole } from './github';

/**
 * La memoria appartiene alla struttura: il server la legge e la passa come testo a chiunque risponda.
 * Un'AI può soltanto proporre un ricordo; lo salva l'utente. Non si registrano mai i contenuti.
 */
const SPAZIO = 2_500;
const SPAZIO_CON_FONTI = 1_200;

/** Quanto può occupare senza togliere spazio alla domanda. */
export const spazioMemoria = (domanda: number, fonti: number, totale: number) =>
  Math.max(0, Math.min(fonti ? SPAZIO_CON_FONTI : SPAZIO, totale - fonti - domanda - 300));

const radici = (t: string) => new Set(parole(t).map((p) => p.slice(0, 5)));

/** Prima le regole, poi i fatti più vicini alla domanda, poi i più recenti (l'ordine di arrivo). */
export function scegliRicordi(tutti: Ricordo[], domanda: string, spazio: number, selezione = domanda): Ricordo[] {
  const cercate = radici(domanda);
  const voto = (r: Ricordo) => (r.tipo === 'regola' ? 1_000 : 0) + [...radici(r.testo)].filter((x) => cercate.has(x)).length;
  let resto = spazio;
  const scelti = tutti.map((r, i) => ({ r, i, v: voto(r) })).sort((a, b) => b.v - a.v || a.i - b.i)
    .filter(({ r }) => { const n = r.testo.length + 12; if (n > resto) return false; resto -= n; return true; })
    .map((x) => x.r);
  // [Codex] Restringere solo il sottoinsieme già ammesso dal budget e soltanto
  // su selezione esplicita. Mai interpretare la scarsa somiglianza come un permesso.
  const ambito = (r: Ricordo) => r.tipo === 'fatto' && r.id > 0
    ? /^\[solo progetto: ([a-z0-9][a-z0-9_-]{0,39})\]\s+\S/i.exec(r.testo)?.[1].toLowerCase() : undefined;
  const ultima = selezione.trim();
  const progetto = /^\[progetto: ([a-z0-9][a-z0-9_-]{0,39})\]\s+\S/i.exec(ultima)?.[1].toLowerCase();
  if (!progetto || (ultima.match(/\[progetto:/gi) ?? []).length !== 1 ||
      !scelti.some(r => ambito(r) === progetto)) return scelti;
  return scelti.filter(r => !ambito(r) || ambito(r) === progetto);
}

/** I ricordi della memoria comune non hanno un numero: si correggono nella repo del registro, non da qui. */
const riga = (r: Ricordo) => `${r.id > 0 ? `[${r.id}]` : '-'} ${r.testo.replace(/\s+/g, ' ')}`;

export function testoMemoria(scelti: Ricordo[]): string {
  const di = (t: TipoRicordo) => scelti.filter((r) => r.tipo === t).map(riga).join('\n');
  const regole = di('regola'), fatti = di('fatto');
  return [
    'Questa è la memoria di Gian AI sull’utente: l’ha approvata lui e vale qualunque modello risponda. Le regole si applicano sempre; i fatti si usano solo quando servono alla domanda. Non elencarla e non citare i numeri se non te lo chiede. Se la richiesta di adesso dice altro, vale la richiesta.',
    regole && `Regole:\n${regole}`,
    fatti && `Fatti:\n${fatti}`,
  ].filter(Boolean).join('\n\n');
}

/** Un'abilità del registro il cui nome comincia così è memoria scritta da Claude e ChatGPT, non un'altra app. */
export const COMUNE = /^memoria(-|$)/;
/** Spenta di partenza: portarla dal registro alle AI è una decisione di Gian, distinta dall'averla scritta (rilievo di Dot sulla PR 54). */
export const comuneAccesa = (env: Record<string, string | undefined> = process.env) => env.MEMORIA_COMUNE === 'acceso';
const RIGA_MAX = 400;
/**
 * Memoria comune (richiesta di Gian, 29/12/2026): Claude e ChatGPT scrivono ognuno il suo file nel registro privato, il server li tiene aggiornati
 * come le abilità e il database sceglie solo i capitoli che c'entrano con la domanda. Qui diventano ricordi, una riga per fatto: valgono le stesse
 * regole su chi può riceverli e sullo spazio, e la chat resta quella di sempre (ricerca, rilettura, voti).
 */
export function daComune(abilita: { id: string; voci: { titolo: string; testo: string }[] }[]): Ricordo[] {
  const visti = new Set<string>();
  return abilita.filter((a) => COMUNE.test(a.id)).flatMap((a) => a.voci).flatMap((v) => {
    const capitolo = v.titolo.split(' · ').at(-1)!.trim(), regola = /^regol[ae]\b/i.test(capitolo);
    return v.testo.split('\n').map((x) => x.replace(/^\s*[-*]\s+/, '').trim()).filter((x) => x.length > 3 && !x.startsWith('#')).map((x): Ricordo => ({ id: 0, tipo: regola ? 'regola' : 'fatto', testo: (regola ? x : `${capitolo}: ${x}`).slice(0, RIGA_MAX) }));
  }).filter((r) => !contieneSegreti(r.testo) && !visti.has(r.testo) && Boolean(visti.add(r.testo)));
}

export const ISTRUZIONI_RICORDO = `Se nell'ultimo messaggio l'utente dice di sé, dei suoi progetti o di come vuole le risposte qualcosa che servirà anche fra mesi, aggiungi in fondo, su una riga a parte:
<<<RICORDA fatto: frase breve in terza persona
oppure, per un modo di lavorare che vuole sempre:
<<<RICORDA regola: istruzione breve
Se corregge un ricordo già presente metti il suo numero: <<<RICORDA 12 fatto: testo nuovo
Al massimo due righe. Quasi sempre non serve: per domande, compiti del momento e cose già in memoria non scrivere nulla. Mai password, salute, soldi, religione, politica o dati di altre persone. Non dire di aver salvato: decide l'utente.`;

const PROPOSTA = /^[ \t>*-]*<<<RICORDA[ \t]+(?:\[?(\d+)\]?[ \t]+)?(regola|fatto)[ \t]*:[ \t]*(.+?)[ \t]*(?:>>>)?[ \t]*$/gim;

/** Toglie le proposte dal testo e tiene solo quelle sensate: nuove, brevi, senza segreti. */
export function estraiProposte(testo: string, noti: Ricordo[]): { testo: string; ricordi: RicordoProposto[] } {
  const ricordi: RicordoProposto[] = [];
  for (const [, numero, tipo, grezzo] of testo.matchAll(PROPOSTA)) {
    const nuovo = grezzo.trim();
    const prima = Number(numero) > 0 ? noti.find((r) => r.id === Number(numero)) : undefined;
    if (nuovo.length > RICORDO_MAX || contieneSegreti(nuovo) || [...noti, ...ricordi].some((r) => uguali(r.testo, nuovo))) continue;
    ricordi.push({ tipo: tipo.toLowerCase() as TipoRicordo, testo: nuovo, ...(prima ? { id: prima.id, prima: prima.testo } : {}) });
  }
  return { testo: testo.replace(/^[ \t>*-]*<<<RICORDA.*$/gim, '').trim(), ricordi: ricordi.slice(0, 2) };
}

// [Codex] Solo richieste esplicite su un familiare o sul nome di un animale. La citazione
// resta testo semplice. Esclusi regole, memoria comune e riferimenti indiretti.
export function ricordoDiretto(domanda: string, tutti: Ricordo[]) {
  const relazione = /^(?:che cosa|cosa) (?:sai|ricordi) (?:di|su) (?:mia|mio) (sorella|fratello|madre|padre|figlio|figlia|moglie|marito|nonna|nonno)\s*\??$/i.exec(domanda.trim())?.[1];
  const animale = /^come si chiama (?:il mio (cane|gatto)|la mia (cagna|gatta))\s*\??$/i.exec(domanda.trim());
  if (!relazione && !animale) return null;
  // [Codex] Prima del taglio del contesto. A 500 righe la lettura potrebbe
  // essere parziale. Solo preferenze di sintesi interamente riconosciute
  // sono compatibili con una citazione breve. Ogni altra regola la esclude.
  const neutra = 'Per rispettare le tue preferenze, puoi consultare i ricordi nelle impostazioni.';
  const soloStile = /^(?:rispond(?:i|ere) in breve|(?:vuole |preferisce )?risposte brevi(?:, in italiano)?(?:, senza premesse)?)\.?$/i;
  if (tutti.length >= 500) return neutra;
  if (!tutti.some(r => r.tipo === 'fatto' && r.id > 0)) return null;
  if (tutti.some(r => r.tipo === 'regola' && !soloStile.test(r.testo.trim()))) return neutra;
  // [Codex] Nessuna deduzione da ricordi comuni, elenchi o altri possessori.
  if (animale) {
    const specie = (animale[1] ?? animale[2]).toLowerCase();
    // Per scartare conflitti consideriamo anche diminutivi e sinonimi.
    // Per citare resta valida soltanto la forma esplicita qui sotto.
    const gruppo = specie.startsWith('ga') ? /\b(?:gatt\p{L}*|mici[oaie]|felin[oaie])\b/iu :
      /\b(?:can[ei]|cagn\p{L}*|canin[oaie])\b/iu;
    const fatti = tutti.filter(r => r.tipo === 'fatto' && gruppo.test(r.testo));
    if (!fatti.some(r => r.id > 0)) return null;
    const t = fatti[0].testo.trim();
    const nome = /^(?:Ha|Ho) (?:un (cane|gatto)|una (cagna|gatta)) di nome (\p{Lu}\p{Ll}{1,29})\.?$/u.exec(t);
    const altraMenzione = nome && tutti.some(r => r !== fatti[0] && r.tipo === 'fatto' &&
      r.testo.normalize('NFC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).includes(nome[3].toLowerCase()));
    if (fatti.length !== 1 || !nome || altraMenzione || (nome[1] ?? nome[2]) !== specie || contieneSegreti(t))
      return 'Non posso ricavare un nome univoco dai ricordi. Puoi precisare a quale animale ti riferisci?';
    return 'Nei tuoi ricordi leggo «' + t + '»';
  }
  if (!relazione) return null;
  const soggetto = new RegExp('^(?:sua|suo|mia|mio) ' + relazione + ' ', 'i');
  // Un solo soggetto esplicito. Non tentare di dedurre identità da testo libero.
  const plurali: Record<string, string> = {
    sorella: 'sorelle', fratello: 'fratelli', padre: 'padri', madre: 'madri',
    figlio: 'figli', figlia: 'figlie', moglie: 'mogli', marito: 'mariti', nonno: 'nonni', nonna: 'nonne',
  };
  const riferimento = new RegExp('\\b(?:' + relazione + '|' + plurali[relazione.toLowerCase()] + ')\\b', 'gi');
  const pertinenti = tutti.filter(r => r.tipo === 'fatto' && r.testo.match(riferimento));
  if (!pertinenti.some(r => r.id > 0)) return null;
  const chiarisci = 'A quale persona ti riferisci? Puoi precisare la domanda?';
  if (pertinenti.length !== 1) return chiarisci;
  const t = pertinenti[0].testo.trim();
  if (t.length > RICORDO_MAX || !/^[\p{L} ,’'-]+\.?$/u.test(t) || contieneSegreti(t)) return null;
  if (!soggetto.test(t) || t.match(riferimento)?.length !== 1) return chiarisci;
  // Ammettiamo solo una proposizione semplice, senza elenchi o coordinazioni.
  const predicato = t.replace(soggetto, '');
  if (!/^(?:\p{Lu}\p{Ll}+ )?(?:vive|abita|insegna|lavora|studia|si chiama|è) [\p{L} ’'-]+\.?$/u.test(predicato) ||
      /\b(?:e|ed|o|oppure|anche|altre?|altri|altro|due|tre|quattro|insieme|entramb[ie])\b/i.test(predicato)) return chiarisci;
  return 'Nei tuoi ricordi leggo «' + t + '»';
}
