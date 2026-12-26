/** Impronta della copia della foto che sta per partire: la stessa calcolata dal server. */
export async function improntaFoto(foto: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(foto)));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
