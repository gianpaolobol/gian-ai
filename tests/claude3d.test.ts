import { expect, it } from 'vitest';
import { linkClaude, richiestaClaude } from '@/lib/claude3d';

it('la richiesta per Claude 3D Builds porta titolo, parole dell’utente e misure', () => {
  const t = richiestaClaude('Gancio', 'Fammi un gancio\nper cuffie', { x: 40, y: 12.345, z: 60 }, true);
  expect(t).toMatch(/^Usa 3D Builds per progettare: Gancio\./); expect(t).toContain('Richiesta: Fammi un gancio per cuffie'); expect(t).toContain('40 × 12,3 × 60 mm'); expect(t).toContain('Allego anche');
  expect(new URL(linkClaude(t)).origin).toBe('https://claude.ai'); expect(new URL(linkClaude(t)).searchParams.get('q')).toBe(t);
});
it('niente segreti e lunghezza limitata, anche senza misure', () => {
  const t = richiestaClaude('Vaso', `chiave ghp_${'a'.repeat(36)} ${'x '.repeat(4_000)}`); expect(t).not.toContain('ghp_'); expect(t.length).toBeLessThanOrEqual(1_500); expect(t).not.toContain('Misure'); expect(richiestaClaude('Vaso', '')).not.toContain('Richiesta:');
});
