import { lazy, Suspense } from 'react';
import { useStato } from '@/lib/stato';
import { identita } from '@/lib/identita';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Avviso, Bottone, Campo, Testo } from './Base';
import { eliminaProgetto, progetti, salvaProgetto, scheda, type Progetto } from '@/lib/progetti';
import type { Allegato } from '@/lib/opere';

const Officina = lazy(() => import('./Officina').then(m => ({ default: m.Officina })));

type Props = { allega: (a: Allegato) => void; chiudi: () => void };
export function Progetti(props: Props) {
  const { sessione } = useStato();
  return sessione ? <Schede key={sessione.user.id} {...props} /> : null;
}

function Schede({ allega, chiudi }: Props) {
  const [chi] = useState(identita);
  const [lista, aggiorna] = useState<Progetto[]>([]);
  const [p, scegli] = useState<Progetto>();
  const [nome, titolo] = useState(''), [note, scrivi] = useState('');
  const [errore, avvisa] = useState(''), [attesa, aspetta] = useState(true), [conferma, chiedi] = useState(false);
  const apri = (v?: Progetto) => { scegli(v); titolo(v?.nome ?? ''); scrivi(v?.note ?? ''); chiedi(false); avvisa(''); };
  async function esegui(f: () => Promise<void>) {
    if (chi.signal.aborted) return;
    aspetta(true); avvisa('');
    try { await f(); } catch (e) { avvisa(e instanceof Error ? e.message : 'Riprova.'); }
    finally { aspetta(false); }
  }
  useEffect(() => { void esegui(async () => aggiorna(await progetti())); }, []);
  const modificato = nome !== p?.nome || note !== p?.note;
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
    <Testo tipo="titolo">Progetti</Testo>
    <Testo tipo="nota">Le schede restano nel tuo account. Solo quella che alleghi entra nella conversazione quando premi Invia.</Testo>
    {errore ? <Avviso>{errore}</Avviso> : null}
    <Campo etichetta="Nome del progetto" value={nome} onChangeText={titolo} maxLength={80} editable={!attesa} />
    <Campo etichetta="Obiettivi, fonti e decisioni" value={note} onChangeText={scrivi} maxLength={6000} multiline editable={!attesa} style={{ minHeight: 100 }} />
    <Bottone testo={p ? 'Salva modifiche' : 'Crea progetto'} attesa={attesa} disabilitato={!nome.trim() || !note.trim() || !modificato || attesa} onPress={() => void esegui(async () => {
      const nuovo = await salvaProgetto(nome, note, p);
      aggiorna(v => [nuovo, ...v.filter(x => x.id !== nuovo.id)]); apri(nuovo);
    })} />
    {p && !modificato ? <View style={{ gap: 10 }}>
      <Suspense fallback={<Testo>Carico l’officina…</Testo>}><Officina key={p.id + p.versione} p={p} attesa={attesa} salva={nuove => void esegui(async () => {
        const v = await salvaProgetto(p.nome, nuove, p);
        aggiorna(r => [v, ...r.filter(x => x.id !== p.id)]); apri(v);
      })} /></Suspense>
      <Bottone testo={'Allega versione ' + p.versione} disabilitato={attesa} onPress={() => { if (!chi.signal.aborted) allega(scheda(p)); }} />
      {conferma ? <Avviso>La scheda verrà eliminata. Le copie già inviate rimarranno nelle chat.</Avviso> : null}
      <Bottone testo={conferma ? 'Conferma eliminazione' : 'Elimina progetto'} variante="linea" disabilitato={attesa} onPress={() => {
        if (!conferma) { chiedi(true); return; }
        void esegui(async () => { await eliminaProgetto(p); aggiorna(v => v.filter(x => x.id !== p.id)); apri(); });
      }} />
      {conferma ? <Bottone testo="Annulla" variante="linea" onPress={() => chiedi(false)} /> : null}
    </View> : null}
    {p ? <Bottone testo="Nuova scheda" variante="linea" disabilitato={attesa} onPress={() => apri()} /> : null}
    {lista.map(x => <Bottone key={x.id} variante="linea" disabilitato={attesa} testo={x.nome + ' · v' + x.versione} onPress={() => apri(x)} />)}
    <Bottone testo="Chiudi progetti" variante="linea" onPress={chiudi} />
  </ScrollView>;
}
