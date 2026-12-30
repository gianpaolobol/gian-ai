// [Codex] Segnali sintetici e orologio fissato.
import { expect, it } from 'vitest';
import { Prestazioni } from '@/server/prestazioni';
import { MODELLI } from '@/server/modelli';
const lista = ['groq-120b','groq-qwen','cloudflare-120b'].map(id => MODELLI.find(m => m.id === id)!);
it('impara soltanto fra copie equivalenti e dimentica i guasti', () => {
  const p = new Prestazioni();
  for (const stato of [400, 401, 503]) p.osserva(lista[0].id, stato, 100, 1);
  expect(p.ordina(lista, 2)).toEqual(lista);
  p.osserva(lista[0].id, 429, 100, 2);
  expect(p.ordina(lista, 3)).toEqual([lista[2], lista[1], lista[0]]);
  expect(p.ordina(lista.slice(0,2), 3)).toEqual(lista.slice(0,2));
  expect(p.ordina(lista, 1_000_000)).toEqual(lista);
});
it('non basta un valore anomalo e la seconda copia deve essere affidabile', () => {
  const p = new Prestazioni();
  for (const ms of [1200, 1300, 20000]) {
    p.osserva(lista[0].id, 200, ms);
    p.osserva(lista[2].id, 200, 1100);
  }
  expect(p.ordina(lista)).toEqual(lista);
  for (let i=0;i<4;i++) p.osserva(lista[0].id, 200, 2500);
  expect(p.ordina(lista)[0]).toBe(lista[2]);
  p.osserva(lista[2].id, 503, 100);
  expect(p.ordina(lista)).toEqual(lista);
});
