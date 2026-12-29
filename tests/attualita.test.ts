import { expect, it } from 'vitest';
import { confermaNome, soloConferma } from '@/server/attualita';
import { incongruenza } from '@/server/coerenza';

it('[Codex] intercetta la carica espressa al passivo', () => {
  const frase = 'Attualmente, il ruolo di Sommo Pontefice della Chiesa cattolica è ricoperto da **Papa Francesco**.';
  expect(incongruenza('Chi è il papa?', frase, false, new Date())).toBeTruthy();
});
it('richiede un riscontro nel testo ufficiale, non basta un link', () => {
  const fonte = { titolo: 'Santa Sede', testo: 'Il Papa in carica è Leone XIV', url: 'https://www.vatican.va/' };
  const t = 'Il papa è **Leone XIV**, successore di Francesco.';
  expect(confermaNome(t, [fonte])).toBe(true);
  expect(confermaNome(t, [{ ...fonte, url: 'https://altravatican.va/' }])).toBe(false);
  expect(confermaNome(t, [{ ...fonte, testo: 'Il Papa in carica è Leone XIII' }])).toBe(false);
  expect(confermaNome(t + ' Fonti: https://vatican.va/', [])).toBe(false);
});
it('riconosce una domanda di conferma isolata', () => {
  const d = 'Che tempo fa a Ferrara?\nE domani?';
  expect(soloConferma(d, 'Vuoi sapere il meteo a Ferrara per domani?\nFonti: sito')).toBe(true);
  expect(soloConferma(d, 'Piove. Vuoi altri dettagli?')).toBe(false);
});

it('non accetta archivi storici, mere citazioni o due nomi discordanti', () => {
  const f = { titolo: 'Santa Sede', testo: 'Papa Leone XIII: pontificato 1878-1903', url: 'https://vatican.va/' };
  expect(confermaNome('Il papa è Leone XIII.', [f])).toBe(false);
  expect(confermaNome('Il papa è Leone XIII.', [{ ...f, testo: 'Papa Leone XIII' }])).toBe(false);
  expect(confermaNome('Il papa è Leone XIV, ma oggi è in carica Leone XIII.', [{ ...f, testo: 'Il Papa in carica è Leone XIV' }])).toBe(false);
});
