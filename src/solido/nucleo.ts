import type { Solido } from './esporta';

/** Le app installate non hanno WebAssembly: per ora i modelli si costruiscono dal sito. */
export const disponibile = false;
export async function solido(_sorgente: string, _carattere: () => Promise<ArrayBuffer>): Promise<Solido> { throw new Error('I modelli 3D si costruiscono dal sito gian-ai.expo.app.'); }
