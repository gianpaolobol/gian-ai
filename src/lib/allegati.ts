import type { Pixel } from '@/vettori/ricalco';
import type { Allegato, TipoAllegato } from './opere';
/** Nelle app installate non c'è ancora: DWG, ricalco e 3D usano motori del browser. */
export const disponibile = false;
export type Conservato = { nome: string; tipo: TipoAllegato; dati: Uint8Array };
export const ritrovaAllegato = async (_id: string): Promise<Conservato | null> => null;
export const scegliFile = async (): Promise<File | null> => null;
export const pixel = async (_d: Uint8Array, _l: number): Promise<Pixel> => { throw new Error('non disponibile'); };
export const perAI = async (_id: string): Promise<string | null> => null;
export const perScultura = async (_id: string): Promise<string | null> => null;
export const allega = async (_f: File): Promise<Allegato> => { throw new Error('Gli allegati si usano dal sito di Gian AI.'); };
