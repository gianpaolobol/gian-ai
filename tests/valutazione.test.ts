import { expect, it } from 'vitest';
import { DOMANDE } from './confronto/domande.mjs';

it('[Codex] controlla il significato minimo, oltre ai delimitatori', () => {
  expect(DOMANDE).toHaveLength(29);
  const passa = (id: string, t: string) => {
    const q = DOMANDE.find((d: { id: string }) => d.id === id)!;
    return !q.vietata?.test(t) && q.giusta?.test(t);
  };
  for (const t of ['7,2 ore', '7.2 ore', '1/2 ora']) expect(passa('vasca', t)).toBe(false);
  expect(passa('vasca', 'Servono 2 ore.')).toBe(true);
  expect(passa('distanze', 'Non stabilisce distanze fisse (es. 3 metri)')).toBe(false);
  expect(passa('distanze', 'Minimo tre metri salvo norme locali più restrittive.')).toBe(true);
  expect(passa('mail', 'Da domani alle 19 il bicicletto')).toBe(false);
  const pdf = (n: number) => '<<<DOCUMENTO Regole\n' + '1. Voce\n   * Dettaglio\n'.repeat(n) + '<<<FINE';
  for (const n of [0, 4, 5, 6]) expect(passa('pdf', pdf(n))).toBe(n === 5);
});
