import type { Classifica } from './apprendimento';
import type { Argomento } from './argomenti';

/**
 * Giuste e date, per argomento, su 26 domande con risposta certa (26/12/2026). Si riscrive copiando l'uscita del workflow `Esame delle AI`.
 * OpenRouter ha risposto a 8 domande su 13: cambia modello ogni volta ed è spesso affollato.
 */
const ESITI: Record<string, Partial<Record<Argomento, [giuste: number, date: number]>>> = {
  'Qwen 3.8 27B': { cultura: [2, 3], calcolo: [4, 4], codice: [2, 3], traduzione: [2, 3], leggi: [2, 3], salute: [2, 2], natura: [1, 3], tecnica: [3, 3], scrittura: [0, 1], sintesi: [1, 1] },
  'GPT-OSS 20B': { cultura: [2, 3], calcolo: [4, 4], codice: [3, 3], traduzione: [2, 3], leggi: [0, 3], salute: [2, 2], natura: [0, 3], tecnica: [3, 3], scrittura: [1, 1], sintesi: [1, 1] },
  'GPT-OSS 120B': { cultura: [3, 3], calcolo: [4, 4], codice: [3, 3], traduzione: [3, 3], leggi: [1, 3], salute: [2, 2], natura: [1, 3], tecnica: [3, 3], scrittura: [0, 1], sintesi: [1, 1] },
  'Gemma 4 26B': { cultura: [2, 3], calcolo: [4, 4], codice: [3, 3], traduzione: [3, 3], leggi: [3, 3], salute: [2, 2], natura: [1, 3], tecnica: [3, 3], scrittura: [1, 1], sintesi: [1, 1] },
  'Gemini 3.5 Flash-Lite': { cultura: [3, 3], calcolo: [4, 4], codice: [3, 3], traduzione: [3, 3], leggi: [3, 3], salute: [2, 2], natura: [3, 3], tecnica: [3, 3], scrittura: [1, 1], sintesi: [1, 1] },
  'OpenRouter Free': { cultura: [2, 2], calcolo: [2, 2], codice: [1, 1], traduzione: [1, 1], salute: [1, 1], scrittura: [1, 1] },
};

/** I voti medi che il giudice ha dato alle risposte giuste e a quelle sbagliate della calibrazione: così le due misure si confrontano. */
const GIUSTA = 0.87, SBAGLIATA = 0.08;
export const ESAME: Classifica = Object.entries(ESITI).flatMap(([ia, per]) => {
  const righe = Object.entries(per).map(([argomento, [g, d]]) => ({ argomento, ia, peso: d, somma: g * GIUSTA + (d - g) * SBAGLIATA }));
  return [...righe, righe.reduce((t, r) => ({ ...t, peso: t.peso + r.peso, somma: t.somma + r.somma }), { argomento: '*', ia, peso: 0, somma: 0 })];
});
