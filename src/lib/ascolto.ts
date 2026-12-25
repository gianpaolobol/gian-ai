/**
 * Capisce quando una persona parla e quando ha finito, adattandosi al rumore della stanza.
 * Una soglia fissa taglia chi parla piano e non si ferma mai dove c'è rumore.
 */
const STACCO = 11;
const MINIMO = -50;
export const PAUSA_MS = 2_000;
export const ATTESA_MS = 8_000;

export function creaAscolto(inizio: number) {
  let fondo = -45;
  let ultima: number | null = null;
  let sentiti = 0;
  return {
    /** Livello in dB. Risponde cosa fare: continuare, chiudere perché ha finito, o smettere perché nessuno parla. */
    senti(db: number, adesso: number): 'continua' | 'finito' | 'silenzio' {
      const parla = db > Math.max(MINIMO, fondo + STACCO);
      // Il fondo scende subito e risale piano, così la voce non viene scambiata per rumore.
      fondo = db < fondo ? fondo + (Math.max(db, -75) - fondo) * 0.4 : fondo + (Math.min(db, -20) - fondo) * (parla ? 0.02 : 0.05);
      if (parla) { sentiti++; ultima = adesso; }
      // Un colpo isolato non è una frase.
      if (sentiti < 3) return adesso - inizio > ATTESA_MS ? 'silenzio' : 'continua';
      return ultima !== null && adesso - ultima > PAUSA_MS ? 'finito' : 'continua';
    },
  };
}

/** Da dB a un'altezza tra 0 e 1, per la sfera e per l'onda. */
export const altezza = (db: number | undefined) => (db === undefined ? 0 : Math.min(1, Math.max(0, (db + 55) / 45)));

/** C'è stata una voce, anche piano? Senza misure si risponde sì: meglio una trascrizione in più che una frase persa. */
export function haParlato(livelli: number[]): boolean {
  if (livelli.length < 5) return true;
  const ordinati = [...livelli].sort((a, b) => a - b);
  const fondo = ordinati[Math.floor(ordinati.length * 0.1)];
  return ordinati[ordinati.length - 2] - fondo > 7;
}
