import { UsoOggi } from '@/components/UsoOggi';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import { AiLocale } from '@/components/AiLocale';
import { Amici } from '@/components/Amici';
import { Chiavi } from '@/components/Chiavi';
import { Avviso, Bottone, Testo } from '@/components/Base';
import { Pagina, Riga, Sezione } from '@/components/Pagina';
import { chiama, leggiPermessi } from '@/lib/api';
import type { Permesso } from '@/lib/consenso';
import { IN_VOLO, eliminaFinche, fermatoTesto } from '@/lib/eliminazione';
import { svuotaImmagini } from '@/lib/immagini';
import { svuotaMappe } from '@/mappe/memoria';
import { parla, sblocca, zitto } from '@/lib/audio';
import { useStato } from '@/lib/stato';
import { identita } from '@/lib/identita';
import { supabase } from '@/lib/supabase';
import { colori } from '@/lib/tema';

const NOMI: Record<string, string> = { free: 'Free', pro: 'Pro', plus: 'Plus' };
type Esito = { id: string; etichetta: string; fornitore: string; attivo: boolean; esito: string; ms?: number };

const PERMESSI_VISTI: [Permesso, string, string][] = [
  ['groq', 'Dati riservati a Groq', 'Ricordi, file, GitHub, altre app e le chat che li contengono.'],
  ['cloudflare', 'Dati riservati a Cloudflare', 'Gli stessi dati, presso Cloudflare.'],
  ['openrouter', 'Dati riservati a OpenRouter', 'Gli stessi dati, presso OpenRouter.'],
  ['web', 'Cerca sul web nelle chat riservate', 'Partono solo le tue ultime domande, verso Groq, Tavily o archivi pubblici.'],
  ['voce', 'Trascrivi la mia voce', 'La registrazione va a Groq. Spento: niente dettatura né conversazione a voce.'],
  ['foto', 'Leggi le foto senza chiedere', 'Spento: chiede ogni volta. Se scrivi di non mandarla non parte mai.'],
  ['immagini', 'Crea immagini', 'La descrizione va a Cloudflare.'],
  ['gemini', 'Gemini, anche con i ricordi', 'Google usa ciò che riceve per addestrare. Mai file, GitHub o dati di altre app.'],
];
const durata = (sec: number) => `${Math.floor(sec / 3600)} h ${Math.floor((sec % 3600) / 60)} min`;

function Interruttore({ titolo, nota, valore, onChange }: { titolo: string; nota: string; valore: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
      <View style={{ flex: 1, gap: 2 }}><Testo>{titolo}</Testo><Testo tipo="nota">{nota}</Testo></View>
      <Switch aria-label={titolo} value={valore} onValueChange={onChange} trackColor={{ true: colori.fucsia, false: colori.bordo }} thumbColor={colori.testo} {...(Platform.OS === 'web' ? { activeThumbColor: colori.testo } : {})} />
    </View>
  );
}

