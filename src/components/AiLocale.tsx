import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Avviso, Bottone, Campo, Testo } from './Base';
import { Riga, Sezione } from './Pagina';
import { dimenticaLocale, leggiScelta, modelloLocale, salvaScelta } from '@/lib/locale';

/** Solo per il proprietario e solo sul sito: accende l'AI installata su questo computer. */
export function AiLocale({ interruttore }: { interruttore: (p: { titolo: string; nota: string; valore: boolean; onChange: (v: boolean) => void }) => ReactNode }) {
  const router = useRouter();
  const [scelta, setScelta] = useState(leggiScelta), [chiave, setChiave] = useState(''), [detto, setDetto] = useState(''), [errore, setErrore] = useState(''), [attesa, setAttesa] = useState(false);
  const metti = (s: typeof scelta) => { setDetto(''); setErrore(''); if (s.accesa || s.chiave) { if (!salvaScelta(s)) { setErrore('Questo browser non salva la scelta.'); return false; } } else dimenticaLocale(); setScelta(s); return true; };
  const prova = async () => {
    setAttesa(true); setDetto(''); setErrore('');
    try { setDetto(`Risponde: ${(await modelloLocale(scelta.chiave)).nome}`); } catch (e) { setErrore(e instanceof Error ? e.message : 'Riprova.'); }
    setAttesa(false);
  };
  return (
    <Sezione titolo="AI di questo computer">
      {interruttore({ titolo: 'Usa l’AI installata qui', nota: 'Serve Strata aperta con un modello caricato. Vale solo in questo browser.', valore: scelta.accesa, onChange: (v) => { metti({ ...scelta, accesa: v }); } })}
      {scelta.accesa ? <>
        <Campo etichetta={scelta.chiave ? 'Chiave di Strata (già salvata: scrivi per cambiarla)' : 'Chiave di Strata'} value={chiave} onChangeText={setChiave} secureTextEntry autoCapitalize="none" autoComplete="off" />
        <Testo tipo="nota">Resta in questo browser e va solo a Strata. Si cancella quando esci dall’account.</Testo>
        {chiave.trim() ? <Bottone testo="Salva la chiave" variante="linea" onPress={() => { if (metti({ ...scelta, chiave: chiave.trim() })) { setChiave(''); setDetto('Chiave salvata.'); } }} /> : null}
        <Bottone testo="Prova il collegamento" variante="linea" attesa={attesa} onPress={prova} />
        {attesa ? <Testo tipo="nota" role="status">Se Chrome chiede di accedere alla rete locale, premi Consenti.</Testo> : null}
        {detto ? <Avviso tono="info">{detto}</Avviso> : null}
        <Riga testo="Apri la chat privata" onPress={() => router.push('/locale')} />
      </> : null}
      {errore ? <Avviso>{errore}</Avviso> : null}
    </Sezione>
  );
}
