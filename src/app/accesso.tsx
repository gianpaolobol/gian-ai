import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avviso, Bottone, Campo, Testo } from '@/components/Base';
import { Sfera } from '@/components/Sfera';
import { configurato, supabase } from '@/lib/supabase';
import { colori } from '@/lib/tema';

function spiega(e: { code?: string; status?: number }): string {
  if (e.code === 'otp_expired') return 'Codice errato o scaduto. Controllalo o chiedine uno nuovo.';
  if (e.code === 'email_address_not_authorized') return 'Questo indirizzo non può ancora ricevere il codice.';
  if (e.code === 'over_email_send_rate_limit' || e.status === 429) return 'Troppi codici richiesti. Riprova più tardi.';
  if (e.code === 'email_address_invalid' || e.code === 'validation_failed') return 'L’indirizzo email non è valido.';
  return 'Accesso non riuscito. Controlla la connessione e riprova.';
}

/** Accesso senza password: un codice via email verifica l'indirizzo e apre la sessione. */
export default function Accesso() {
  const [email, setEmail] = useState('');
  const [codice, setCodice] = useState('');
  const [inviato, setInviato] = useState(false);
  const [attesa, setAttesa] = useState(false);
  const [errore, setErrore] = useState('');

  const esegui = async (azione: () => Promise<{ error: { code?: string; status?: number } | null }>, poi?: () => void) => {
    setAttesa(true); setErrore('');
    try {
      const { error } = await azione();
      if (error) setErrore(spiega(error)); else poi?.();
    } catch { setErrore(spiega({})); }
    setAttesa(false);
  };
  const invia = () => esegui(() => supabase().auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: Platform.OS === 'web' ? window.location.origin : undefined },
  }), () => setInviato(true));
  const verifica = () => esegui(() => supabase().auth.verifyOtp({ email: email.trim(), token: codice.trim(), type: 'email' }));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colori.nero }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 24, padding: 24, width: '100%', maxWidth: 440, alignSelf: 'center' }}>
          <Sfera dimensione={84} fase={attesa ? 'pensa' : 'riposo'} />
          <View style={{ gap: 8 }}>
            <Testo tipo="titolo" role="heading">{inviato ? 'Controlla la posta' : 'Accedi a Gian AI'}</Testo>
            <Testo style={{ color: colori.tenue }}>
              {inviato ? `Abbiamo scritto a ${email.trim()}. Inserisci il codice che trovi nell’email. Se non la vedi, guarda nello spam.` : 'Ti mandiamo un codice via email: niente password da ricordare.'}
            </Testo>
          </View>
          {inviato ? (
            <Campo key="codice" etichetta="Codice" value={codice} onChangeText={(t) => setCodice(t.replace(/\D/g, ''))} inputMode="numeric" autoComplete="one-time-code"
              maxLength={10} autoFocus onSubmitEditing={verifica} style={{ fontSize: 24, letterSpacing: 6 }} />
          ) : (
            <Campo key="email" etichetta="Email" value={email} onChangeText={setEmail} inputMode="email" autoCapitalize="none" autoComplete="email" autoCorrect={false}
              placeholder="nome@esempio.it" onSubmitEditing={invia} />
          )}
          {errore ? <Avviso>{errore}</Avviso> : null}
          {!configurato ? <Avviso tono="info">L’accesso non è ancora attivo: manca il collegamento a Supabase.</Avviso> : null}
          {inviato ? (
            <View style={{ gap: 8 }}>
              <Bottone testo="Entra" onPress={verifica} attesa={attesa} disabilitato={codice.length < 6} />
              <Bottone testo="Cambia email o chiedi un altro codice" variante="testo" onPress={() => { setInviato(false); setCodice(''); setErrore(''); }} />
            </View>
          ) : (
            <Bottone testo="Invia codice" onPress={invia} attesa={attesa} disabilitato={!configurato || !/^\S+@\S+\.\S+$/.test(email.trim())} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
