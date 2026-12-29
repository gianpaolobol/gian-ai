import { expect, it, vi } from 'vitest';
import { cambiaIdentita, chiaveLocale, identita, verifica } from '../src/lib/identita';

it('il rinnovo conserva il lavoro, tornare ad A non riattiva le sue vecchie operazioni', () => {
  cambiaIdentita('A');
  const a = identita(), prima = chiaveLocale('foto'), ferma = vi.fn();
  a.signal.addEventListener('abort', ferma);
  expect(cambiaIdentita('A')).toBe(false);
  verifica(a, 'A');
  expect(() => verifica(a, 'B')).toThrow();
  expect(() => verifica(a, null)).toThrow();
  cambiaIdentita('B');
  expect(ferma).toHaveBeenCalledOnce();
  expect(chiaveLocale('foto')).not.toBe(prima);
  cambiaIdentita('A');
  expect(chiaveLocale('foto')).toBe(prima);
  expect(() => verifica(a, 'A')).toThrow();
  cambiaIdentita(null);
  expect(() => verifica(identita())).toThrow();
});
