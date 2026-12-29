/** Una nuova generazione anche tornando da B ad A. Il rinnovo del token invece conserva il lavoro. */
let controller = new AbortController();
let attuale = { id: undefined as string | null | undefined, signal: controller.signal, numero: 0 };
export const identita = () => attuale;
export type Identita = ReturnType<typeof identita>;
export function cambiaIdentita(id: string | null) {
  if (attuale.id === id) return false;
  const prima = controller;
  controller = new AbortController();
  attuale = { id, signal: controller.signal, numero: attuale.numero + 1 };
  prima.abort();
  return true;
}
export function verifica(chi: Identita, id = chi.id) {
  if (chi !== attuale || chi.id !== id || chi.id === null) throw new Error('Accesso cambiato. Riapri la schermata.');
}
export const chiaveLocale = (nome: string) => attuale.id ? attuale.id + ':' + nome : nome;
