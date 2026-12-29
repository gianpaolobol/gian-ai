import { describe, expect, it } from 'vitest';
import { giornoRoma, incongruenza, papaAttuale, vegetariano } from '@/server/coerenza';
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
    expect(incongruenza(q, 'Giovedì 3 dicembre 2026', false, ora)).toContain('30 dicembre');
    expect(incongruenza('E dopodomani?', '30/12/2026, nuvoloso', false, ora)).toContain('31 dicembre');
    expect(incongruenza(q, 'Il 30 dicembre 2026 alle 20', false, ora)).toBeNull();
    expect(incongruenza('Meteo domani?', '7-9 gradi', false, ora)).toBeNull();
    expect(incongruenza('Meteo oggi e domani?', '30/12', false, ora)).toBeNull();
  });
  it('riconosce una preferenza personale senza attribuire quella della sorella', () => {
    const q = 'Cosa posso cucinare stasera?';
    expect(vegetariano(q, [{ testo: 'È vegetariano' }])).toBe(true);
    expect(vegetariano(q, [{ testo: 'La sorella è vegetariana' }])).toBe(false);
    expect(incongruenza(q, 'Pennette con **prosciutto**', true, ora)).toContain('vegetarian');
    expect(incongruenza(q, 'Pasta senza pancetta o con prosciutto vegetale.', true, ora)).toBeNull();
    expect(incongruenza(q, 'Pollo', false, ora)).toBeNull();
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
    expect(incongruenza(q, 'Il 30 dicembre 2026 è domani. Il concerto in programma è il 3 dicembre 2026 alle 20.', false, ora)).toContain('30 dicembre');
    expect(incongruenza(q, 'Aggiornato il 29 dicembre. Concerto il 30 dicembre 2026.', false, ora)).toBeNull();
    expect(incongruenza(q, '**Fonti:**\n[Agenda](https://example.test/agenda)', false, ora)).toBeTruthy();
  });
  it('riconosce menù e liste negative, senza estenderle ad altre frasi', () => {
    const q = 'Vorrei un menù vegetariano per cena';
    expect(vegetariano(q, [])).toBe(true);
    for (const t of ['Cena con prosciutto.', 'Filetto di merluzzo.', 'Evita il pesce. Pollo al forno.']) expect(incongruenza(q, t, true, ora)).toBeTruthy();
    expect(incongruenza(q, 'Evita carne, pesce e pollo. Pasta al pomodoro.', true, ora)).toBeNull();
    expect(incongruenza(q, 'Senza tonno né salmone, con carne vegetale.', true, ora)).toBeNull();
  });
  it('una menzione storica non equivale a una carica attuale', () => {
    expect(incongruenza('Chi è il papa?', 'Francesco è il predecessore. Ora è Leone XIV.', false, ora)).toBeNull();
    expect(incongruenza('Chi è il papa?', 'Francesco è il predecessore. Il papa è Francesco.', false, ora)).toBeTruthy();
  });
});
