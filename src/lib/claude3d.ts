import { senzaSegreti } from './segreti';

/**
 * 3D Builds è una funzione dell'app Claude (beta dal 21/12/2026, piani Pro, Max e Ultra). Non risulta un'API: Gian AI non può usarla da sola.
 * Qui si prepara soltanto una bozza, che resta sul dispositivo: l'utente la legge, la corregge, la copia e la incolla lui in Claude.
 */
export const CLAUDE = 'https://claude.ai/new';
const MASSIMO = 1_500, pulito = (t: string) => senzaSegreti(t).replace(/(?:https?:\/\/|www\.)\S+/gi, '[link tolto]').replace(/\s+/g, ' ').trim();
export function richiestaClaude(titolo: string, chiesta: string, misure?: { x: number; y: number; z: number } | null): string {
  const cifra = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
  const dopo = [misure && `Misure della prima versione: ${cifra(misure.x)} × ${cifra(misure.y)} × ${cifra(misure.z)} mm.`, 'Lo stampo in 3D: controlla che si possa stampare e dimmi cosa non hai potuto verificare.'].filter(Boolean).join('\n');
  const prima = `Usa 3D Builds per progettare: ${pulito(titolo).slice(0, 120)}.`, t = pulito(chiesta), spazio = MASSIMO - prima.length - dopo.length - 20;
  return [prima, t && `Richiesta: ${t.length > spazio ? `${t.slice(0, Math.max(0, spazio - 1))}…` : t}`, dopo].filter(Boolean).join('\n');
}
