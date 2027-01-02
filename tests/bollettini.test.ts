// [Codex] Copertura dei bollettini brevi oltre alle condizioni elementari.
import {it,expect} from 'vitest';
import {criterioLocale,pertinenti} from '@/server/riscontri';

const criterio=criterioLocale('Meteo a Modena domani?',new Date('2027-01-01T10:00:00Z'))!;
const filtra=(testo:string)=>pertinenti([{titolo:'Meteo Modena',testo}],criterio);
const condizioni=['pioggia debole','vento forte','neve debole','venti moderati','piogge deboli','cielo poco nuvoloso','parzialmente nuvoloso','foschia','nebbia fitta','rovesci sparsi','temporali isolati','schiarite','pioggia moderata e vento forte','minima -2°C, massima 5°C'];
it.each(condizioni)('accetta solo per il giorno e il comune corretti, %s',meteo=>{
  for (const inizio of ['Previsioni ','Meteo Modena ','']){
    const voce=inizio+'2 gennaio 2027: '+meteo;
    expect(filtra(voce)[0]?.testo).toBe(voce);
    expect(filtra(voce.replace('2 gennaio','3 gennaio'))).toEqual([]);
    expect(filtra(voce+' a BOLOGNA')).toEqual([]);
    expect(filtra(voce+' su parma')).toEqual([]);
    expect(filtra(voce+' e Bologna: neve')).toEqual([]);
    expect(filtra(inizio+'2 gennaio 2027: Ravenna, '+meteo)).toEqual([]);
  }
});
it.each(['forte','debole','venti','vento forte da Parma','pioggia debole a Carpi','vento Forte dei Marmi','pioggia debole e concerto','sole o pioggia secondo le zone'])('scarta voce ambigua %s', testo=>{
  expect(filtra('Previsioni 2 gennaio 2027: '+testo)).toEqual([]);
});
