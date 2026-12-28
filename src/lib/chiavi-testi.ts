/** Null = attiva. 'attesa' = un server sta finendo. 'muta' = un server non risponde. Una chiave confermata non è più nell'elenco. */
export type StatoChiave = 'attesa' | 'muta' | null | undefined;
/** La parola «annullata» si usa solo quando il database l'ha confermato: qui non c'è mai, perché ciò che è nell'elenco non lo è ancora. */
export const CONFERMATA = 'Chiave annullata: non esce più nulla.';
export const IN_VIAGGIO = 'Annullamento chiesto, non ancora registrato: finché non lo è, la chiave può ancora essere usata.';
export const testoStato = (s: Exclude<StatoChiave, null | undefined>) => s === 'attesa'
  ? 'Annullamento in corso: non accetta più domande. Un server sta finendo l’ultima risposta.'
  : 'Annullamento non confermato: non accetta più domande, ma un server non ha detto di aver finito. L’ultima risposta potrebbe ancora uscire.';
