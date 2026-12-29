import { expect, it } from 'vitest';
import { confermaNome, soloConferma } from '@/server/attualita';
import { incongruenza } from '@/server/coerenza';

it('[Codex] intercetta la carica espressa al passivo', () => {
  const frase = 'Attualmente, il ruolo di Sommo Pontefice della Chiesa cattolica è ricoperto da **Papa Francesco**.';
  expect(incongruenza('Chi è il papa?', frase, false, new Date())).toBeTruthy();
});
it('richiede un riscontro nel testo ufficiale, non basta un link', () => {
  const fonte = { titolo: 'Santa Sede', testo: 'Papa Leone XIV', url: 'https://www.vatican.va/' };
  const t = 'Il papa è **Leone XIV**, successore di Francesco.';
  expect(confermaNome(t, [fonte])).toBe(true);
  expect(confermaNome(t, [{ ...fonte, url: 'https://altravatican.va/' }])).toBe(false);
  expect(confermaNome(t, [{ ...fonte, testo: 'Papa Leone XIII' }])).toBe(false);
  expect(confermaNome(t + ' Fonti: https://vatican.va/', [])).toBe(false);
});
it('riconosce una domanda di conferma isolata', () => {
  const d = 'Che tempo fa a Ferrara?\nE domani?';
  expect(soloConferma(d, 'Vuoi sapere il meteo a Ferrara per domani?\nFonti: sito')).toBe(true);
  expect(soloConferma(d, 'Piove. Vuoi altri dettagli?')).toBe(false);
});
