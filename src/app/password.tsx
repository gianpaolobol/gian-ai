import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Avviso, Bottone, Campo, Testo } from '@/components/Base';
import { Modulo } from '@/components/Modulo';
import { Pagina } from '@/components/Pagina';
import { PASSWORD_MIN, cambiaPassword } from '@/lib/accesso';
import { useStato } from '@/lib/stato';

export default function Password() {
  const router = useRouter();
  const { sessione, imposta } = useStato();
  const [password, setPassword] = useState('');
  const [mostra, setMostra] = useState(false);
  const [attesa, setAttesa] = useState(false);
  const [errore, setErrore] = useState('');
  const chiudi = () => { imposta({ cambiaPassword: false }); router.replace('/chat'); };
  const salva = async () => {
    if (attesa || password.length < PASSWORD_MIN) return;
    setAttesa(true); setErrore('');
    try { await cambiaPassword(password); chiudi(); }
    catch (e) { setErrore(e instanceof Error ? e.message : 'Password non salvata. Riprova.'); }
    setAttesa(false);
  };
  return (
    <Pagina titolo="La tua password" indietro="/chat">
      <Testo tipo="nota">Ti servirà solo su un dispositivo nuovo o dopo essere uscito. Salvala nel telefono quando te lo propone.</Testo>
      <Modulo>
        <Campo etichetta="Email" value={sessione?.user.email ?? ''} readOnly autoComplete="username" />
        <Campo etichetta={`Nuova password (almeno ${PASSWORD_MIN} caratteri)`} value={password} onChangeText={setPassword} secureTextEntry={!mostra} autoCapitalize="none" autoCorrect={false}
          autoComplete="new-password" textContentType="newPassword" maxLength={72} onSubmitEditing={salva} />
        <Bottone testo={mostra ? 'Nascondi password' : 'Mostra password'} variante="testo" onPress={() => setMostra(!mostra)} />
        {errore ? <Avviso>{errore}</Avviso> : null}
        <Bottone testo="Salva la password" onPress={salva} attesa={attesa} disabilitato={password.length < PASSWORD_MIN} />
      </Modulo>
      <Bottone testo="Più tardi" variante="testo" onPress={chiudi} />
    </Pagina>
  );
}
