import { expect, it } from 'vitest';
import { passi, consegnaLocale } from '@/lib/compiti';
it('il piano contiene solo le righe selezionate e richiede conferma', () => {
  const v = passi('1. Apri la tabella\r\n- Omessa\n\n• Controlla la data');
  const testo = consegnaLocale([v[0], v[2]]);
  expect(testo).toContain('conferma');
  expect(testo).not.toContain('Omessa');
  expect(testo).toContain('2. Controlla la data');
});
it('non tronca un compito troppo lungo', () => {
  for (const v of [[], [''], Array(13).fill('a'), ['a'.repeat(501)]]) expect(() => consegnaLocale(v)).toThrow();
});
