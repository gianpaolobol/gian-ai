import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Avviso, Bottone, Testo } from '@/components/Base';
import { Pagina, Sezione } from '@/components/Pagina';
import { aggiornaAbilita, chiama, type AbilitaApp } from '@/lib/api';

/** Il server ferma un aggiornamento che toglie troppe voci: decide il proprietario. */
const FERMATA = /^(ha|scende da) \d/;
const quando = (d: string | null) => (d ? new Date(d).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'mai');

/** Riservata al proprietario: cosa arriva dalle altre app, e ciò che è stato fermato. */
export default function Abilita() {
  const [d, setD] = useState<{ collegata: boolean; spento?: boolean; abilita: AbilitaApp[] } | null>(null);
  const [errore, setErrore] = useState(''), [attesa, setAttesa] = useState('');
  const leggi = useCallback(async () => setD(await (await chiama('abilita', { method: 'GET' })).json()), []);
  const vai = useCallback(async (forza?: string) => {
    setErrore(''); setAttesa(forza ?? 'tutte');
    try { setErrore(await aggiornaAbilita(forza ?? true)); await leggi(); } catch (e) { setErrore(e instanceof Error ? e.message : 'Aggiornamento non riuscito.'); }
    setAttesa('');
  }, [leggi]);
  useEffect(() => { leggi().catch((e) => setErrore(e instanceof Error ? e.message : 'Elenco non disponibile.')); }, [leggi]);
  return (
    <Pagina titolo="Abilità" indietro="/impostazioni">
      {errore ? <Avviso>{errore}</Avviso> : null}
      {d?.spento ? <Testo tipo="nota">L’aggiornamento da GitHub è spento in questa versione: restano in uso le abilità già lette.</Testo> : null}
      {d && !d.collegata && !d.spento ? <Testo tipo="nota">Manca la chiave di lettura delle repo: GITHUB_TOKEN_ABILITA su Expo.</Testo> : null}
      {d?.collegata ? <Testo tipo="nota">Si aggiornano da sole quando cambia l’app da cui vengono.</Testo> : null}
      {d?.abilita.map((a) => (
        <Sezione key={a.id} titolo={a.nome}>
          <Testo tipo="nota">{a.attiva ? `${a.voci} voci · aggiornata ${quando(a.aggiornata)}` : 'Non ancora attiva'}</Testo>
          {a.motivo ? (
            <View style={{ gap: 12 }}>
              <Testo>{FERMATA.test(a.motivo) ? 'Aggiornamento fermato' : 'Controllo non riuscito'}: {a.motivo}.{a.attiva ? ' Uso la versione precedente.' : ''}</Testo>
              {FERMATA.test(a.motivo) ? <Bottone testo={`Applica comunque ${a.nome}`} variante="linea" onPress={() => vai(a.id)} attesa={attesa === a.id} /> : null}
            </View>
          ) : null}
        </Sezione>
      ))}
      {d?.collegata ? <Bottone testo="Controlla ora" variante="linea" onPress={() => vai()} attesa={attesa === 'tutte'} /> : null}
    </Pagina>
  );
}
