import type { Vista } from '@/mappe/fondi';
import type { Punto } from '@/mappe/formato';

export type PropsCartina = {
  punti: (Punto | null)[];
  nomi: string[];
  linea: Punto[];
  vista: Vista;
  /** Tappa da mettere con un tocco sulla mappa. */
  segna: number | null;
  onSposta: (i: number, p: Punto) => void;
};
/** La mappa che si muove c'è solo nel sito, che è l'unica versione pubblicata. */
export function Cartina(_: PropsCartina) { return null; }
