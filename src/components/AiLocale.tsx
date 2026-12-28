import { useRouter } from 'expo-router';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Avviso, Bottone, Campo, Testo } from './Base';
import { Riga, Sezione } from './Pagina';
import { accendiRicordi, ascoltaLocale, chiudiLocale, collega, spegniRicordi, vistaLocale } from '@/lib/locale';
import { elencaRicordi } from '@/lib/ricordi';

/** Solo per il proprietario e solo sul sito: collega l'AI installata su questo computer. La chiave vive finché questa scheda resta aperta. */
export function AiLocale({ utente, interruttore }: { utente: string; interruttore: (p: { titolo: string; nota: string; valore: boolean; onChange: (v: boolean) => void }) => ReactNode }) {
  const router = useRouter(), vista = useSyncExternalStore(ascoltaLocale, vistaLocale, () => null), legata = vista?.utente === utente ? vista : null;
  const [chiave, setChiave] = useState(''), [errore, setErrore] = useState(''), [attesa, setAttesa] = useState(false);
  const fai = async (f: () => Promise<void> | void) => { setAttesa(true); setErrore(''); try { await f(); } catch (e) { setErrore(e instanceof Error ? e.message : 'Riprova.'); } setAttesa(false); };
  return (
    <Sezione titolo="AI di questo computer">
      {legata ? <>
        <Testo role="status">Collegata: {legata.nome}</Testo>
        {interruttore({ titolo: 'Fai leggere i miei ricordi', nota: 'Si leggono dal tuo archivio online e vanno solo a Strata. La domanda non va online.', valore: legata.ricordi, onChange: (v) => { fai(() => (v ? accendiRicordi(utente, elencaRicordi) : spegniRicordi(utente))); } })}
        <Riga testo="Apri la chat privata" onPress={() => router.push('/locale')} />
        <Bottone testo="Scollega" variante="linea" onPress={() => { setErrore(''); chiudiLocale(); }} />
      </> : <>
        <Testo tipo="nota">Serve Strata aperta con Qwen4 caricato e una chiave creata nella sua pagina Serving. La chiave non si salva: va inserita di nuovo se ricarichi, esci o non la usi per mezz’ora.</Testo>
        <Campo etichetta="Chiave di Strata" value={chiave} onChangeText={setChiave} secureTextEntry autoCapitalize="none" autoComplete="off" />
        <Bottone testo="Collega" variante="linea" attesa={attesa} disabilitato={!chiave.trim()} onPress={() => { const k = chiave; setChiave(''); fai(() => collega(utente, k)); }} />
        {attesa ? <Testo tipo="nota" role="status">Se Chrome chiede di accedere alla rete locale, premi Consenti.</Testo> : null}
      </>}
      {errore ? <Avviso>{errore}</Avviso> : null}
    </Sezione>
  );
}
