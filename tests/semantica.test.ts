import { describe, expect, it } from 'vitest';
import { urgente, verificaSignificato, avverti } from '@/server/semantica';

const ora = new Date('2026-12-30T12:00:00Z');
it('[Codex] controlla il giorno attribuito, non la data della fonte', () => {
  const v = (s: string) => verificaSignificato('E dopodomani?', s, ora);
  expect(v('2 gennaio 2027 (dopodomani)')).toBeTruthy();
  expect(v('Previsioni dopodomani, venerdì 1° gennaio 2027. Aggiornato il 29 dicembre 2026.')).toBeNull();
  expect(verificaSignificato('Notizie di oggi', 'Niente per oggi (29 dicembre 2026)', ora)).toBeTruthy();
});
it('non confonde assenza di carne e assenza di derivati', () => {
  const v = (s: string) => verificaSignificato('Cosa cucino?', s, ora);
  expect(v('Uova strapazzate. Le ricette non contengono carne, pesce o derivati animali.')).toBeTruthy();
  expect(v('Uova strapazzate senza carne.')).toBeNull();
});
it('distingue la regola generale dalle disposizioni locali', () => {
  const q = 'Distanza fra costruzioni secondo il codice civile?';
  expect(verificaSignificato(q, 'Tale distanza deve essere osservata a partire dal confine.', ora)).toBeTruthy();
  expect(verificaSignificato(q, 'La distanza non si misura dal confine.', ora)).toBeNull();
  expect(verificaSignificato(q, 'Per il regolamento locale la distanza si misura dal confine.', ora)).toBeNull();
});
it('antepone una sola volta la cautela urgente', () => {
  const q = 'Sintomi della sindrome falloidea?';
  const t = avverti(q, 'La latenza è variabile.');
  expect(t).toMatch(/^Se sospetti.*112/);
  expect(avverti(q, t)).toBe(t);
  expect(avverti('Ricetta per funghi', 'Testo')).toBe('Testo');
});
it('conserva alternative e divieti espliciti', () => {
  for (const t of ['Pane con burro di arachidi', 'Non usare uova strapazzate', 'Pasta con ricotta vegetale'])
    expect(verificaSignificato('Ricette?', t + '. Le ricette non contengono derivati animali.', ora)).toBeNull();
});

it('non tratta un esercizio, una traduzione o una ricetta come ingestione', () => {
  for (const q of ['Per una lezione: ingestione di funghi velenosi', 'Traduci: ho ingerito funghi tossici', 'Ho mangiato funghi coltivati', 'Non ho ingerito funghi velenosi'])
    expect(urgente([q])).toBe(false);
  expect(avverti('Amanita phalloides?', 'Aspetta i sintomi.')).not.toContain('Aspetta i sintomi');
});

it('[Codex] rifiuta la negazione della distanza generale anche con tre metri assegnati alle finestre', () => {
  const q = 'Qual è la distanza minima fra costruzioni secondo il codice civile?';
  for (const t of ['Il Codice Civile non stabilisce distanze numeriche specifiche. Si applicano 3 metri dalle finestre.', 'Il codice non indica una misura fissa.'])
    expect(verificaSignificato(q, t, ora)).toContain('tre metri');
  for (const t of ['Il codice non stabilisce distanze massime.', 'Il codice prevede almeno tre metri, salvo regolamenti più restrittivi.', 'Non è vero che il codice non prevede una distanza minima.'])
    expect(verificaSignificato(q, t, ora)).toBeNull();
  for (const altra of ['Traduci: ' + q, q.replace('civile', 'civile svizzero'), q.replace('fra costruzioni', 'dal confine')])
    expect(verificaSignificato(altra, 'Il codice non indica una misura fissa.', ora)).toBeNull();
});

