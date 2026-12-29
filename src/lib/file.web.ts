import { verifica, type Identita } from './identita';
/** Consegna un file. Sul telefono apre «Condividi», da cui si salva in File o si manda; sul computer lo scarica. */
export async function consegna(nome: string, dati: Uint8Array, tipo: string, chi: Identita): Promise<void> {
  verifica(chi);
  const file = new File([dati as BlobPart], nome, { type: tipo });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    // Annullato dall'utente: non è un errore. Rifiutato dal telefono: si scarica.
    catch (e) { if ((e as Error).name === 'AbortError') return; }
  }
  verifica(chi);
  const url = URL.createObjectURL(file), a = document.createElement('a');
  a.href = url; a.download = nome; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
