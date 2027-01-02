// [Codex] Orologio e risultati sintetici.
import {it,expect} from 'vitest';
import {MODELLI} from '@/server/modelli';
import {TempiRecenti} from '@/server/tempi-recenti';
import type {Contesto} from '@/server/apprendimento';
const [a,b,c,altro]=['cloudflare-120b','groq-120b','groq-qwen','gemini-lite'].map(id=>MODELLI.find(m=>m.id===id)!);
const x:Contesto={argomento:'ricerca',classifica:[],delicato:false};
const ora=1000000;
function misura(ms=[800,850,900],modello=b){
  const t=new TempiRecenti();
  for(const n of [3100,3800,2900])t.registra(a,x,n,true,ora);
  for(const n of ms)t.registra(modello,x,n,true,ora);
  return t;
}
it('porta davanti solo un modello ammesso, affidabile e di qualità almeno pari',()=>{
  const t=misura(), candidati=[a,c,b];
  expect(t.ordina(candidati,x,ora)).toEqual([b,a,c]);
  expect(candidati).toEqual([a,c,b]);
  expect(t.ordina([a,c],x,ora)).toEqual([a,c]);
});
it('mantiene la priorità se il candidato rapido ha qualità inferiore o cambia il trattamento dati',()=>{
  const t=misura(undefined,c);
  expect(t.ordina([a,c],{...x,classifica:[{ia:c.etichetta,argomento:x.argomento,peso:20,somma:0}]},ora)).toEqual([a,c]);
  const s=misura(undefined,altro);
  expect(s.ordina([a,altro],{...x,classifica:[{ia:altro.etichetta,argomento:x.argomento,peso:20,somma:20}]},ora)).toEqual([a,altro]);
});
it('può promuovere un modello diverso con stima superiore',()=>{
  const t=misura(undefined,c);
  expect(t.ordina([a,c],{...x,classifica:[{ia:c.etichetta,argomento:x.argomento,peso:20,somma:20}]},ora)).toEqual([c,a]);
});
it.each(['leggi','natura','salute'] as const)('esclude il tema %s anche con flag errato',argomento=>{
  const y={...x,argomento}, t=new TempiRecenti();
  for(let i=0;i<5;i++){t.registra(a,y,4000,true,ora);t.registra(b,y,100,true,ora);}
  expect(t.ordina([a,b],y,ora)).toEqual([a,b]);
});
it('non riusa segnali su altri temi, con rischio, nel passato o dopo quindici minuti',()=>{
  const t=misura();
  expect(t.ordina([a,b],{...x,argomento:'codice'},ora)).toEqual([a,b]);
  expect(t.ordina([a,b],{...x,delicato:true},ora)).toEqual([a,b]);
  for(const n of [ora-1,ora+900000])expect(t.ordina([a,b],x,n)).toEqual([a,b]);
});
it('ignora dati insufficienti o guadagni marginali e sospende la promozione dopo scarto',()=>{
  for(const v of [[100,100],[100,2850,3000],[NaN,-1,50]])expect(misura(v).ordina([a,b],x,ora)).toEqual([a,b]);
  const t=misura();
  t.registra(b,x,100,false,ora);
  expect(t.ordina([a,b],x,ora)).toEqual([a,b]);
});
