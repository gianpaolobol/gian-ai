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

import { strToU8, zipSync } from 'fflate';
it('omette colonne nascoste e testo Word invisibile e include l’avviso nel limite', () => {
  vi.stubGlobal('DOMParser', DOMParser);
  const x = zipSync({
    'xl/workbook.xml': strToU8('<workbook xmlns:r="rel"><sheet name="A" r:id="a"/></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="a" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': strToU8('<worksheet><col min="2" max="2" hidden="1"/><row><c r="A1"><v>123</v></c><c r="B1"><v>456</v></c></row></worksheet>'),
    'word/document.xml': strToU8('<w:document xmlns:w="word"><w:p><w:r><w:t>123</w:t></w:r><w:r><w:rPr><w:vanish/></w:rPr><w:t>456</w:t></w:r></w:p></w:document>'),
  });
  for (const tipo of [true,false]) {
    const s = office(x,tipo);
    expect(s).toContain('123');
    expect(s).not.toContain('456');
    expect(s).toContain('parziale');
  }
  expect(office(word('x'.repeat(8100), 'Test'), true).length).toBeLessThanOrEqual(8000);
});
