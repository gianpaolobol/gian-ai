import type { Classifica } from './apprendimento';
import type { Argomento } from './argomenti';

/** Giuste e date, per argomento. Si riscrive copiando l'uscita del workflow `Esame delle AI`. */
const ESITI: Record<string, Partial<Record<Argomento, [giuste: number, date: number]>>> = {};

/** Una risposta certa vale come un voto alto o basso del giudice, non 10 o 0: le due misure devono potersi confrontare. */
const GIUSTA = 0.85, SBAGLIATA = 0.2;
export const ESAME: Classifica = Object.entries(ESITI).flatMap(([ia, per]) => {
  const righe = Object.entries(per).map(([argomento, [g, d]]) => ({ argomento, ia, peso: d, somma: g * GIUSTA + (d - g) * SBAGLIATA }));
  return [...righe, righe.reduce((t, r) => ({ ...t, peso: t.peso + r.peso, somma: t.somma + r.somma }), { argomento: '*', ia, peso: 0, somma: 0 })];
});
