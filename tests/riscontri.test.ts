// [Codex] Pertinenza degli estratti, indipendente dal punteggio del motore.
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
