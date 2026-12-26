import type { Pixel } from '@/vettori/ricalco';
import type { Altezze } from './rilievo';
/** Nelle app installate non c'è WebAssembly: per ora solo sul sito. */
export const profonditaDi = async (_: Pixel): Promise<Altezze> => { throw new Error('non disponibile'); };