export default function Impostazioni() {
  const router = useRouter();
  const { sessione, preferenze, imposta, account, permetti } = useStato();
  const [uso, setUso] = useState<{ piano: string; usati: number; massimo: number } | null>(null);
  const [errore, setErrore] = useState('');
  /** Null = non si riesce a leggere: meglio non mostrare un interruttore che mente. */
  const [permessi, setPermessi] = useState<string[] | null>(null);
  useEffect(() => { leggiPermessi().then(setPermessi).catch(() => {}); }, []);
  /** L'interruttore si sposta subito; se il server non conferma torna dov'era, e si dice. */
  const cambia = async (p: Permesso, si: boolean) => {
    const metti = (v: boolean) => setPermessi((x) => x && (v ? [...x.filter((y) => y !== p), p] : x.filter((y) => y !== p)));
    setErrore(''); metti(si);
    try { await permetti(si ? [p] : [], si ? [] : [p]); } catch { metti(!si); setErrore(si ? 'Permesso non salvato. Riprova.' : 'Permesso NON tolto: vale ancora. Riprova.'); }
  };
  const [parlando, setParlando] = useState(false);
  const [collaudoAperto, setCollaudoAperto] = useState(false);
  const [conferma, setConferma] = useState(false);
  const [attesa, setAttesa] = useState<'elimina' | 'collaudo' | null>(null);
  const [esiti, setEsiti] = useState<Esito[] | null>(null);

  useEffect(() => {
    (async () => {
      const db = supabase(identita());
      const oggi = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());
      const [p, u] = await Promise.all([
        db.from('profili').select('piano,piani(secondi_giorno)').single(),
        db.from('uso_giornaliero').select('secondi').eq('giorno', oggi).maybeSingle(),
      ]);
      if (!p.data) throw new Error();
      const piano = p.data as unknown as { piano: string; piani: { secondi_giorno: number } };
      setUso({ piano: piano.piano, usati: u.data?.secondi ?? 0, massimo: piano.piani.secondi_giorno });
    })().catch(() => setErrore('Non riesco a leggere l’uso di oggi.'));
  }, []);

  // Solo stato: nessuna domanda ai modelli finché non si preme "Prova tutte le AI".
  const proprietario = account?.proprietario;
  useEffect(() => {
    if (proprietario) chiama('diagnosi', { method: 'GET' }).then((r) => r.json()).then((d) => setEsiti(d.modelli)).catch(() => {});
  }, [proprietario]);

  useEffect(() => zitto, []);
  const provaVoce = async () => {
    if (parlando) { zitto(); return; }
    setParlando(true);
    try { sblocca(); await parla('Ciao, sono Gian AI. Questa è la voce con cui ti rispondo.', Boolean(account?.vocePersonale && preferenze.vocePersonale)); }
    catch { setErrore('La voce non è disponibile su questo dispositivo.'); }
    setParlando(false);
  };

  /** Accanto al tasto: in cima alla pagina, dal telefono, non si vedrebbe. */
  const [notaElimina, setNotaElimina] = useState('');
  const fermata = useRef<AbortController | null>(null), inVolo = useRef(false), chi = sessione?.user.id;
  // Uscire dalla pagina o cambiare account ferma tutto: il giro dopo eliminerebbe l'account di chi è entrato nel frattempo.
  // Aprendo un'altra pagina questa resta viva sotto: conta quando smette di essere in primo piano, non quando sparisce.
  useFocusEffect(useCallback(() => { void chi; return () => fermata.current?.abort(); }, [chi]));
  const elimina = async () => {
    if (!chi) return;
    const mia = fermata.current = new AbortController();
    setAttesa('elimina'); setErrore(''); setNotaElimina('');
    try {
      const esito = await eliminaFinche(async (fermata) => { try { await chiama('account', { method: 'DELETE', solo: { utente: chi, fermata, partita: () => { inVolo.current = true; } } }); } finally { inVolo.current = false; } }, mia.signal, setNotaElimina);
      if (esito === 'eliminato') {
        // Se intanto è entrato un altro account, le sue cose su questo dispositivo non si toccano.
        if ((await supabase().auth.getSession()).data.session?.user.id === chi) { svuotaImmagini(); svuotaMappe(); await supabase().auth.signOut({ scope: 'local' }); }
        return;
      }
      setNotaElimina(fermatoTesto(Boolean(proprietario))); setConferma(false);
    }
    catch (e) { setNotaElimina(e instanceof Error ? e.message : 'Eliminazione non riuscita.'); }
    setAttesa(null);
  };
  const lasciaStare = () => {
    if (attesa !== 'elimina') { setConferma(false); setNotaElimina(''); return; }
    fermata.current?.abort(); if (inVolo.current) setNotaElimina(IN_VOLO);
  };
  const collauda = async () => {
    setAttesa('collaudo'); setErrore('');
    try {
      for (const { id } of (esiti ?? []).filter((e) => e.attivo)) {
        const nuovo: Esito = await (await chiama('diagnosi', { body: JSON.stringify({ modello: id }) })).json();
        setEsiti((prima) => prima?.map((e) => (e.id === id ? nuovo : e)) ?? null);
      }
    }
    catch (e) { setErrore(e instanceof Error ? e.message : 'Collaudo non riuscito.'); }
    setAttesa(null);
  };

  return (
    <Pagina titolo="Impostazioni" indietro="/chat">
      {errore ? <Avviso>{errore}</Avviso> : null}
      <Sezione titolo="Voce">
        <Riga testo="Conversazione a voce" onPress={() => router.push('/voce')} />
        <Riga testo={parlando ? 'Ferma' : 'Ascolta una prova'} onPress={provaVoce} />
        {account?.vocePersonale ? (
          <Interruttore titolo="Rispondi con la mia voce" nota="A computer di casa spento uso quella del dispositivo."
            valore={preferenze.vocePersonale} onChange={(v) => imposta({ vocePersonale: v })} />
        ) : null}
      </Sezione>
      <Sezione titolo="Memoria">
        <Interruttore titolo="Usa la memoria" nota="Chi risponde riceve i ricordi utili."
          valore={preferenze.memoria} onChange={(v) => imposta({ memoria: v })} />
        <Riga testo="Apri la memoria" onPress={() => router.push('/memoria')} />
      </Sezione>
      <Sezione titolo="Permessi">
        <Testo tipo="nota">Puoi togliere un permesso anche durante una risposta. Dopo la conferma, il nuovo limite vale per i prossimi invii alle AI e ai motori di ricerca. Un invio già autorizzato può completarsi.</Testo>
        {permessi === null ? <Testo tipo="nota">Non riesco a leggere i permessi. Ricarica la pagina.</Testo>
          : PERMESSI_VISTI.filter(([id]) => id !== 'gemini' || account?.proprietario).map(([id, titolo, nota]) => (
            <Interruttore key={id} titolo={titolo} nota={nota} valore={permessi.includes(id)} onChange={(v) => { void cambia(id, v); }} />
          ))}
      </Sezione>
      <Sezione titolo="Browser"><Riga testo="Compilare i siti" onPress={() => router.push('/browser')} /></Sezione>
      {account?.proprietario && sessione && Platform.OS === 'web' ? <AiLocale key={sessione.user.id} utente={sessione.user.id} interruttore={Interruttore} /> : null}
      {account?.proprietario ? <Sezione titolo="Altri programmi"><Chiavi interruttore={Interruttore} /></Sezione> : null}
      {account?.proprietario ? <Sezione titolo="Amici"><Amici /></Sezione> : null}
      {proprietario ? <Sezione titolo="Capacità dei fornitori"><UsoOggi /></Sezione> : null}
      <Sezione titolo="Uso di oggi">
        {uso ? (
          <>
            <Testo>{durata(uso.usati)} su {durata(uso.massimo)} · piano {NOMI[uso.piano]}</Testo>
            <View role="progressbar" aria-label="Uso di oggi" aria-valuenow={Math.round((uso.usati / uso.massimo) * 100)} style={{ height: 6, borderRadius: 3, backgroundColor: colori.bordo }}>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: colori.fucsia, width: `${Math.min(100, (uso.usati / uso.massimo) * 100)}%` }} />
            </View>
          </>
        ) : null}
        <Riga testo="Vedi i piani" onPress={() => router.push('/abbonamenti')} />
      </Sezione>
      {account?.proprietario ? (
        <Sezione titolo="Collaudo delle AI">
          {collaudoAperto ? null : <Riga testo="Mostra le AI" nota={esiti ? `${esiti.filter((x) => x.attivo).length} attive` : undefined} onPress={() => setCollaudoAperto(true)} />}
          <Riga testo="Abilità dalle altre app" onPress={() => router.push('/abilita')} />
          <Riga testo="Classifica per argomento" onPress={() => router.push('/classifica')} />
          {collaudoAperto && esiti?.map((e) => (
            <View key={e.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ flexShrink: 1 }}><Testo>{e.etichetta}</Testo><Testo tipo="nota">{e.fornitore}</Testo></View>
              <Testo style={{ color: e.esito === 'funziona' ? colori.azzurro : colori.tenue, flexShrink: 1, textAlign: 'right' }}>{e.esito}{e.ms ? ` in ${(e.ms / 1000).toFixed(1)} s` : ''}</Testo>
            </View>
          ))}
          {collaudoAperto ? <><Testo tipo="nota">La prova usa una richiesta gratuita per ciascuna.</Testo><Bottone testo="Prova tutte le AI" variante="linea" onPress={collauda} attesa={attesa === 'collaudo'} /></> : null}
        </Sezione>
      ) : null}
      <Sezione titolo="Account">
        <Testo tipo="nota">{sessione?.user.email}</Testo>
        <Riga testo="Cambia password" onPress={() => router.push('/password')} />
        <Riga testo="Come usiamo i tuoi dati" onPress={() => router.push('/dati')} />
        <Riga testo="Esci" onPress={() => supabase().auth.signOut({ scope: 'local' })} />
        {conferma ? (
          <>
            <Testo>Account, chat, memoria e contatori verranno cancellati per sempre.</Testo>
            {notaElimina ? <Testo role="status" style={attesa === 'elimina' ? undefined : { color: colori.errore }}>{notaElimina}</Testo> : null}
            <Bottone testo="Elimina definitivamente" variante="pericolo" onPress={elimina} attesa={attesa === 'elimina'} />
            <Bottone testo="Annulla" variante="testo" onPress={lasciaStare} />
          </>
        ) : <>{notaElimina ? <Testo role="status">{notaElimina}</Testo> : null}<Riga testo="Elimina account" tinta={colori.errore} onPress={() => { setNotaElimina(''); setConferma(true); }} /></>}
      </Sezione>
    </Pagina>
  );
}
