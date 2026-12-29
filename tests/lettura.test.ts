// @vitest-environment node
import { DOMParser } from '@xmldom/xmldom';
import { expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { leggiPdf, office } from '@/documenti/lettura';
import { word } from '@/documenti/word';
import { excel } from '@/documenti/excel';

it('legge i paragrafi di Word e avvisa se manca una parte', () => {
  vi.stubGlobal('DOMParser', DOMParser);
  expect(office(word('Prova & misura', 'Test'), true)).toContain('[Paragrafo 1] Prova & misura');
  expect(office(word('a'.repeat(9000), 'Test'), true)).toContain('Estratto parziale');
});
it('mantiene cella e formula senza eseguirla', () => {
  vi.stubGlobal('DOMParser', DOMParser);
  const x = office(excel('# Misure\n| Lato | Doppio |\n|---|---|\n| 12 | =A2*2 |','Prova'), false);
  expect(x).toContain('!A2] 12');
  expect(x).toContain('!B2]');
  expect(x).toContain('=A2*2');
});
it('legge un PDF con pagina vuota e conserva il numero di pagina', async () => {
  const lettore = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.addPage().drawText('Lato 125');
  expect(await leggiPdf(await doc.save(), lettore)).toMatch(/parziale.*\n\[Pagina 2\] Lato 125/);
  const vuoto = await PDFDocument.create();
  vuoto.addPage();
  await expect(leggiPdf(await vuoto.save(), lettore)).rejects.toThrow('scansione');
});
