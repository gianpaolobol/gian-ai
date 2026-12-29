const FORMA = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** Un UUID completo, scritto sempre nello stesso modo: due grafie della stessa chiave devono risultare uguali. Null = non lo è. */
export function uuid(v: unknown): string | null { const t = typeof v === 'string' ? v.toLowerCase() : ''; return FORMA.test(t) ? t : null; }
