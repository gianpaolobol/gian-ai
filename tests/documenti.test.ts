import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { cella, calcolaFormula, excel, formula, leggiFogli } from '@/documenti/excel';
import { pdf } from '@/documenti/pdf';
import { PDFDocument } from 'pdf-lib';
import { pdf as disegnoPdf } from '@/vettori/resa';
import { leggiBlocchi } from '@/documenti/testo';
import { word } from '@/documenti/word';

const ttf = (p: string) => { const b = readFileSync(`node_modules/@expo-google-fonts/instrument-sans/${p}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const caratteri = { normale: ttf('400Regular/InstrumentSans_400Regular.ttf'), grassetto: ttf('600SemiBold/InstrumentSans_600SemiBold.ttf'), corsivo: ttf('400Regular_Italic/InstrumentSans_400Regular_Italic.ttf') };
const PREVENTIVO = `# Preventivo n. 12

**Spett.le Rossi & Figli <srl>**
Oggetto: *ristrutturazione* dell’appartamento, vedi [pianta](https://example.com/a?b=1&c=2).

## Lavorazioni

1. Demolizioni
2. Impianti
   - elettrico, con quadro nuovo e linee dedicate alla cucina e al bagno di servizio
   - idraulico
3. Finiture

| Voce | Quantità | Prezzo | Importo |
|---|---:|---:|---:|
${Array.from({ length: 34 }, (_, i) => `| Lavorazione numero ${i + 1} con una descrizione abbastanza lunga da andare a capo | ${i + 1} | € 12,50 | € ${(12.5 * (i + 1)).toFixed(2).replace('.', ',')} |`).join('\n')}

### Note

1. Validità 30 giorni ✓
2. IVA esclusa → 22%

---

Firma ≤ 7 giorni 😀`;
const CONTI = `# Computo
| Voce | Quantità | Prezzo unitario € | Importo € |
|---|---|---|---|
| Massetto | 12,5 | 28 | =B2*C2 |
| Posa | 1.250 | € 3,20 | =B3*C3 |
| **Totale** | | | =SOMMA(D2:D3) |

# Riepilogo
| Dato | Valore |
|---|---|
| Imponibile | =Computo!D4 |
| IVA 22% | =ARROTONDA(B2*22%;2) |
| Esito | =SE(B2>1000;"alto";"basso") |
| Data | 26/12/2026 |
| Partita IVA | 01234567890 |`;

describe('documenti', () => {
  it('blocchi dal markdown', () => {
    const b = leggiBlocchi(PREVENTIVO); expect(b.map((x) => x.t).slice(0, 9)).toEqual(['titolo', 'testo', 'testo', 'titolo', 'voce', 'voce', 'voce', 'voce', 'voce']);
    expect(b.find((x) => x.t === 'tabella')).toMatchObject({ destra: [false, true, true, true] });
  });
  it('scrive Word e PDF', async () => {
    mkdirSync('dist/prove', { recursive: true });
    const w = word(PREVENTIVO, 'Preventivo'), x = strFromU8(unzipSync(w)['word/document.xml']); expect(x).toContain('Rossi &#38; Figli &#60;srl&#62;'); expect(x).toContain('w:pStyle w:val="Title"');
    writeFileSync('dist/prove/doc.docx', w); writeFileSync('dist/prove/doc.pdf', await pdf(PREVENTIVO, 'Preventivo', caratteri)); writeFileSync('dist/prove/vuoto.pdf', await pdf('', 'Vuoto', caratteri));
  });
});
describe('fogli', () => {
  it('capisce i numeri italiani e lascia stare i codici', () => {
    const v = (t: string) => { const c = cella(t)!; return [c.v, c.s]; };
    expect(v('1.234,50')).toEqual([1234.5, 'numero']); expect(v('1.250')).toEqual([1250, 'intero']); expect(v('12,5')).toEqual([12.5, 'numero']); expect(v('3.5')).toEqual([3.5, 'numero']); expect(v('€ 1.200')).toEqual([1200, 'euro']); expect(v('-45,00 €')).toEqual([-45, 'euro']);
    expect(v('22%')).toEqual([0.22, 'percento']); expect(v('01/01/2027')).toEqual([46388, 'data']); expect(v('0512345678')).toEqual(['0512345678', 'testo']); expect(v('12 mq')).toEqual(['12 mq', 'testo']); expect(v('1.234.567')).toEqual([1234567, 'intero']);
  });
  it('traduce e calcola le formule', () => {
    expect(formula('=SOMMA(A1:A3;2,5)')).toBe('SUM(A1:A3,2.5)'); expect(formula('=SE(A1>1;"sì; no";0)')).toBe('IF(A1>1,"sì; no",0)');
    const f = leggiFogli(CONTI); const c = (s: number, r: number, k: number) => calcolaFormula(f, s, f[s].righe[r - 1][k]!.f!);
    expect(c(0, 4, 3)).toBeCloseTo(4350); expect(c(1, 2, 1)).toBeCloseTo(4350); expect(c(1, 3, 1)).toBe(957); expect(c(1, 4, 1)).toBe('alto');
    expect(calcolaFormula(f, 0, 'D4+A2')).toBeUndefined(); expect(calcolaFormula([{ nome: 'x', righe: [[{ f: 'A1+1', s: 'numero' }]] }], 0, 'A1')).toBeUndefined(); expect(calcolaFormula(f, 0, 'VLOOKUP(1,A1:B2,2)')).toBeUndefined();
  });
  it('scrive Excel', () => { writeFileSync('dist/prove/doc.xlsx', excel(CONTI, 'Computo')); const s = strFromU8(unzipSync(excel(CONTI, 'x'))['xl/worksheets/sheet1.xml']); expect(s).toContain('<f>SUM(D2:D3)</f><v>4350</v>'); });
});

it('riapre sia il PDF di testo sia la tavola vettoriale', async () => {
  const testo = await pdf('Una nota.', 'Nota', caratteri);
  const tavola = await disegnoPdf([
    { t: 'linea', layer: 'A', colore: '#000000', spessore: 0.3, chiusa: false, p: [[0, 0], [1, 1]] },
  ], 'm', 'Pianta', caratteri.normale);
  for (const [dati, titolo] of [[testo, 'Nota'], [tavola, 'Pianta']] as const) {
    const file = await PDFDocument.load(dati);
    expect(file.getPageCount()).toBe(1);
    expect(file.getTitle()).toBe(titolo);
  }
});

it('[Codex] il foglio associa lo stile predefinito Normal al primo formato base', () => {
  const parti = unzipSync(excel(CONTI, 'Computo'));
  const stili = strFromU8(parti['xl/styles.xml']);
  expect(stili).toContain('<cellStyleXfs count="1">');
  expect(stili).toContain('<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>');
  expect(strFromU8(parti['xl/worksheets/sheet1.xml'])).toContain('<f>SUM(D2:D3)</f><v>4350</v>');
});
