// [Codex] Nessun fornitore o account nelle prove.
import {it, expect} from 'vitest';
import {prepara, valuta} from './confronto/cieco.mjs';
import {VARIANTI} from './confronto/varianti.mjs';
import {DOMANDE} from './confronto/domande.mjs';

const prova = (testo:string) => ({testo, da:'fornitore', ms:50, passi:['nota'], confrontabile:true});
const dati = () => VARIANTI.map(({id,d},i) => ({id,d,confrontabile:i!==0,
  risposte:{prima:{...prova('prima risposta'),confrontabile:i!==0},nuova:prova('altra risposta')}}));
it('dodici conversazioni distinte dalle 29 originali',()=>{
  const insieme = [...VARIANTI,...DOMANDE];
  expect(insieme).toHaveLength(41);
  expect(new Set(insieme.map(x=>x.id)).size).toBe(41);
  expect(new Set(insieme.map(x=>JSON.stringify(x.d))).size).toBe(41);
});
it.each([0,1])('toglie i metadati e ricostruisce i voti nei due ordini %i', lato=>{
  const {schede,chiave}=prepara(dati(),VARIANTI,()=>lato);
  expect(Object.keys(schede[0]).sort()).toEqual(['A','B','d','id']);
  expect(JSON.stringify(schede)).not.toContain('fornitore');
  expect(schede[0].A).toBe(lato?'altra risposta':'prima risposta');
  const voti=schede.map(({id}:{id:string})=>({id,A:lato?0:2,B:lato?2:0})).reverse();
  expect(valuta(chiave,voti)).toEqual({tutte:{n:12,prima:24,nuova:0,zeriPrima:0,zeriNuova:12},pulite:{n:11,prima:22,nuova:0,zeriPrima:0,zeriNuova:11}});
  expect(()=>valuta(chiave,voti.slice(1))).toThrow();
  expect(()=>valuta(chiave,voti.fill(voti[0]))).toThrow();
});
it('rifiuta selezioni parziali, domande alterate o versioni mancanti',()=>{
  const x=dati();
  expect(()=>prepara(x.slice(1),VARIANTI)).toThrow();
  expect(()=>prepara(x,DOMANDE)).toThrow();
  x[1].d=['altra domanda'];
  expect(()=>prepara(x,VARIANTI)).toThrow();
  const y=dati();y[1].risposte.nuova.testo=' ';
  expect(()=>prepara(y,VARIANTI)).toThrow();
});
it.each([3,-1,0.5,null,'1'])('rifiuta voti fuori scala %s', A=>{
  const {chiave}=prepara(dati(),VARIANTI);
  expect(()=>valuta(chiave,VARIANTI.map(({id})=>({id,A,B:1})))).toThrow();
});
