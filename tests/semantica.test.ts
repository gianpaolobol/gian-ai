import { expect, it } from 'vitest';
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
