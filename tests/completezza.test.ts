// [Codex] Il limite di generazione non dipende dai caratteri prodotti.
import { it, expect } from 'vitest';
import { TUTTI } from './aiuti/consenso';
import { rispondi } from '@/server/orchestratore';
import { verificaSignificato } from '@/server/semantica';

it.each([2,4])('con %i chiamate non consegna frammenti', async esterne => {
  let n = 0;
  const r = await rispondi([{ ruolo: 'user', testo: 'Descrivi una giornata al mare' }], {
    prenota: async c => c[0].id, pausa: async () => {},
  }, { esterne, proprietario: true, consenso: TUTTI,
    env: { GROQ_API_KEY: 'finta', FORNITORI_GRATUITI_VERIFICATI: 'groq:' + new Date().toISOString().slice(0,10) },
    fetch: async () => Response.json({ choices: [n++ ? { message: { content: 'Risposta completa.' } } :
      { finish_reason: 'length', message: { content: 'frammento '.repeat(60) } }] }),
  });
  expect(r.testo).not.toContain('frammento');
  expect(n).toBe(esterne / 2);
  if (n === 2) expect(r.testo).toBe('Risposta completa.');
  else expect(r.id).toBe('');
});
it('rileva una contraddizione verificabile senza dedurre il risultato dai numeri nella prosa', () => {
  const v = (q: string, r: string) => verificaSignificato(q, r, new Date());
  expect(v('Quanto fa 14 × 7?', '14 × 7 = 99')).toBeTruthy();
  expect(v('Calcola 1 - 4', 'Il risultato è 3.')).toBeTruthy();
  expect(v('Calcola 1 - 4', '-3')).toBeNull();
  expect(v('Quanto fa 2 + 3?', '2 + 3 = 5')).toBeNull();
  expect(v('Quanto fa 2 + 3?', 'Non è 4. È 5.')).toBeNull();
  expect(v('Traduci 2 + 3 = 8', '8')).toBeNull();
});
