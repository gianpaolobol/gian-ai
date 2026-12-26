import { describe, expect, it } from 'vitest';
import { addestra, esempi, riconosci, type Argomento } from '@/server/argomenti';

/** Frasi scritte a parte, mai usate per addestrare. */
const NUOVE: [string, Argomento][] = [
  ['ciao Gian AI, tutto bene?', 'conversazione'], ['ti ringrazio, a domani', 'conversazione'], ['raccontami qualcosa di divertente', 'conversazione'],
  ['chi fu Napoleone?', 'cultura'], ['in che anno è stata costruita la torre Eiffel', 'cultura'], ['spiegami cosa fu il futurismo', 'cultura'], ['chi ha scritto la Divina Commedia', 'cultura'], ['che cos’è la gravità', 'cultura'],
  ['quanto fa 340 meno 17', 'calcolo'], ['quanti metri cubi è una stanza 5x4x3', 'calcolo'], ['calcola lo sconto del 15% su 89 euro', 'calcolo'], ['risolvi 3x + 5 = 20', 'calcolo'],
  ['come scrivo un ciclo while in python', 'codice'], ['la mia funzione php restituisce null', 'codice'], ['errore cors in javascript', 'codice'], ['scrivi una query sql che unisce due tabelle', 'codice'],
  ['scrivi una mail per disdire un appuntamento', 'scrittura'], ['riscrivi la frase in modo più gentile', 'scrittura'], ['scrivi un messaggio di compleanno per mia sorella', 'scrittura'], ['scrivi un breve racconto di fantasmi', 'scrittura'],
  ['come si dice finestra in inglese', 'traduzione'], ['traduci questo messaggio in francese', 'traduzione'], ['cosa significa questa parola spagnola', 'traduzione'],
  ['fammi la sintesi di questo articolo', 'sintesi'], ['riassumi il verbale in dieci righe', 'sintesi'], ['estrai i punti chiave da questi appunti', 'sintesi'],
  ['mi serve un permesso per costruire un soppalco?', 'leggi'], ['cosa dice la norma sulla sicurezza nei cantieri', 'leggi'], ['posso fare ricorso contro una multa', 'leggi'], ['quando serve la cila', 'leggi'], ['quanto preavviso per disdire un contratto di affitto', 'leggi'],
  ['ho la febbre alta, che faccio?', 'salute'], ['quali sono i sintomi della celiachia', 'salute'], ['mi fa male la spalla quando dormo', 'salute'], ['posso prendere l’aspirina a stomaco vuoto', 'salute'],
  ['come riconosco un’amanita', 'natura'], ['i porcini crescono sotto le querce?', 'natura'], ['quali funghi hanno la volva', 'natura'], ['che pianta ha le foglie a cuore', 'natura'],
  ['quale temperatura per stampare in PETG', 'tecnica'], ['il pezzo stampato si stacca dal piatto', 'tecnica'], ['come cambio la guarnizione del lavandino', 'tecnica'], ['che ugello uso per il filamento caricato', 'tecnica'],
  ['cosa cucino con le zucchine', 'consigli'], ['consigliami un libro giallo', 'consigli'], ['cosa vedere a Siviglia in due giorni', 'consigli'], ['idee per arredare una camera piccola', 'consigli'],
];

describe('argomenti', () => {
  it('riconosce frasi mai viste', () => {
    const errori = NUOVE.filter(([t, a]) => riconosci([t]).argomento !== a).map(([t, a]) => `${t} → ${riconosci([t]).argomento} invece di ${a}`);
    console.log(`frasi nuove: ${NUOVE.length - errori.length}/${NUOVE.length}\n${errori.join('\n')}`);
    expect(1 - errori.length / NUOVE.length).toBeGreaterThanOrEqual(0.85);
  });
  it('regge la prova togliendo a turno un quinto degli esempi', () => {
    const e = esempi(); let giusti = 0;
    for (let k = 0; k < 5; k++) { const c = addestra(e.filter((_, i) => i % 5 !== k)); giusti += e.filter((_, i) => i % 5 === k).filter(([t, a]) => c(t).argomento === a).length; }
    console.log(`validazione incrociata: ${giusti}/${e.length}`);
    expect(giusti / e.length).toBeGreaterThanOrEqual(0.75);
  });
  it('una domanda breve si capisce da quella prima; il codice incollato è codice', () => {
    expect(riconosci(['quali funghi hanno le lamelle bianche e la volva', 'e quelli?']).argomento).toBe('natura');
    expect(riconosci(['che dici?\n```\nx\n```']).argomento).toBe('codice');
    expect(riconosci(['']).argomento).toBe('conversazione');
  });
});
