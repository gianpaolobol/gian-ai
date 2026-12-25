import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { chiama } from '@/lib/api';
import { emailValida } from '@/lib/accesso';
import { colori } from '@/lib/tema';
import { Avviso, Bottone, Campo, Testo } from './Base';

const indirizzoApp = () => (Platform.OS === 'web' ? window.location.origin : (process.env.EXPO_PUBLIC_API_URL ?? ''));

/** Solo per il proprietario: chi può registrarsi. L'app non manda email, il messaggio lo invia lui. */
export function Amici() {
  const [inviti, setInviti] = useState<string[] | null>(null);
  const [email, setEmail] = useState('');
  const [attesa, setAttesa] = useState(false);
  const [errore, setErrore] = useState('');
  const [esito, setEsito] = useState('');
  const [daTogliere, setDaTogliere] = useState('');
  const chiedi = async (method: string, indirizzo?: string) => {
    setAttesa(true); setErrore(''); setEsito('');
    try {
      const r = await (await chiama('inviti', { method, ...(indirizzo ? { body: JSON.stringify({ email: indirizzo }) } : {}) })).json();
      setInviti(r.inviti); setDaTogliere('');
      if (method === 'POST') { setEmail(''); setEsito(`${indirizzo} può registrarsi. Ora mandagli l’invito.`); }
    } catch (e) { setErrore(e instanceof Error ? e.message : 'Non riuscito. Riprova.'); }
    setAttesa(false);
  };
  useEffect(() => { chiedi('GET'); }, []);
  const copia = async () => {
    const ok = await Clipboard.setStringAsync(`Ti ho invitato a provare Gian AI, la mia app di intelligenza artificiale. Apri ${indirizzoApp()}, tocca Registrati e usa questo stesso indirizzo email.`).catch(() => false);
    if (ok) setEsito('Messaggio copiato: incollalo dove vuoi.'); else setErrore('Copia non riuscita.');
  };
  const aggiungi = () => emailValida(email) && !attesa && chiedi('POST', email.trim().toLowerCase());
  return (
    <View style={{ gap: 14 }}>
      <Testo tipo="nota">Può registrarsi solo chi aggiungi qui. Ognuno vede soltanto le proprie chat. La capacità gratuita è in comune: 100 richieste al giorno restano sempre riservate a te.</Testo>
      <Campo etichetta="Email dell’amico" value={email} onChangeText={setEmail} inputMode="email" autoCapitalize="none" autoCorrect={false} autoComplete="off" onSubmitEditing={aggiungi} />
      <Bottone testo="Aggiungi" variante="linea" onPress={aggiungi} disabilitato={!emailValida(email)} attesa={attesa && Boolean(email)} />
      {errore ? <Avviso>{errore}</Avviso> : null}
      {esito ? <Testo role="status" style={{ color: colori.azzurro }}>{esito}</Testo> : null}
      {inviti?.map((e) => (
        <View key={e} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Testo style={{ flex: 1 }} numberOfLines={1}>{e}</Testo>
            <Bottone testo={daTogliere === e ? 'Annulla' : 'Togli'} variante="testo" onPress={() => setDaTogliere(daTogliere === e ? '' : e)} />
          </View>
          {daTogliere === e ? <><Testo tipo="nota">Non potrà più usare le AI. Il suo account e le sue chat restano finché non li elimina lui.</Testo><Bottone testo={`Togli ${e}`} variante="pericolo" onPress={() => chiedi('DELETE', e)} attesa={attesa} /></> : null}
        </View>
      ))}
      {inviti?.length ? <Bottone testo="Copia il messaggio di invito" variante="linea" onPress={copia} /> : null}
    </View>
  );
}
