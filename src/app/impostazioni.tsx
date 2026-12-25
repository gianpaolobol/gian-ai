import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import { Amici } from '@/components/Amici';
import { Avviso, Bottone, Testo } from '@/components/Base';
import { Pagina, Sezione } from '@/components/Pagina';
import { chiama } from '@/lib/api';
import { parla, sblocca, zitto } from '@/lib/audio';
import { useStato } from '@/lib/stato';
import { supabase } from '@/lib/supabase';
import { colori } from '@/lib/tema';

const NOMI: Record<string, string> = { free: 'Free', pro: 'Pro', plus: 'Plus' };
type Esito = { id: string; etichetta: string; fornitore: string; attivo: boolean; esito: string; ms?: number };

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
  const { sessione, preferenze, imposta, account } = useStato();
  const [uso, setUso] = useState<{ piano: string; usati: number; massimo: number } | null>(null);
  const [errore, setErrore] = useState('');
  const [parlando, setParlando] = useState(false);
  const [conferma, setConferma] = useState(false);
  const [attesa, setAttesa] = useState<'elimina' | 'collaudo' | null>(null);
  const [esiti, setEsiti] = useState<Esito[] | null>(null);

  useEffect(() => {
    (async () => {
      const db = supabase();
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

  const elimina = async () => {
    setAttesa('elimina'); setErrore('');
    try { await chiama('account', { method: 'DELETE' }); await supabase().auth.signOut({ scope: 'local' }); }
    catch (e) { setErrore(e instanceof Error ? e.message : 'Eliminazione non riuscita.'); setAttesa(null); }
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
      <Sezione titolo="Uso di oggi">
        {uso ? (
          <>
            <Testo>{durata(uso.usati)} su {durata(uso.massimo)} · piano {NOMI[uso.piano]}</Testo>
            <View role="progressbar" aria-label="Uso di oggi" aria-valuenow={Math.round((uso.usati / uso.massimo) * 100)} style={{ height: 6, borderRadius: 3, backgroundColor: colori.bordo }}>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: colori.fucsia, width: `${Math.min(100, (uso.usati / uso.massimo) * 100)}%` }} />
            </View>
          </>
        ) : null}
        <Bottone testo="Vedi i piani" variante="linea" onPress={() => router.push('/abbonamenti')} />
      </Sezione>
      <Sezione titolo="Privacy">
        {account?.proprietario ? (
          <Interruttore titolo="Usa anche Gemini" nota="Con la quota gratuita Google può usare i messaggi per migliorare i suoi modelli."
            valore={preferenze.consensoDati} onChange={(v) => imposta({ consensoDati: v })} />
        ) : null}
        <Testo tipo="nota">Le domande scritte vanno a Groq o a OpenRouter, con la richiesta di non usarle per addestrare.</Testo>
        <Testo tipo="nota">Le domande a voce vengono inviate a Groq per la trascrizione. Gian AI non conserva la registrazione.</Testo>
        <Bottone testo="Come usiamo i tuoi dati" variante="testo" onPress={() => router.push('/dati')} />
      </Sezione>
      <Sezione titolo="Memoria">
        <Interruttore titolo="Usa la memoria" nota="Ogni AI che risponde riceve i ricordi utili. Con dei ricordi salvati Gemini non risponde, perché potrebbe usarli per addestrarsi."
          valore={preferenze.memoria} onChange={(v) => imposta({ memoria: v })} />
        <Bottone testo="Apri la memoria" variante="linea" onPress={() => router.push('/memoria')} />
      </Sezione>
      <Sezione titolo="Voce">
        {account?.vocePersonale ? (
          <Interruttore titolo="Rispondi con la mia voce" nota="Quando il computer di casa è spento, uso quella del dispositivo."
            valore={preferenze.vocePersonale} onChange={(v) => imposta({ vocePersonale: v })} />
        ) : <Testo tipo="nota">Le risposte sono lette dalla voce italiana del tuo dispositivo.</Testo>}
        <Bottone testo={parlando ? 'Ferma' : 'Ascolta una prova'} variante="linea" onPress={provaVoce} />
      </Sezione>
      {account?.proprietario ? (
        <Sezione titolo="Collaudo delle AI">
          <Testo tipo="nota">Fa una domanda vera a ogni modello attivo. Usa una richiesta gratuita per ciascuno.</Testo>
          {esiti?.map((e) => (
            <View key={e.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ flexShrink: 1 }}><Testo>{e.etichetta}</Testo><Testo tipo="nota">{e.fornitore}</Testo></View>
              <Testo style={{ color: e.esito === 'funziona' ? colori.azzurro : colori.tenue, flexShrink: 1, textAlign: 'right' }}>{e.esito}{e.ms ? ` in ${(e.ms / 1000).toFixed(1)} s` : ''}</Testo>
            </View>
          ))}
          <Bottone testo="Prova tutte le AI" variante="linea" onPress={collauda} attesa={attesa === 'collaudo'} />
        </Sezione>
      ) : null}
      {account?.proprietario ? <Sezione titolo="Amici"><Amici /></Sezione> : null}
      <Sezione titolo="Account">
        <Testo>{sessione?.user.email}</Testo>
        <Bottone testo="Cambia password" variante="linea" onPress={() => router.push('/password')} />
        <Bottone testo="Esci" variante="linea" onPress={() => supabase().auth.signOut({ scope: 'local' })} />
        {conferma ? (
          <>
            <Testo>Account, chat, memoria e contatori verranno cancellati per sempre.</Testo>
            <Bottone testo="Elimina definitivamente" variante="pericolo" onPress={elimina} attesa={attesa === 'elimina'} />
            <Bottone testo="Annulla" variante="testo" onPress={() => setConferma(false)} />
          </>
        ) : <Bottone testo="Elimina account" variante="testo" onPress={() => setConferma(true)} />}
      </Sezione>
    </Pagina>
  );
}
