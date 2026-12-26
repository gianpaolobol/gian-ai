import type { Forma } from '@/lib/opere';

/**
 * Generatori di immagini gratuiti. Verificato il 26/12/2026: solo Cloudflare Workers AI è gratuito via API, senza carta e senza
 * conservare i dati (developers.cloudflare.com/workers-ai/platform/pricing). Neuroni a immagine da un megapixel: FLUX.2 klein 4B 104,
 * FLUX.1 schnell circa 58. Con i tetti qui sotto sono al massimo 2.400 al giorno, che si sommano ai circa 7.500 delle AI di `modelli.ts`.
 * A pagamento, quindi esclusi: Nano Banana (Google, 0,034 $ a immagine, nessuna quota gratuita via API) e Muse Image (Meta, 0,01 $).
 */
export const GENERATORI = [
  { id: 'cloudflare-flux2', fornitore: 'cloudflare' as const, modello: '@cf/black-forest-labs/flux-2-klein-4b', etichetta: 'FLUX.2 klein', minuto: 5, giorno: 20 },
  { id: 'cloudflare-flux1', fornitore: 'cloudflare' as const, modello: '@cf/black-forest-labs/flux-1-schnell', etichetta: 'FLUX.1 schnell', minuto: 5, giorno: 5 },
];
export const MISURE: Record<Forma, [number, number]> = { quadrata: [1024, 1024], orizzontale: [1344, 768], verticale: [768, 1344] };

const SESSO = /\b(nude|nudity|naked|topless|nsfw|porn\w*|erotic\w*|sexual\w*|sexy|genital\w*|nipples?|lingerie|hentai|fetish|nud[oiae]|erotic[oa]|sess(o|uale|uali))\b/i;
const VIOLENZA = /\b(gore|gory|beheading|dismember\w*|mutilat\w*|corpses?|decapitat\w*|smembrat\w*)\b/i;
export const vietata = (prompt: string) => SESSO.test(prompt) || VIOLENZA.test(prompt);

export function richiesta(modello: string, prompt: string, forma: Forma, seme: number): { body: BodyInit; headers: Record<string, string> } {
  const [w, h] = MISURE[forma];
  if (!modello.includes('flux-2')) return { body: JSON.stringify({ prompt, steps: 4, seed: seme }), headers: { 'content-type': 'application/json' } };
  // FLUX.2 vuole un modulo a più parti: l'intestazione la mette `fetch`.
  const f = new FormData();
  for (const [k, v] of Object.entries({ prompt, width: w, height: h, seed: seme })) f.append(k, String(v));
  return { body: f, headers: {} };
}
/** Base64 e tipo riconosciuto dai primi byte; null se non è un'immagine. */
export function leggiImmagine(corpo: any): { dati: string; tipo: string } | null {
  const d = corpo?.result?.image ?? corpo?.image;
  if (typeof d !== 'string' || d.length < 1_000) return null;
  const dati = d.replace(/^data:[^,]+,/, ''), tipo = dati.startsWith('/9j/') ? 'image/jpeg' : dati.startsWith('iVBOR') ? 'image/png' : dati.startsWith('UklGR') ? 'image/webp' : null;
  return tipo && { dati, tipo };
}