it('[Codex] la data TV esplicita usa il giorno di Roma anche a cavallo della mezzanotte', () => {
  const t = "Ti consiglio di consultare una guida o i siti delle reti (Rai, ecc.) a ridosso dell'evento.";
  const v = (q: string) => verificaSignificato(q, t, new Date('2026-12-29T23:30:00Z'));
  expect(v('Programmi tv in prima serata del 30 dicembre 2026')).toContain('oggi');
  expect(v('Programmi TV per domani')).toBeNull();
  expect(v('Programmi tv del 31 dicembre 2026')).toBeNull();
  expect(verificaSignificato('TV stasera', 'Non ho trovato programmi aggiornati.', ora)).toBeNull();
});

describe('[Codex] date dichiarate nella risposta', () => {
  // A Roma è venerdì 1 gennaio 2027, in UTC è ancora giovedì.
  const ora = new Date('2026-12-31T23:15:00Z');
  it.each([
    ['Che tempo fa oggi?', 'A Roma oggi, giovedì 1 gennaio 2027, cielo sereno.'],
    ['Meteo per domani', 'Previsioni per domani (01/01/2027)'],
    ['Notizie di oggi', 'Oggi, 2026-12-31, in Italia...'],
    ['TV stasera', 'Programmi di oggi 31 dicembre 2026 in prima serata'],
    ['TV oggi', 'Stasera, sabato 01/01/2027'],
    ['E dopodomani?', 'Previsioni del 02/01/2027 (dopodomani)'],
    ['Eventi di ieri', 'Ieri, venerdì 31 dicembre 2026'],
  ])('riconosce una contraddizione in %s con %s', (q,t) => {
    expect(verificaSignificato(q,t,ora)).toBeTruthy();
  });
  it.each([
    ['TV stasera', 'Stasera, venerdì 1° gennaio 2027. Fonte aggiornata il 31/12/2026.'],
    ['TV stasera', 'Repliche del 31 dicembre 2026. Stasera, 2027-01-01.'],
    ['Meteo domani', 'A Roma domani sabato 02/01/2027, domenica pioverà.'],
    ['Meteo oggi', 'Notizia pubblicata il 31 dicembre 2026. Oggi piove.'],
    ['Eventi oggi', 'Prevendita dal 10/01/2027.'],
    ['Notizie di oggi e ieri', 'Oggi, giovedì 1 gennaio 2027'],
    ['Trascrivi notizie di oggi', 'Oggi, giovedì 1 gennaio 2027'],
    ['TV di oggi', 'Palinsesto di oggi\nFonti: oggi 01/01/2026'],
    ['Notizie di ieri', '31/12/2026 (ieri)'],
  ])('preserva %s con %s', (q,t) => expect(verificaSignificato(q,t,ora)).toBeNull());
  it('usa i giorni civili nelle notti di cambio di ora', () => {
    expect(verificaSignificato('Meteo domani', 'Domani, lunedì 29 marzo 2027',new Date('2027-03-27T23:55:00Z'))).toBeNull();
    expect(verificaSignificato('Meteo domani', 'Domani, lunedì 1 novembre 2027',new Date('2027-10-30T22:15:00Z'))).toBeNull();
  });
});

it.each([
  ['Meteo oggi', 'Non è oggi, 02/01/2027 è domani.', false],
  ['Meteo oggi', 'Per oggi, 02/01/2027 (domani) è escluso.', false],
  ['TV oggi', 'Oggi è giovedì 1 gennaio 2027', true],
  ['TV oggi', 'Oggi è venerdì 1 gennaio 2027', false],
  ['TV stasera', 'Stasera, giovedì, 01/01/2027', true],
  ['TV stasera', 'Stasera, venerdì, 01/01/2027', false],
  ['TV oggi e stasera', 'Oggi 05/01/2027', true],
  ['TV oggi e domani', 'Oggi 05/01/2027', false],
  ['TV oggi', 'Non è oggi. Oggi, 05/01/2027, il film inizia alle 21.', true],
] as const)('[Codex] R2 con Dot, confronta solo la data attribuita in %s con %s', (q,t,errore) => {
  expect(Boolean(verificaSignificato(q,t,new Date('2026-12-31T23:15:00Z')))).toBe(errore);
});
