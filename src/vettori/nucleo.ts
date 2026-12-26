import type { Base } from '@/lib/opere';
import type { Disegno, Segno } from './cad';
export const disponibile = false;
export type Tavola = { disegno: Disegno; segni: Segno[]; unita: string; avvisi: string[]; persi?: number };
const no = (): never => { throw new Error('I disegni si aprono dal sito di Gian AI.'); };
export const cad = async () => no();
export const apriDisegno = async (_nome: string, _dati: Uint8Array): Promise<Disegno> => no();
export const tavola = async (_tipo: 'disegno' | 'ritocco', _corpo: string, _base: Base | null): Promise<Tavola> => no();
