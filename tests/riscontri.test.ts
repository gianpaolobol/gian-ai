// [Codex] Pertinenza degli estratti, indipendente dal punteggio del motore.
import {giornoRoma} from '@/server/coerenza';
import {it,expect} from 'vitest';
import {criterioLocale, pertinenti} from '@/server/riscontri';
const ora = new Date('2027-01-31T23:15:00Z');
const meteo = criterioLocale('Che tempo fa a Reggio Emilia domani?',ora)!;
const verifica = (testo:string) => pertinenti([{testo,titolo:'Avviso',url:'https://esempio.it'}],meteo);
it.each(['Reggio Emilia - previsioni meteo 2 febbraio 2027, pioggia.', 'Meteo Reggio Emilia 02/02/2027 sole', 'Reggio Emilia 2027-02-02, temperatura 4°C'])('accetta %s', t=>expect(verifica(t)).toHaveLength(1));
it.each(['Parma meteo 2 febbraio 2027','Reggio Emilia notizie sul traffico 2 febbraio 2027','Reggio Emilia meteo 1 febbraio','Reggio Emilia meteo 2 febbraio 2026','Reggio Emilia meteo 12 febbraio', 'Reggio Emilia meteo 02/02/26','Reggio Emilia clima medio a febbraio'])('esclude %s',t=>expect(verifica(t)).toEqual([]));
it.each(['Eventi domani vicino a me','Meteo a Milano oggi e domani','Concerti a Bologna','Treni per Ferrara domani','Meteo a Roma e a Firenze domani'])('lascia inalterata una richiesta ambigua o fuori ambito %s', q=>expect(criterioLocale(q,ora)).toBeNull());
it('non confonde concerto e meteo',()=>{
  const criterio=criterioLocale('Ci sono concerti domani sera a Bologna?',ora)!;
  const f=(testo:string)=>({testo,titolo:'Bologna',url:'https://esempio.it'});
  expect(pertinenti([f('Meteo 2 febbraio'),f('Concerto il 2 febbraio 2027')],criterio)).toEqual([f('Concerto il 2 febbraio 2027')]);
});
it.each(['Meteo Reggio Emilia 2026-02-02','Meteo Reggio Emilia https://pagina.it/2027-02-02','Meteo Reggio Emilia\n\nSport a Udine il 2 febbraio 2027'])('non recupera una data da una fonte incoerente %s', t=>expect(verifica(t)).toEqual([]));
const capodanno = new Date('2027-01-01T10:00:00Z');
const oggi = (testo:string,titolo='Rubrica regionale',q='Meteo a Parma oggi?') =>
  pertinenti([{testo,titolo,url:'https://esempio.it'}],criterioLocale(q,capodanno)!);
it('non unisce due città e due giorni per il concerto',()=>{
  expect(oggi('Parma: concerti del 3 gennaio. A Modena il 1 gennaio 2027.','Rubrica regionale','Concerti a Parma oggi?')).toEqual([]);
});
it.each([
  'Meteo regionale. Parma, 5 gennaio: neve. Modena, 1 gennaio 2027: sereno.',
  'Meteo Parma, pubblicato il 1 gennaio 2027. Previsioni per il 6 gennaio 2027: pioggia.',
  'Meteo Parma aggiornato il 1 gennaio 2027, previsioni per il 5 gennaio.',
  'Meteo Parma 2 gennaio, Modena 1 gennaio 2027.',
  'Meteo Parma, Modena 1 gennaio 2027: sole.',
  'Meteo Parma e Modena 1 gennaio 2027.',
  '1 gennaio 2027 pioggia a modena.',
  'Previsioni a Modena il 1 gennaio 2027, sole.',
  'Aggiornamento del 1 gennaio 2027, meteo per Parma.',
])('scarta date editoriali e voci miste %s', t=>expect(oggi(t,'Meteo Parma')).toEqual([]));
it('conserva soltanto la voce verificata',()=>{
  const righe=oggi('Meteo Parma il 1 gennaio 2027, sereno. Modena il 2 gennaio 2027, pioggia.');
  expect(righe).toHaveLength(1);
  expect(righe[0].testo).toContain('sereno');
  expect(JSON.stringify(righe)).not.toMatch(/Modena|pioggia/);
});
it('mantiene il luogo se segue una richiesta di dettagli',()=>{
  expect(criterioLocale('Che mostre ci sono oggi a Modena? Indica il giorno e la sede.',capodanno)?.luogo).toBe('modena');
});
it.each(['Previsioni DATA, nuvoloso, massima 9 gradi','Meteo Modena DATA: Pioggia','Meteo Modena DATA: pioggia'])('mantiene la voce meteo valida in ogni giorno del 2027 con %s',modello=>{
  let valide=0;
  for(let i=0;i<365;i++){
    const ora=new Date(Date.UTC(2027,0,1+i,10));
    const criterio=criterioLocale('Che tempo fa domani a Modena?',ora)!;
    const testo=modello.replace('DATA',giornoRoma(ora,1));
    valide+=pertinenti([{titolo:'Meteo Modena',testo}],criterio).length;
  }
  expect(valide).toBe(365);
});
it.each(['Previsioni 1 gennaio 2027 a Modena','Previsioni 1 gennaio 2027: Modena','Previsioni 1 gennaio 2027. Modena: sole','Previsioni 1 gennaio 2027, pubblicato oggi'])('non eredita la città con %s', t=>expect(oggi(t,'Meteo Parma')).toEqual([]));
it.each(['– Bologna: pioggia','- Bologna: temporali','(Bologna): pioggia','su Bologna: neve','sole, poi a Bologna neve','neve Bologna','sole su bologna','vento e pioggia (Bologna)'])('la previsione con altra località non eredita il titolo %s',coda=>{
  for(const prefisso of ['Previsioni ','']){
    expect(oggi(prefisso+'1 gennaio 2027 '+coda,'Meteo Parma')).toEqual([]);
  }
});
it.each(['Previsioni 1 gennaio 2027 – Pioggia','1 gennaio 2027, nuvoloso, massima 9 gradi','1 gennaio 2027 sole','1 gennaio 2027: temperatura 4°C'])('eredità circoscritta a un bollettino %s',testo=>{
  expect(oggi(testo,'Meteo Parma')).toHaveLength(1);
});

it.each(['– Bologna: pioggia','- Bologna: temporali','(Bologna): pioggia','su Bologna: neve'])('non confonde i comuni nemmeno con la città ripetuta nel testo %s',coda=>{
  expect(oggi('Meteo Parma 1 gennaio 2027 '+coda,'Meteo Parma')).toEqual([]);
});
it.each(['Bologna','BOLOGNA','bologna'])('la grafia di %s non cambia il filtro',citta=>{
  for(const prefisso of ['Meteo Parma ','Previsioni Parma ','Previsioni ','','Parma il ']){
    for (const voce of ['– CITTA: pioggia','- CITTA: temporali','(CITTA): pioggia','su CITTA: neve','sole e neve a CITTA']){
      expect(oggi(prefisso+'1 gennaio 2027 '+voce.replace('CITTA',citta),'Meteo Parma')).toEqual([]);
    }
  }
});
it.each(['Pioggia a Parma il 1 gennaio 2027','Previsioni Parma 1 gennaio 2027, cielo sereno','Meteo per Parma 1 gennaio 2027, sole','1 gennaio 2027 a Parma: pioggia','PARMA 1 gennaio 2027: PIOGGIA'])('meteo locale esplicito %s', t=>expect(oggi(t)).toHaveLength(1));
