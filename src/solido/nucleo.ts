import type { ManifoldToplevel } from 'manifold-3d';
import type { Allegato } from '@/lib/opere';
import type { Maglia, Solido } from './esporta';

/** Le app installate non hanno WebAssembly: per ora i modelli si costruiscono dal sito. */
export const disponibile = false;
export async function solido(_sorgente: string, _carattere: () => Promise<ArrayBuffer>, _allegato: Allegato | null = null): Promise<Solido> { throw new Error('I modelli 3D si costruiscono dal sito gian-ai.expo.app.'); }
export const carica = async (): Promise<ManifoldToplevel> => { throw new Error('non disponibile'); };
export const maglia = (_n: string, _d: Uint8Array): Maglia => { throw new Error('non disponibile'); };
