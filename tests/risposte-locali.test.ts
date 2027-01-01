// [Codex] Nessuna rete e nessuna prenotazione per risposte deterministiche.
import { expect, it, vi } from 'vitest';
import { rispondi } from '@/server/orchestratore';
import { ricordoDiretto } from '@/server/memoria';
import { vaCercato } from '@/server/ricerca';

const cane = { id: 1, tipo: 'fatto' as const, testo: 'Ha un cane di nome Argo' };
const domanda = 'Come si chiama il mio cane?';
it.each([[domanda, 'Argo'], ['Quanto fa 63 / 7?', '9'], ['Calcola 1 - 5', '-4'], ['Calcola 12/06', '2'], ['Calcola 12-06', '6'],
  ['Quanto è 0 × 34?', '0'], ['Calcola 999999 * 999999', '999998000001']])('%s senza invii', async (testo, atteso) => {
  const prenota = vi.fn(), fetch = vi.fn();
  const r = await rispondi([{ ruolo:'user', testo }], { prenota, pausa:vi.fn() },
    { proprietario:true, consenso:['groq'], ricordi:[cane], fetch });
  if (testo === domanda) expect(r.testo).toContain(atteso);
  else expect(r.testo).toBe(atteso);
  expect(r.memoria).toBe(testo === domanda ? 1 : 0);
  expect(prenota).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
it('non cita il nome da memoria comune, ambigua, indiretta o con regole', () => {
  expect(ricordoDiretto(domanda,[{...cane,id:-1}])).toBeNull();
  for (const extra of [{...cane,id:2,testo:'Ha due cani'}, {id:3,tipo:'regola' as const,testo:'Non dire il nome'}])
    expect(ricordoDiretto(domanda,[cane,extra])).not.toContain('Argo');
  expect(ricordoDiretto(domanda,[{...cane,testo:'Sua madre ha un cane di nome Argo'}])).not.toContain('Argo');
  expect(ricordoDiretto('Come si chiama la mia gatta?', [{...cane,testo:'Ho una gatta di nome Mina.'}])).toContain('Mina');
});
it('distingue il pasto da una ricerca richiesta o da un dato attuale', () => {
  expect(vaCercato('Cosa posso cucinare stasera in venti minuti?')).toBe(false);
  expect(vaCercato('Cosa preparo oggi?')).toBe(false);
  for (const q of ['Cerca sul web cosa cucinare stasera', 'Cosa posso cucinare stasera con i prodotti in offerta oggi?', 'Cosa c’è stasera in tv?'])
    expect(vaCercato(q)).toBe(true);
});

it.each([
  ['cane', 'Argo', 'Il mio cagnolino non si chiama più Argo, ora si chiama Leo'],
  ['gatto', 'Milo', 'Il mio gattino non si chiama più Milo, ora si chiama Leo'],
  ['cane', 'Argo', 'Il mio cagnolino si chiama Leo'],
  ['gatto', 'Milo', 'Il mio micio si chiama Leo'],
  ['cane', 'Argo', 'Il cucciolo che chiamavo ARGO ora si chiama Leo'],
])('rinuncia alla citazione se un altro fatto tocca %s o %s', (specie, nome, testo) => {
  const uno = {...cane, testo:'Ho un ' + specie + ' di nome ' + nome};
  const due = {...cane, id:2, testo};
  for (const fatti of [[uno,due],[due,uno]]) {
    const t = ricordoDiretto('Come si chiama il mio ' + specie + '?', fatti);
    expect(t).toContain('precisare');
    expect(t).not.toContain(nome);
    expect(t).not.toContain('Leo');
  }
});
it('mantiene la citazione con altra specie e nome diverso', () => {
  expect(ricordoDiretto(domanda,[cane,{...cane,id:2,testo:'Il mio gatto si chiama Argonauta'}])).toContain('Argo»');
});
