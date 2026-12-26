import { strToU8, zipSync } from 'fflate';
import { TESTA, leggiBlocchi, nudo, xml, type Tratto } from './testo';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
/** Larghezza utile di un A4 con margini di 2,5 cm, in ventesimi di punto. */
const LARGA = 9070;

export function word(testo: string, titolo: string): Uint8Array {
  const link: string[] = [], elenchi: number[] = [];
  const giro = (x: Tratto) => {
    const p = `${x.url ? '<w:rStyle w:val="Hyperlink"/>' : ''}${x.c ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : ''}${x.b ? '<w:b/>' : ''}${x.i ? '<w:i/>' : ''}`;
    const r = `<w:r>${p ? `<w:rPr>${p}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(x.t)}</w:t></w:r>`;
    if (!x.url) return r;
    link.push(x.url); return `<w:hyperlink r:id="l${link.length}">${r}</w:hyperlink>`;
  };
  const par = (t: Tratto[], prop = '') => `<w:p>${prop ? `<w:pPr>${prop}</w:pPr>` : ''}${t.map(giro).join('')}</w:p>`;
  let dentro = false;
  const corpo = leggiBlocchi(testo).map((b, i, tutti) => {
    // Ogni elenco numerato riparte dal suo primo numero.
    if (b.t === 'voce' && b.numero !== null && b.livello === 0 && !dentro) { elenchi.push(b.numero); dentro = true; }
    if (b.t !== 'voce' || (b.numero === null && b.livello === 0)) dentro = false;
    switch (b.t) {
      case 'titolo': return par(b.tratti, `<w:pStyle w:val="${i === 0 && b.livello === 1 ? 'Title' : `Heading${b.livello}`}"/>`);
      case 'testo': return par(b.tratti);
      case 'voce': return par(b.tratti, `<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${b.livello}"/><w:numId w:val="${b.numero === null ? 1 : elenchi.length + 1 || 1}"/></w:numPr>`);
      case 'codice': return b.righe.map((r) => par([{ t: r, c: true }], '<w:shd w:val="clear" w:color="auto" w:fill="F3F3F5"/><w:spacing w:after="0"/>')).join('') + '<w:p/>';
      case 'linea': return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="C8C8CE"/></w:pBdr></w:pPr></w:p>';
      case 'pagina': return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      case 'tabella': {
        const peso = b.righe[0].map((_, j) => Math.min(40, Math.max(6, ...b.righe.map((r) => nudo(r[j]).length)))), somma = peso.reduce((x, y) => x + y, 0), col = peso.map((p) => Math.round((p / somma) * LARGA));
        const righe = b.righe.map((r, k) => `<w:tr><w:trPr><w:cantSplit/>${k ? '' : '<w:tblHeader/>'}</w:trPr>${r.map((c, j) => `<w:tc><w:tcPr><w:tcW w:w="${col[j]}" w:type="dxa"/>${k ? '' : '<w:shd w:val="clear" w:color="auto" w:fill="EDEDF1"/>'}</w:tcPr>${par(k ? c : c.map((x) => ({ ...x, b: true })), `<w:spacing w:before="40" w:after="40" w:line="252" w:lineRule="auto"/>${b.destra[j] ? '<w:jc w:val="right"/>' : ''}`)}</w:tc>`).join('')}</w:tr>`).join('');
        const bordo = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((x) => `<w:${x} w:val="single" w:sz="4" w:space="0" w:color="C8C8CE"/>`).join('');
        return `<w:tbl><w:tblPr><w:tblW w:w="${LARGA}" w:type="dxa"/><w:tblBorders>${bordo}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${col.map((c) => `<w:gridCol w:w="${c}"/>`).join('')}</w:tblGrid>${righe}</w:tbl>${tutti[i + 1] ? '<w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>' : '<w:p/>'}`;
      }
    }
  }).join('');
  const stile = (id: string, nome: string, p: string, r: string) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${nome}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${p}</w:pPr><w:rPr>${r}</w:rPr></w:style>`;
  const livelli = (f: (l: number) => string) => [0, 1, 2, 3].map(f).join('');
  const rientro = (l: number) => `<w:pPr><w:ind w:left="${(l + 1) * 400}" w:hanging="320"/></w:pPr>`;
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006';
  return zipSync(Object.fromEntries(Object.entries({
    '[Content_Types].xml': `<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[['document', 'document.main'], ['styles', 'styles'], ['numbering', 'numbering'], ['footer1', 'footer']].map(([f, t]) => `<Override PartName="/word/${f}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${t}+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${PKG}/relationships"><Relationship Id="r1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="r2" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(titolo)}</dc:title></cp:coreProperties>`,
    'word/_rels/document.xml.rels': `<Relationships xmlns="${PKG}/relationships"><Relationship Id="s1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="s2" Type="${REL}/numbering" Target="numbering.xml"/><Relationship Id="s3" Type="${REL}/footer" Target="footer1.xml"/>${link.map((u, i) => `<Relationship Id="l${i + 1}" Type="${REL}/hyperlink" Target="${xml(u)}" TargetMode="External"/>`).join('')}</Relationships>`,
    'word/document.xml': `<w:document ${W}><w:body>${corpo}<w:sectPr><w:footerReference w:type="default" r:id="s3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    'word/footer1.xml': `<w:ftr ${W}><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:color w:val="77777F"/><w:sz w:val="18"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`,
    'word/styles.xml': `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="it-IT"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${stile('Title', 'Title', '<w:keepNext/><w:spacing w:after="240"/>', '<w:b/><w:sz w:val="40"/>')}${stile('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="0"/>', '<w:b/><w:sz w:val="30"/>')}${stile('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="260" w:after="100"/><w:outlineLvl w:val="1"/>', '<w:b/><w:sz w:val="26"/>')}${stile('Heading3', 'heading 3', '<w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="2"/>', '<w:b/><w:sz w:val="23"/>')}${stile('ListParagraph', 'List Paragraph', '<w:spacing w:after="60"/>', '')}<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0B57D0"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`,
    'word/numbering.xml': `<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${livelli((l) => `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${l % 2 ? '–' : '•'}"/><w:lvlJc w:val="left"/>${rientro(l)}</w:lvl>`)}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${livelli((l) => `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${l % 2 ? 'lowerLetter' : 'decimal'}"/><w:lvlText w:val="%${l + 1}."/><w:lvlJc w:val="left"/>${rientro(l)}</w:lvl>`)}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>${(elenchi.length ? elenchi : [1]).map((n, i) => `<w:num w:numId="${i + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="${n}"/></w:lvlOverride></w:num>`).join('')}</w:numbering>`,
  }).map(([k, v]) => [k, strToU8(TESTA + v)])));
}
