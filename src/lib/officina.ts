import { strToU8, zipSync } from 'fflate';
import { stl, tremf, type Maglia } from '@/solido/esporta';
import { excel } from '@/documenti/excel';
import { word } from '@/documenti/word';

export const campi = {
  larghezza: 'Larghezza esterna (mm)', altezza: 'Altezza esterna (mm)', profondita: 'Profondità (mm)',
  spessore: 'Spessore pannelli (mm)', ripiani: 'Ripiani interni', prezzo: 'Materiale in euro al m²',
  fonte: 'Fonte delle misure e del prezzo',
};
export type Dati = Record<keyof typeof campi, string>;
export const vuoti: Dati = { larghezza: '', altezza: '', profondita: '', spessore: '', ripiani: '', prezzo: '', fonte: '' };
const MARCA = '\n\n[Officina · libreria]\n';
export function leggiDati(testo: string): Dati {
  const pos = testo.lastIndexOf(MARCA);
  if (pos >= 0) try {
    const v = JSON.parse(testo.slice(pos + MARCA.length));
    if (Object.keys(v).length === Object.keys(campi).length && Object.keys(campi).every(k => typeof v[k] === 'string')) return v;
  } catch { /* Una nota modificata a mano richiede una nuova conferma. */ }
  const dati = { ...vuoti };
  for (const k of ['larghezza','altezza','profondita','spessore'] as const) {
    const nome = k === 'profondita' ? 'profondit[àa]' : k;
    const m = new RegExp('\\b' + nome + '[: =]+(\\d+(?:[.,]\\d+)?)\\s*(mm|cm|m)\\b', 'iu').exec(testo);
    if (m) dati[k] = String(Math.round(Number(m[1].replace(',', '.')) * (m[2].toLowerCase() === 'm' ? 1000 : m[2].toLowerCase() === 'cm' ? 10 : 1) * 100) / 100);
  }
  dati.ripiani = /\b(\d+)\s+ripiani\b/i.exec(testo)?.[1] ?? '';
  return dati;
}
export function salvaDati(testo: string, dati: Dati): string {
  const pos = testo.lastIndexOf(MARCA);
  const base = pos >= 0 && JSON.stringify(leggiDati(testo)) === testo.slice(pos + MARCA.length) ? testo.slice(0, pos) : testo;
  const note = base + MARCA + JSON.stringify(dati);
  if (note.length > 6000) throw new Error('Riduci le note prima di salvare le misure.');
  return note;
}
const euro = (cent: number) => (cent / 100).toFixed(2).replace('.', ',') + ' €';
function valore(t: string, min: number, max: number, intero = false) {
  const n = Number(t.replace(',', '.'));
  if (!/^\d+([.,]\d{1,2})?$/.test(t) || n < min || n > max || (intero && !Number.isInteger(n)))
    throw new Error('Completa le misure e i costi. Controlla unità e valori.');
  return n;
}
export function calcola(d: Dati) {
  const l = valore(d.larghezza,100,5000), h = valore(d.altezza,100,5000), p = valore(d.profondita,50,1500);
  const s = valore(d.spessore,3,100), n = valore(d.ripiani,0,30,true), prezzo = valore(d.prezzo,0.01,10000);
  const luce = (h - s * (n + 2)) / (n + 1), interno = Math.round((l - 2*s)*100)/100;
  if (luce < 20 || interno < 20) throw new Error('Non c’è spazio per questi pannelli. Riduci spessore o numero di ripiani.');
  const area = (2*h + (n+2)*interno)*p/1e6;
  const totale = Math.round(area * prezzo * 100);
  const pezzi = [{ x: 0, y: 0, w: s, h }, { x: l-s, y: 0, w: s, h },
    ...Array.from({length: n+2}, (_, i) => ({ x: s, y: i*(luce+s), w: interno, h: s }))];
  return { l,h,p,s,n,luce,interno,area,prezzo,totale,pezzi };
}
type Calcolo = ReturnType<typeof calcola>;
function modello(c: Calcolo): Maglia {
  const punti: number[] = [], indici: number[] = [];
  for (const {x,y,w,h} of c.pezzi) {
    const base = punti.length / 3;
    for (const z of [y,y+h]) punti.push(x,0,z, x+w,0,z, x+w,c.p,z, x,c.p,z);
    for (const i of [0,2,1,0,3,2, 4,5,6,4,6,7, 0,1,5,0,5,4, 1,2,6,1,6,5, 2,3,7,2,7,6, 3,0,4,3,4,7]) indici.push(base+i);
  }
  return { punti: new Float32Array(punti), triangoli: new Uint32Array(indici) };
}
export function commessa(d: Dati, v: number) {
  const c = calcola(d);
  if (!d.fonte.trim()) throw new Error('Indica da dove provengono misure e prezzo.');
  const titolo = 'Libreria v' + v;
  const misure = [c.l,c.h,c.p].join(' × ') + ' mm';
  const esclusi = 'Stima del solo materiale. Esclusi sfrido, ferramenta, schiena, lavorazione, trasporto e imposte.';
  const messaggio = 'Buongiorno, per la libreria ' + misure + ' con ' + c.n + ' ripiani interni la stima è ' + euro(c.totale) + '. ' + esclusi + ' Mi conferma le dimensioni?';
  const tabella = '# ' + titolo + '\n| Pannelli | Pezzi | Lunghezza mm | Profondità mm | Spessore mm |\n|---|---|---|---|---|\n' +
    '| Fianchi | 2 | ' + c.h + ' | ' + c.p + ' | ' + c.s + ' |\n| Base, cielo e ripiani | ' + (c.n+2) + ' | ' + c.interno + ' | ' + c.p + ' | ' + c.s + ' |\n';
  const costo = '\n# Materiale\n| Superficie m² | Prezzo al m² | Totale |\n|---|---|---|\n| ' + [c.area.toFixed(5).replace('.',','),euro(Math.round(c.prezzo*100)),euro(c.totale)].join(' | ') + ' |';
  const prospetto = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900"><rect width="900" height="900" fill="white"/><g font-family="sans-serif" font-size="24"><text x="50" y="46">' + titolo + ' · ' + misure + '</text><text x="50" y="845">Spessore ' + c.s + ' mm · vano ' + c.luce.toFixed(2) + ' mm</text></g><g transform="translate(50 80) scale(' + Math.min(800/c.l,720/c.h) + ')" fill="#b9dddb" stroke="#154243">' +
    c.pezzi.map(q => '<rect x="'+q.x+'" y="'+q.y+'" width="'+q.w+'" height="'+q.h+'"/>').join('') + '</g></svg>';
  return { c, messaggio, prospetto, archivio() {
    const m = modello(c), nome = 'libreria-v' + v;
    return zipSync({
      [nome+'.svg']: strToU8(prospetto), [nome+'.stl']: stl(m), [nome+'.3mf']: tremf(m,titolo),
      [nome+'.xlsx']: excel(tabella+costo,titolo), [nome+'.docx']: word(tabella+costo+'\n\n'+esclusi,titolo),
      'messaggio.txt': strToU8(messaggio),
      'misure.json': strToU8(JSON.stringify({versione:v, ...d, unita:'mm', nota:'Studio dimensionale. Verificare stabilità, carichi, giunzioni e fissaggi prima di costruire.'},null,2)),
    });
  } };
}
