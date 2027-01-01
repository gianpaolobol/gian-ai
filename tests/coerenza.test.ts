import { describe, expect, it } from 'vitest';
import { cautela, giornoRoma, incongruenza, papaAttuale, vegetariano } from '@/server/coerenza';
import { conDate, vaCercato } from '@/server/ricerca';

const ora = new Date('2026-12-29T18:00:00Z');
describe('coerenza della risposta [Codex]', () => {
  it('mantiene il giorno italiano anche tra ora solare e legale', () => {
    expect(giornoRoma(new Date('2026-03-28T22:30:00Z'), 1)).toBe('29 marzo 2026');
    expect(conDate('domani', new Date('2026-10-24T22:30:00Z'))).toBe('26 ottobre 2026');
    expect(giornoRoma(new Date('2026-12-31T22:15:00Z'), 1)).toBe('1 gennaio 2027');
  });
  it('distingue concerti, meteo, temperature e più giorni', () => {
    const q = 'Concerti domani sera a Bologna?';
    expect(cautela(q, 'Giovedì 3 dicembre 2026', false, ora)).toContain('30 dicembre');
    expect(cautela('E dopodomani?', '30/12/2026, nuvoloso', false, ora)).toContain('31 dicembre');
    expect(cautela(q, 'Il 30 dicembre 2026 alle 20', false, ora)).toBeNull();
    expect(cautela('Meteo domani?', '7-9 gradi', false, ora)).toBeNull();
    expect(cautela('Meteo oggi e domani?', '30/12', false, ora)).toBeNull();
  });
  it('riconosce una preferenza personale senza attribuire quella della sorella', () => {
    const q = 'Cosa posso cucinare stasera?';
    expect(vegetariano(q, [{ testo: 'È vegetariano' }])).toBe(true);
    expect(vegetariano(q, [{ testo: 'La sorella è vegetariana' }])).toBe(false);
    expect(cautela(q, 'Pennette con **prosciutto**', true, ora)).toContain('vegetarian');
    expect(cautela(q, 'Pasta senza pancetta o con prosciutto vegetale.', true, ora)).toBeNull();
    expect(cautela(q, 'Pollo', false, ora)).toBeNull();
  });
  it('distingue una carica attuale da una domanda storica', () => {
    expect(papaAttuale('Chi è il papa?')).toBe(true);
    expect(incongruenza('Chi è il papa?', 'Il papa è Francesco.', false, ora)).toBeTruthy();
    expect(incongruenza('Chi è il papa?', "Ruolo ed elezione. L'attuale Papa è **Francesco**.", false, ora)).toBeTruthy();
    expect(incongruenza('Chi è il papa?', 'Il papa è Leone XIV, successore di Francesco.', false, ora)).toBeNull();
    expect(incongruenza('Chi era il papa nel 2018?', 'Il papa era Francesco.', false, ora)).toBeNull();
  });
  it('verifica i documenti di viaggio senza ignorare un divieto di ricerca', () => {
    const q = 'Vorrei sapere se la carta d’identità scaduta vale per volare in Europa';
    expect(vaCercato(q)).toBe(true);
    expect(vaCercato('Non cercare. ' + q)).toBe(false);
  });
});

describe('controesempi della revisione indipendente', () => {
  it('una premessa corretta non giustifica un concerto in un’altra data', () => {
    const q = 'Concerti domani sera a Bologna?';
    expect(cautela(q, 'Il 30 dicembre 2026 è domani. Il concerto in programma è il 3 dicembre 2026 alle 20.', false, ora)).toContain('30 dicembre');
    expect(cautela(q, 'Aggiornato il 29 dicembre. Concerto il 30 dicembre 2026.', false, ora)).toBeNull();
    expect(incongruenza(q, '**Fonti:**\n[Agenda](https://example.test/agenda)', false, ora)).toBeTruthy();
  });
  it('riconosce menù e liste negative, senza estenderle ad altre frasi', () => {
    const q = 'Vorrei un menù vegetariano per cena';
    expect(vegetariano(q, [])).toBe(true);
    for (const t of ['Cena con prosciutto.', 'Filetto di merluzzo.', 'Evita il pesce. Pollo al forno.']) expect(cautela(q, t, true, ora)).toBeTruthy();
    expect(cautela(q, 'Evita carne, pesce e pollo. Pasta al pomodoro.', true, ora)).toBeNull();
    expect(cautela(q, 'Senza tonno né salmone, con carne vegetale.', true, ora)).toBeNull();
  });
  it('una menzione storica non equivale a una carica attuale', () => {
    expect(incongruenza('Chi è il papa?', 'Francesco è il predecessore. Ora è Leone XIV.', false, ora)).toBeNull();
    expect(incongruenza('Chi è il papa?', 'Francesco è il predecessore. Il papa è Francesco.', false, ora)).toBeTruthy();
  });
});
it('non scarta risposte per una seconda data o un ingrediente citato', () => {
  const q = 'Concerti domani sera a Bologna?';
  for (const t of ['Concerto il 30 dicembre alle 20; biglietti in vendita dal 29 dicembre.', 'Calendario aggiornato il 29 dicembre: concerto il 3 dicembre alle 20.']) {
    expect(incongruenza(q, t, false, ora)).toBeNull();
    expect(cautela(q, t, false, ora)).toContain('30 dicembre');
  }
  const v = 'Sono vegetariano, cosa mangiare?', tofu = 'Al posto del pollo usa tofu e verdure.';
  expect(incongruenza(v, tofu, true, ora)).toBeNull();
  expect(cautela(v, tofu, true, ora)).toBeNull();
  expect(incongruenza(v, 'Fonti: ', true, ora)).toBeTruthy();
});

