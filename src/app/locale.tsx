import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Avviso, Bottone, Campo, Testo } from '@/components/Base';
import { Markdown } from '@/components/Markdown';
import { Pagina, Sezione } from '@/components/Pagina';
import { delicata, leggiScelta, rispondiLocale, type Turno } from '@/lib/locale';
import { elencaRicordi } from '@/lib/ricordi';
import { useStato } from '@/lib/stato';

/** Nella prova del 27/12/2026 su funghi e leggi ha dato risposte sbagliate e sicure di sé: qui non risponde. */
const DELICATO = 'Su salute, leggi e natura qui non rispondo: nella prova questa AI ha sbagliato in modo pericoloso e non può controllare le fonti. Chiedilo nella chat normale: lì la domanda esce da questo computer.';

/** Chat con l'AI del computer. Niente cronologia: chiudendo la pagina sparisce tutto. */
export default function ChatLocale() {
  const router = useRouter(), { account, preferenze } = useStato();
  const [turni, setTurni] = useState<(Turno & { da?: string; fuori?: boolean })[]>([]), [bozza, setBozza] = useState(''), [attesa, setAttesa] = useState(false), [errore, setErrore] = useState('');
  const fermo = useRef<AbortController | null>(null), scelta = leggiScelta();
  useEffect(() => () => fermo.current?.abort(), []);

  const invia = async () => {
    const testo = bozza.trim(); if (!testo || attesa) return;
    const prima = turni, tutti = [...turni, { ruolo: 'user' as const, testo }];
    setErrore(''); setBozza('');
    if (delicata(tutti.filter((t) => t.ruolo === 'user').map((t) => t.testo))) { setTurni([...prima, { ruolo: 'user', testo, fuori: true }, { ruolo: 'assistant', testo: DELICATO, da: 'Gian AI', fuori: true }]); return; }
    setTurni(tutti); setAttesa(true);
    const c = new AbortController(); fermo.current = c;
    try {
      const ricordi = preferenze.memoria ? await elencaRicordi().catch(() => []) : [];
      const r = await rispondiLocale(tutti.filter((t) => !t.fuori), ricordi, leggiScelta().chiave, c.signal);
      if (!c.signal.aborted) setTurni([...tutti, { ruolo: 'assistant', testo: r.testo, da: r.modello }]);
    } catch (e) { setTurni(prima); setBozza(testo); if (!c.signal.aborted) setErrore(e instanceof Error ? e.message : 'Riprova.'); }
    if (fermo.current === c) { fermo.current = null; setAttesa(false); }
  };

  if (Platform.OS !== 'web' || !account?.proprietario || !scelta.accesa) return (
    <Pagina titolo="AI di questo computer" indietro="/impostazioni"><Testo>È spenta. La accende il proprietario in Impostazioni, sul computer dove è installata.</Testo></Pagina>
  );
  return (
    <Pagina titolo="AI di questo computer" indietro="/chat">
      <Testo tipo="nota">Domande e risposte restano su questo computer e non si salvano: chiudendo la pagina spariscono. Non cerca sul web e può sbagliare.</Testo>
      {turni.map((t, i) => t.ruolo === 'user' ? <Sezione key={i} titolo="Tu"><Testo selectable>{t.testo}</Testo></Sezione> : <View key={i} style={{ gap: 8 }}><Markdown testo={t.testo} /><Testo tipo="nota">{t.da}</Testo></View>)}
      {attesa ? <Testo tipo="nota" role="status">Sto pensando su questo computer…</Testo> : null}
      {errore ? <Avviso>{errore}</Avviso> : null}
      <Campo etichetta="Messaggio privato" value={bozza} onChangeText={setBozza} multiline maxLength={12_000} style={{ minHeight: 96, paddingVertical: 14 }} />
      {attesa ? <Bottone testo="Ferma" variante="linea" onPress={() => fermo.current?.abort()} /> : <Bottone testo="Chiedi" disabilitato={!bozza.trim()} onPress={invia} />}
      {turni.length && !attesa ? <Bottone testo="Cancella tutto" variante="testo" onPress={() => { setTurni([]); setErrore(''); }} /> : null}
      <Bottone testo="Vai alla chat normale" variante="testo" onPress={() => router.push('/chat')} />
    </Pagina>
  );
}
