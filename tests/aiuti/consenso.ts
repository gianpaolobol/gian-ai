import { PERMESSI, VERSIONE } from '@/lib/consenso';
/** Tutti i permessi, come li riceve l'orchestratore. */
export const TUTTI: readonly string[] = [...PERMESSI];
/** La stessa cosa come la restituisce il database. */
export const SI = { permessi: [...PERMESSI] as string[], versione: VERSIONE };
