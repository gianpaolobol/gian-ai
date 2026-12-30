import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { excel, leggiFogli } from '@/documenti/excel';
import { sistemaTotali } from '@/documenti/totali';
import { segnalaEsempio } from '@/server/elaborati';

const dati = '# Casa\n| Voce | Q | Prezzo | Importo |\n|---|---|---|---|\n| Luce | 1 | 20 | =B2*C2 |\n| Gas | 2 | 10 | =B3*C3 |\n| Acqua | 1 | 3 | =B4*C4 |\n| Totale | | | =SOMMA(D2:D1000) |';
it('[Codex] allinea risposta, anteprima e XML senza includere D5 nel totale', () => {
  const risposta = segnalaEsempio('<<<FOGLIO Casa\n' + dati + '\n<<<FINE', ['Crea un Excel']);
  expect(risposta).toContain('=SOMMA(D2:D4)');
  expect(leggiFogli(dati)[0].righe[4][3]?.f).toBe('SUM(D2:D4)');
  const xml = strFromU8(unzipSync(excel(dati, 'Casa'))['xl/worksheets/sheet1.xml']);
  expect(xml).toContain('<f>SUM(D2:D4)</f><v>43</v>');
});
it('mantiene formule estranee e riparte a ogni foglio', () => {
  for (const f of ['SUM(D2:D4)', 'SUM(C2:C6)', 'SUM(Altro!D2:D9)', 'SUM(D2:D9)+1', 'SUM(D6:D9)']) {
    const t = dati.replace('SOMMA(D2:D1000)', f);
    expect(sistemaTotali(t)).toBe(t);
  }
  const t = dati + '\n' + dati.replace('SOMMA(D2:D1000)', 'SUM($D$2:$D$5)');
  expect(sistemaTotali(t)).toContain('SUM($D$2:$D$4)');
  expect(sistemaTotali(sistemaTotali(t))).toBe(sistemaTotali(t));
});
it.each([
  [dati.replace('# Casa', '# Casa\n\x60\x60\x60markdown') + '\n\x60\x60\x60', 5, 'D2:D4'],
  [dati.replace('=SOMMA(D2:D1000)', '\x60=SOMMA(D2:D5)\x60'), 5, 'D2:D4'],
  [dati.replace('# Casa', '# Casa\nRiepilogo').replace('D2:D1000', 'D4:D7'), 7, 'D4:D6'],
] as const)('allinea le coordinate anche con righe e formattazione %s', (input, riga, intervallo) => {
  const t = sistemaTotali(input);
  expect(t).toContain(intervallo);
  expect(sistemaTotali(t)).toEqual(t);
  expect(leggiFogli(input)[0].righe[riga - 1][3]?.f).toBe('SUM(' + intervallo + ')');
  expect(strFromU8(unzipSync(excel(input, 'Casa'))['xl/worksheets/sheet1.xml'])).toContain('<f>SUM(' + intervallo + ')</f>');
});