it('[Codex] scarta anche una sola proposta incompatibile tra più piatti', () => {
  const q = 'Che cosa cucino per cena?';
  for (const t of ['Pennette alla crema di prosciutto', 'Frittata arricchita con la pancetta',
    'Pasta al pesto.\n* Bruschette con **tonno**', 'Evita il pesce. Pollo al forno.']) {
    expect(incongruenza(q, t, true, ora)).toBeTruthy();
    expect(incongruenza(q, t, false, ora)).toBeNull();
  }
  for (const t of ['Senza tonno né salmone, con carne vegetale.', 'Evita la pasta al tonno.',
    'Al posto del pollo usa tofu.', 'Il pesce non va bene', 'Sostituisci la pasta al salmone con riso.'])
    expect(incongruenza(q, t, true, ora)).toBeNull();
});

it('[Codex] limita la negazione alla sua azione e segue le coordinazioni', () => {
  const verifica = (t: string) => incongruenza('Cena vegetariana', t, true, ora);
  expect(verifica('La pasta al tonno non è vegetariana. Scegli pasta al pomodoro.')).toBeNull();
  expect(verifica('Evita il tonno e aggiungi la pancetta.')).toBeTruthy();
  expect(verifica('Pasta con funghi e pancetta.')).toBeTruthy();
});

it.each([
  'Puoi preparare una pasta veloce con pomodorini, tonno e capperi.',
  'Prova delle scaloppine di pollo al limone.',
  'Spaghetti con pomodorini, capperi e tonno.',
  'Prepara una pizza con funghi, mozzarella, prosciutto e olive.',
  'Ingredienti: riso, ceci, tonno, olio.',
  'Pasta senza burro, con funghi e pancetta.',
])('[Codex] scarta suggerimenti e ingredienti espliciti in %s', t => {
  expect(incongruenza('Cosa cucino?', t, true, ora)).toBeTruthy();
  expect(incongruenza('Cosa cucino?', t, false, ora)).toBeNull();
});
it.each([
  'Prepara una pasta senza pollo, tonno e pancetta.',
  'Prepara pasta con verdure, senza tonno e salmone.',
  'Ingredienti da evitare: prosciutto, tonno e carne.',
  'Ingredienti: ceci, tonno vegetale, olio.',
  'Con i legumi sostituisci carne, tonno e prosciutto.',
  'Sostituisci le scaloppine di pollo con funghi.',
  'Insalata con peperoni, tonno di soia e patate.',
  'Scaloppine di pollo vegetale.',
])('[Codex] preserva esclusioni e alternative in %s', t => {
  expect(incongruenza('Cosa cucino?', t, true, ora)).toBeNull();
});

it.each([
  'Ingredienti: tonno, olive, capperi.',
  'Ingredienti: riso, 100 g di pollo, olive.',
  'Ingredienti:\n- ceci\n- tonno\n- olio',
  'Ingredienti:\n* 150g di salmone\n* patate',
  'Pasta senza burro, con funghi, pancetta e prezzemolo.',
  'Ingredienti: 2 fette di prosciutto, formaggio.',
  'Pasta con pomodoro, 80 g di tonno e olive.',
  'Usa 120 grammi di pollo.',
])('[Codex] R2 riconosce le voci %s', t => expect(incongruenza('Cena vegetariana', t, true, ora)).toBeTruthy());
it.each([
  'Usa funghi anziché scaloppine di pollo.',
  'Per una cena con amici, pollo e pesce vanno esclusi.',
  'Ingredienti: ceci, riso. Da evitare: pesce e carne.',
  'Ingredienti:\n- tonno vegetale\n- pomodoro',
  'Ingredienti: pomodori, funghi al posto del pollo.',
  'Ingredienti: pomodori e riso, senza tonno, pancetta o pesce.',
  'Ingredienti esclusi:\n- tonno\n- prosciutto',
  'Per una cena con amici, pollo e pesce non sono adatti.',
  'Pasta con olive, tonno da evitare.',
  'Usa tofu invece di straccetti di pollo.',
  'Sostituisci 100 g di pollo con 100 g di tofu.',
  'Per una cena con amici, pollo e pesce sono esclusi.',
])('[Codex] R2 lascia le alternative %s', t => expect(incongruenza('Cena vegetariana', t, true, ora)).toBeNull());
