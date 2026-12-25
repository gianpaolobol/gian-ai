import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avviso, Bottone, Campo, Testo } from '@/components/Base';
import { Modulo } from '@/components/Modulo';
import { Sfera } from '@/components/Sfera';
import { PASSWORD_MIN, confermaCodice, emailValida, entra, mandaCodice, registra, rimandaCodice } from '@/lib/accesso';
import { useStato } from '@/lib/stato';
import { configurato } from '@/lib/supabase';
import { colori } from '@/lib/tema';

type Passo = 'entra' | 'registrati' | 'dimenticata' | 'codice';
const TESTI: Record<Passo, [string, string]> = {
  entra: ['Accedi a Gian AI', 'Lo fai una volta: poi questo dispositivo ti riconosce.'],
  registrati: ['Crea il tuo account', 'Gian AI è su invito: usa l’indirizzo email che ha ricevuto l’invito.'],
  dimenticata: ['Scegli una nuova password', 'Ti mandiamo un codice per confermare che sei tu. Vale anche se una password non l’hai mai avuta.'],
  codice: ['Controlla la posta', ''],
};

export default function Accesso() {
  const router = useRouter();
  const { imposta } = useStato();
  const [passo, setPasso] = useState<Passo>('entra');
  /** Da dove arriva il codice: conferma di un account nuovo o password da rifare. */
  const [nuovo, setNuovo] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mostra, setMostra] = useState(false);
  const [codice, setCodice] = useState('');
  const [attesa, setAttesa] = useState(false);
  const [errore, setErrore] = useState('');
  const [avviso, setAvviso] = useState('');
  const indirizzo = email.trim().toLowerCase();

  const vai = (p: Passo) => { setPasso(p); setErrore(''); setAvviso(''); setCodice(''); };
  const esegui = async (azione: () => Promise<void>) => {
    if (attesa) return;
    setAttesa(true); setErrore(''); setAvviso('');
    try { await azione(); } catch (e) { setErrore(e instanceof Error ? e.message : 'Non riuscito. Riprova.'); }
    setAttesa(false);
  };
  const alCodice = (registrazione: boolean) => { setNuovo(registrazione); vai('codice'); };
  const pronto = configurato && (passo === 'codice' ? codice.length >= 6 : emailValida(email) && (passo === 'dimenticata' || password.length >= (passo === 'registrati' ? PASSWORD_MIN : 1)));
  const prosegui = () => pronto && esegui(async () => {
    if (passo === 'entra') { if ((await entra(indirizzo, password)) === 'da_confermare') alCodice(true); }
    else if (passo === 'registrati') { await registra(indirizzo, password); alCodice(true); }
    else if (passo === 'dimenticata') { await mandaCodice(indirizzo); alCodice(false); }
    else {
      // Va impostato prima: appena il codice è valido questa schermata sparisce.
      if (!nuovo) imposta({ cambiaPassword: true });
      try { await confermaCodice(indirizzo, codice); } catch (e) { if (!nuovo) imposta({ cambiaPassword: false }); throw e; }
    }
  });
  const ancora = () => esegui(async () => { await (nuovo ? rimandaCodice(indirizzo) : mandaCodice(indirizzo)); setAvviso('Ti abbiamo mandato un altro codice.'); });

  const [titolo, sotto] = TESTI[passo];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colori.nero }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 24, padding: 24, width: '100%', maxWidth: 440, alignSelf: 'center' }}>
          <View style={{ alignItems: 'center' }}><Sfera dimensione={120} fase={attesa ? 'pensa' : 'riposo'} /></View>
          <View style={{ gap: 8 }}>
            <Testo tipo="titolo" role="heading" style={{ textAlign: 'center' }}>{titolo}</Testo>
            <Testo style={{ color: colori.tenue, textAlign: 'center' }}>{passo === 'codice' ? `Abbiamo scritto a ${indirizzo}. Inserisci il codice che trovi nell’email. Se non la vedi, guarda nello spam.` : sotto}</Testo>
          </View>
          <Modulo key={passo === 'codice' ? 'codice' : passo}>
            {passo === 'codice' ? (
              <Campo etichetta="Codice" value={codice} onChangeText={(t) => setCodice(t.replace(/\D/g, ''))} inputMode="numeric" autoComplete="one-time-code"
                maxLength={10} autoFocus onSubmitEditing={prosegui} style={{ fontSize: 24, letterSpacing: 6 }} />
            ) : (
              <Campo etichetta="Email" value={email} onChangeText={setEmail} inputMode="email" autoCapitalize="none" autoComplete={passo === 'dimenticata' ? 'email' : 'username'} textContentType="username" autoCorrect={false}
                placeholder="nome@esempio.it" onSubmitEditing={passo === 'dimenticata' ? prosegui : undefined} />
            )}
            {passo === 'entra' || passo === 'registrati' ? (
              <View style={{ gap: 4 }}>
                <Campo etichetta={passo === 'entra' ? 'Password' : `Password (almeno ${PASSWORD_MIN} caratteri)`} value={password} onChangeText={setPassword} secureTextEntry={!mostra} autoCapitalize="none" autoCorrect={false}
                  autoComplete={passo === 'entra' ? 'current-password' : 'new-password'} textContentType={passo === 'entra' ? 'password' : 'newPassword'} maxLength={72} onSubmitEditing={prosegui} />
                <Pressable role="button" onPress={() => setMostra(!mostra)} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}><Testo tipo="nota" style={{ color: colori.azzurro }}>{mostra ? 'Nascondi password' : 'Mostra password'}</Testo></Pressable>
              </View>
            ) : null}
            {errore ? <Avviso>{errore}</Avviso> : null}
            {avviso ? <Avviso tono="info">{avviso}</Avviso> : null}
            {!configurato ? <Avviso tono="info">L’accesso non è ancora attivo: manca il collegamento a Supabase.</Avviso> : null}
            <Bottone testo={{ entra: 'Entra', registrati: 'Crea account', dimenticata: 'Invia codice', codice: 'Conferma' }[passo]} onPress={prosegui} attesa={attesa} disabilitato={!pronto} />
          </Modulo>
          <View style={{ gap: 4 }}>
            {passo === 'entra' ? (
              <>
                <Bottone testo="Non hai un account? Registrati" variante="testo" onPress={() => vai('registrati')} />
                <Bottone testo="Password dimenticata" variante="testo" onPress={() => vai('dimenticata')} />
              </>
            ) : passo === 'codice' ? (
              <>
                <Bottone testo="Manda un altro codice" variante="testo" onPress={ancora} disabilitato={attesa} />
                <Bottone testo="Torna indietro" variante="testo" onPress={() => vai(nuovo ? 'registrati' : 'dimenticata')} />
              </>
            ) : <Bottone testo="Hai già un account? Entra" variante="testo" onPress={() => vai('entra')} />}
            {passo === 'registrati' ? <Testo tipo="nota" style={{ textAlign: 'center' }}>Creando l’account dichiari di essere maggiorenne e di aver letto come vengono usati i tuoi dati.</Testo> : null}
            <Bottone testo="Come usiamo i tuoi dati" variante="testo" onPress={() => router.push('/dati')} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
