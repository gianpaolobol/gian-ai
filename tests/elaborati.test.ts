import { expect, it } from 'vitest';
import { difettoDocumento, indicazioni, segnalaEsempio } from '@/server/elaborati';

it('[Codex] conta solo le regole principali e intercetta frasi incoerenti', () => {
  const d = '<<<DOCUMENTO Regole\n1. Pulizia\n   * Riporre gli attrezzi\n2. Ordine\n<<<FINE';
  expect(difettoDocumento('Due regole', d)).toBeNull();
  expect(difettoDocumento('Regolamento in 3 punti', d)).toBeTruthy();
  expect(difettoDocumento('Due regole', d.replace('Ordine', 'Le bombole vanno rilette'))).toBeTruthy();
  expect(difettoDocumento('Racconto in tre punti', d)).toBeNull();
});
it('mantiene formule e importi forniti e segnala dati esemplificativi', () => {
  const f = '<<<FOGLIO Gennaio\n# Casa\n| Affitto | 650 |\n| Totale | =B2 |\n<<<FINE';
  expect(segnalaEsempio(f, ['Spese di gennaio'])).toContain('<<<FOGLIO Esempio - Gennaio');
  expect(segnalaEsempio(f, ['Budget casa'])).toContain('=B2');
  expect(segnalaEsempio(f, ['Spese di gennaio', 'Affitto 650'])).toBe(f);
});
it('adatta le istruzioni senza ripetere dati della domanda', () => {
  expect(indicazioni('PLA o PETG?\nPerché?')).toContain('UV');
  expect(indicazioni('Mail per Luca')).not.toContain('Luca');
  expect(indicazioni('Mio figlio ha 39')).toContain('pediatra');
  expect(indicazioni('Sindrome falloidea')).toContain('senza attendere');
  expect(indicazioni('Raccontami una favola')).toBe('');
});
