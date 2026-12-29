import { accessoCambiato } from './locale';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { svuotaMappe } from '@/mappe/memoria';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { azzeraRichieste, cambiaPermessi, leggiAccount, type Account } from './api';
import type { Permesso } from './consenso';
import { cambiaIdentita, identita, verifica } from './identita';
import { configurato, supabase } from './supabase';

export type Preferenze = { benvenuto: boolean; modello: string; vocePersonale: boolean; memoria: boolean; cambiaPassword: boolean };
const PREDEFINITE: Preferenze = { benvenuto: false, modello: 'auto', vocePersonale: true, memoria: true, cambiaPassword: false };
const CHIAVE = 'gian-ai.preferenze';

type Stato = {
  pronto: boolean;
  sessione: Session | null;
  preferenze: Preferenze;
  imposta: (p: Partial<Preferenze>) => void;
  account: Account | null;
  /** Dà o toglie permessi sul server; qui cambia solo ciò che il server ha confermato. */
  permetti: (concedi: Permesso[], togli?: Permesso[]) => Promise<void>;
};
const Contesto = createContext<Stato | null>(null);

export function FornitoreStato({ children }: { children: ReactNode }) {
  const [sessione, setSessione] = useState<Session | null>(null);
  const [preferenze, setPreferenze] = useState(PREDEFINITE);
  const [letto, setLetto] = useState<{ di: string; account: Account } | null>(null);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    let vivo = true;
    let eventi = 0;
    function ricevi(s: Session | null) {
      if (!vivo) return;
      accessoCambiato(s?.user.id ?? null);
      if (cambiaIdentita(s?.user.id ?? null)) {
        azzeraRichieste();
        setLetto(null);
      }
      setSessione(s);
    }
    (async () => {
      try {
        const salvate = await AsyncStorage.getItem(CHIAVE);
        if (vivo && salvate) setPreferenze({ ...PREDEFINITE, ...JSON.parse(salvate) });
      } catch { /* archivio non disponibile: valori predefiniti */ }
      try {
        if (configurato && !eventi) {
          const { data } = await supabase().auth.getSession();
          if (!eventi) ricevi(data.session);
        }
      } finally {
        if (vivo) setPronto(true);
      }
    })();
    const ascolto = configurato ? supabase().auth.onAuthStateChange((e, s) => { eventi++; if (e === 'SIGNED_OUT' || identita().id && identita().id !== s?.user.id) svuotaMappe(); ricevi(s); }) : null;
    return () => { vivo = false; ascolto?.data.subscription.unsubscribe(); };
  }, []);

  // Sul telefono il rinnovo della sessione si ferma in secondo piano: va ripreso al ritorno, altrimenti l'accesso scade.
  useEffect(() => {
    if (Platform.OS === 'web' || !configurato) return;
    const segui = (s?: string | null) => { void (s === 'active' ? supabase().auth.startAutoRefresh() : supabase().auth.stopAutoRefresh()); };
    segui(AppState.currentState);
    const ascolto = AppState.addEventListener('change', segui);
    return () => ascolto.remove();
  }, []);

  const utente = sessione?.user.id, chi = identita();
  useEffect(() => {
    let vivo = true;
    if (!utente) { setLetto(null); return; }
    leggiAccount().then((account) => vivo && setLetto({ di: utente, account })).catch(() => vivo && setLetto(null));
    return () => { vivo = false; };
  }, [utente, chi]);
  // Mentre si legge quello di chi è appena entrato, quello di prima non vale più: nemmeno per un istante.
  const account = letto && letto.di === utente ? letto.account : null;

  const imposta = useCallback((p: Partial<Preferenze>) => {
    setPreferenze((prima) => {
      const nuove = { ...prima, ...p };
      AsyncStorage.setItem(CHIAVE, JSON.stringify(nuove)).catch(() => {});
      return nuove;
    });
  }, []);

  const permetti = useCallback(async (concedi: Permesso[], togli: Permesso[] = []) => {
    verifica(chi, utente);
    const permessi = await cambiaPermessi({ concedi, togli });
    // Si rilegge l'account: con Gemini cambia l'elenco delle AI, e se non era ancora arrivato ora serve.
    verifica(chi);
    const nuovo = await leggiAccount().catch(() => null);
    verifica(chi);
    if (utente) setLetto((l) => (l?.di !== utente && !nuovo ? l : { di: utente, account: nuovo ?? { ...l!.account, permessi } }));
  }, [utente, chi]);

  const valore = useMemo(() => ({ pronto, sessione, preferenze, imposta, account, permetti }), [pronto, sessione, preferenze, imposta, account, permetti]);
  return <Contesto.Provider value={valore}>{children}</Contesto.Provider>;
}

export function useStato(): Stato {
  const s = useContext(Contesto);
  if (!s) throw new Error('FornitoreStato mancante');
  return s;
}
