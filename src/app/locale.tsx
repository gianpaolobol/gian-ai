import { Compiti } from '@/components/Compiti';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Platform, View } from 'react-native';
import { Avviso, Bottone, Campo, Testo } from '@/components/Base';
import { Markdown } from '@/components/Markdown';
import { Pagina, Sezione } from '@/components/Pagina';
import { ascoltaLocale, esamina, rispondiLocale, vistaLocale, type Esito, type Turno } from '@/lib/locale';
import { useStato } from '@/lib/stato';

/** Nella prova del 27/12/2026 su funghi e leggi ha dato risposte sbagliate e sicure di sé: qui non risponde. */
const NO: Record<Exclude<Esito, 'va'>, string> = {
  delicata: 'Su salute, leggi e natura qui non rispondo: nella prova questa AI ha sbagliato in modo pericoloso e non può controllare le fonti. Chiedilo nella chat normale: lì la domanda esce da questo computer.',
  incerta: 'Non capisco con sicurezza di che cosa si parla, e nel dubbio questa AI non risponde. Prova a dirlo con più parole, oppure chiedilo nella chat normale: lì la domanda esce da questo computer.',
  pericolo: 'Mi dispiace che tu stia così male. Questa AI non è adatta ad aiutarti, ma non restare solo: chiama adesso una persona di cui ti fidi. Se sei in pericolo chiama il 112, risponde a ogni ora.',
};

/** Chat con l'AI del computer. Niente cronologia: chiudendo la pagina o scollegando sparisce tutto. */
export default function ChatLocale() {
  const { account, sessione } = useStato(), utente = sessione?.user.id ?? '', vista = useSyncExternalStore(ascoltaLocale, vistaLocale, () => null), router = useRouter();
  if (Platform.OS !== 'web' || !account?.proprietario || !utente || vista?.utente !== utente) return (
    <Pagina titolo="AI di questo computer" indietro="/impostazioni">
      <Testo>Non è collegata. La collega il proprietario in Impostazioni, sul computer dove è installata.</Testo>
      <Bottone testo="Vai a Impostazioni" variante="linea" onPress={() => router.replace('/impostazioni')} />
    </Pagina>
  );
  // Un'altra persona non eredita nulla di ciò che era sullo schermo.
  return <Chat key={utente} utente={utente} ricordi={vista.ricordi} />;
}

function Chat({ utente, ricordi }: { utente: string; ricordi: boolean }) {
  const router = useRouter();
  const [turni, setTurni] = useState<(Turno & { da?: string; fuori?: boolean })[]>([]), [bozza, setBozza] = useState(''), [attesa, setAttesa] = useState(false), [errore, setErrore] = useState('');
  const fermo = useRef<AbortController | null>(null);
  useEffect(() => () => fermo.current?.abort(), []);
  // Un'altra pagina aperta sopra non smonta questa: ciò che era in viaggio si ferma lo stesso.
  useFocusEffect(useCallback(() => () => fermo.current?.abort(), []));

  const invia = async () => {
    const testo = bozza.trim(); if (!testo || attesa) return;
    const prima = turni, tutti = [...turni, { ruolo: 'user' as const, testo }];
    setErrore(''); setBozza('');
    const esito = esamina(tutti.filter((t) => t.ruolo === 'user').map((t) => t.testo));
    if (esito !== 'va') { setTurni([...prima, { ruolo: 'user', testo, fuori: true }, { ruolo: 'assistant', testo: NO[esito], origine: [], da: 'Gian AI', fuori: true }]); return; }
    setTurni(tutti); setAttesa(true);
    const c = new AbortController(); fermo.current = c;
    try {
      const r = await rispondiLocale(utente, tutti.filter((t) => !t.fuori), c.signal);
      if (!c.signal.aborted) setTurni([...tutti, { ruolo: 'assistant', testo: r.testo, origine: r.origine, da: r.modello }]);
    } catch (e) { setTurni(prima); setBozza(testo); if (!c.signal.aborted) setErrore(e instanceof Error ? e.message : 'Riprova.'); }
    if (fermo.current === c) { fermo.current = null; setAttesa(false); }
  };

  return (
    <Pagina titolo="AI di questo computer" indietro="/chat">
      <Testo tipo="nota">Domande e risposte vanno solo a Strata, su questo computer, e qui non si salvano. Strata può tenere un suo registro. {ricordi ? 'I ricordi sono accesi: li rileggo dal tuo archivio online a ogni domanda.' : 'I ricordi sono spenti.'} La pagina e l’accesso arrivano da internet: senza rete non funziona. Non cerca sul web e può sbagliare.</Testo>
      {turni.map((t, i) => t.ruolo === 'user' ? <Sezione key={i} titolo="Tu"><Testo selectable>{t.testo}</Testo></Sezione> : <View key={i} style={{ gap: 8 }}><Markdown testo={t.testo} /><Testo tipo="nota">{t.da}</Testo></View>)}
      {attesa ? <Testo tipo="nota" role="status">Sto pensando su questo computer…</Testo> : null}
      {errore ? <Avviso>{errore}</Avviso> : null}
      <Campo etichetta="Messaggio privato" value={bozza} onChangeText={setBozza} multiline maxLength={12_000} style={{ minHeight: 96, paddingVertical: 14 }} />
      {!attesa && bozza.trim() ? <Compiti key={bozza} bozza={bozza} /> : null}
      {attesa ? <Bottone testo="Ferma" variante="linea" onPress={() => fermo.current?.abort()} /> : <Bottone testo="Chiedi" disabilitato={!bozza.trim()} onPress={invia} />}
      {turni.length && !attesa ? <Bottone testo="Cancella tutto" variante="testo" onPress={() => { setTurni([]); setErrore(''); }} /> : null}
      <Bottone testo="Vai alla chat normale" variante="testo" onPress={() => router.push('/chat')} />
    </Pagina>
  );
}
