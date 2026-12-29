import { DETTATURA_MS } from './limiti';

/** Solo una build preparata e una scelta esplicita per questa registrazione. */
export function modalitaDettatura(nativa: boolean, abilitata: boolean, scelta: boolean) {
  const sfondo = nativa && abilitata && scelta;
  return { sfondo, secondi: DETTATURA_MS / 1000 };
}
