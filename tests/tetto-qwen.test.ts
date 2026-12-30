// [Codex] Prova del corpo HTTP reale con trasporto simulato.
import { expect, it } from 'vitest';
import { rispondi } from '@/server/orchestratore';
import { TUTTI } from './aiuti/consenso';

it.each(['groq-qwen','groq-120b'])('limita soltanto Qwen e conserva lo scambio recente su %s', async scelto => {
  const corpi: any[] = [];
  const domande = ['antica', 'recente', 'ultima'].flatMap(x => [
    { ruolo: 'user' as const, testo: x + ' domanda' },
    { ruolo: 'assistant' as const, testo: x + ' risposta' + 'a'.repeat(4100) },
  ]);
  domande.pop();
  await rispondi(domande, { prenota: async () => scelto, pausa: async () => {} }, {
    scelto, consenso: TUTTI, proprietario: true,
    env: { GROQ_API_KEY: 'finta', FORNITORI_GRATUITI_VERIFICATI: 'groq:' + new Date().toISOString().slice(0,10) },
    fetch: async (_, init) => { corpi.push(JSON.parse(String(init?.body))); return Response.json({ choices: [{ message: { content: 'Va bene.' } }] }); },
  });
  expect(corpi).toHaveLength(1);
  const q = scelto === 'groq-qwen';
  expect(corpi[0].max_completion_tokens).toBe(q ? 900 : 2000);
  expect(corpi[0].messages.filter((x: any) => x.role !== 'system').map((x: any) => x.content)).toEqual(domande.slice(q ? 2 : 0).map(x => x.testo));
});
