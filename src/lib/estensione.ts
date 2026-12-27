/** L'estensione esiste solo in Chrome da computer: sul telefono non c'è nessun pannello. */
export type Aperta = { testo?: string; niente?: boolean; ferma?: string };
export const nelPannello = false;
export const leggiAperta = async (): Promise<Aperta> => ({ niente: true });
export const compilaAperta = async (_pacchetto: string): Promise<{ fatto?: string; ferma?: string }> => ({ ferma: 'Qui l’estensione non c’è.' });
