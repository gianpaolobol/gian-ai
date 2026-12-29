import { expect, it } from 'vitest';
import { CLAUDE, richiestaClaude } from '@/lib/claude3d';

it('la bozza per Claude 3D Builds porta titolo, parole dell’utente e misure; l’indirizzo non porta nulla', () => {
  const t = richiestaClaude('Gancio', 'Fammi un gancio\nper cuffie', { x: 40, y: 12.345, z: 60 });
  expect(t).toMatch(/^Usa 3D Builds per progettare: Gancio\./); expect(t).toContain('Richiesta: Fammi un gancio per cuffie'); expect(t).toContain('40 × 12,3 × 60 mm');
  const u = new URL(CLAUDE); expect(u.origin).toBe('https://claude.ai'); expect(u.search + u.hash).toBe('');
});
it('niente segreti né link, nemmeno nel titolo, e lunghezza limitata', () => {
  const k = `ghp_${'a'.repeat(36)}`, t = richiestaClaude(`Vaso ${k}`, `chiave ${k} https://x.example.org/f?sig=SEGRETO ${'x '.repeat(4_000)}`);
  expect(t).not.toMatch(/ghp_|SEGRETO|https:/); expect(t.length).toBeLessThanOrEqual(1_500); expect(t).not.toContain('Misure'); expect(richiestaClaude('Vaso', '')).not.toContain('Richiesta:');
});
