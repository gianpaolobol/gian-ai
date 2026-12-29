/** Sono ammesse solo righe selezionate dalla bozza scritta dalla persona.
 * Nessun accesso a modello, ricordi, chiavi o storico. */
export function passi(testo: string): string[] {
  return testo.split(/\r?\n/).map(x => x.trim().replace(/^([-*•]|\d+[.)])\s+/, '')).filter(Boolean);
}
export function consegnaLocale(righe: string[]): string {
  if (!righe.length || righe.length > 12 || righe.some(x => !x.trim() || x.length > 500 || /[\r\n]/.test(x)))
    throw new Error('Scegli da 1 a 12 azioni, massimo 500 caratteri per riga.');
  return ['Prepara un piano per le seguenti attività e attendi la mia conferma prima di eseguirle.',
    ...righe.map((x, i) => (i + 1) + '. ' + x.trim())].join('\n');
}
