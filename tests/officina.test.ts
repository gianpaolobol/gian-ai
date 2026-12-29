import { describe, expect, it, vi } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import { strFromU8, unzipSync } from 'fflate';
import { calcola, commessa, leggiDati, salvaDati } from '@/lib/officina';
import { leggi3mf, leggiStl, misureDi } from '@/solido/importa';
import { office } from '@/documenti/lettura';

const nota = 'Larghezza 90 cm, altezza 2 m, profondità 300 mm, spessore 18 mm e 4 ripiani.';
const dati = { ...leggiDati(nota), fonte: 'Disegno A, listino del 10 marzo', prezzo: '40,00' };
describe('dalla scheda ai documenti', () => {
  it('converte unità solo se esplicite e salva una sola copia dei dati', () => {
    expect(dati).toMatchObject({ larghezza: '900', altezza: '2000', profondita: '300', spessore: '18', ripiani: '4' });
    expect(leggiDati('altezza 20').altezza).toBe('');
    const v = salvaDati(nota, dati);
    expect(leggiDati(v)).toEqual(dati);
    expect(salvaDati(v,dati)).toBe(v);
    expect(salvaDati(v,{...dati, larghezza:'750'}).match(/Officina/g)).toHaveLength(1);
  });
  it('non produce documenti con misure incompatibili o senza fonte', () => {
    for (const x of [{ripiani:'1,5'}, {ripiani:'-1'}, {altezza:'100'}, {prezzo:'0'}, {fonte:''}, {larghezza:'100', spessore:'60'}]) {
      expect(() => commessa({...dati,...x},2)).toThrow();
    }
  });
  for (const [v,larghezza,atteso] of [[2,900,11021],[3,1000,11741]]) it('riapre la versione '+v+' e confronta dimensioni e prezzo', () => {
    vi.stubGlobal('DOMParser', DOMParser);
    const d = { ...dati, larghezza: String(larghezza) };
    const ordine = commessa(d,v), c = calcola(d), f = unzipSync(ordine.archivio()), nome = 'libreria-v'+v;
    expect(c.pezzi).toHaveLength(8);
    expect(c.totale).toBe(atteso);
    for (const m of [leggi3mf(f[nome+'.3mf']), leggiStl(f[nome+'.stl'])]) {
      expect(misureDi(m)).toEqual([larghezza,300,2000]);
      expect(m.triangoli.length).toBe(8*12*3);
    }
    const prezzo = (atteso/100).toFixed(2);
    expect(office(f[nome+'.docx'],true)).toContain(prezzo.replace('.',','));
    expect(office(f[nome+'.xlsx'],false)).toContain(prezzo);
    expect(strFromU8(f[nome+'.svg'])).toContain(larghezza+' × 2000 × 300 mm');
    expect(strFromU8(f['messaggio.txt'])).toContain(prezzo.replace('.',','));
    expect(JSON.parse(strFromU8(f['misure.json']))).toMatchObject({versione:v, larghezza:String(larghezza)});
  });
});
