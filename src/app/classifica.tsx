import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Avviso, Testo } from '@/components/Base';
import { Pagina, Sezione } from '@/components/Pagina';
import { chiama } from '@/lib/api';
import { colori } from '@/lib/tema';

type Dati = { valutate: number; argomenti: { nome: string; valutate: number; ai: { nome: string; voto: number }[] }[] };

/** Riservata al proprietario: cosa ha imparato l'orchestratore. */
export default function ClassificaAI() {
  const [d, setD] = useState<Dati | null>(null);
  const [errore, setErrore] = useState('');
  useEffect(() => { chiama('classifica', { method: 'GET' }).then((r) => r.json()).then(setD).catch((e) => setErrore(e instanceof Error ? e.message : 'Classifica non disponibile.')); }, []);
  return (
    <Pagina titolo="Classifica" indietro="/impostazioni">
      {errore ? <Avviso>{errore}</Avviso> : null}
      {d ? <Testo tipo="nota">{d.valutate === 1 ? '1 giudizio raccolto' : `${d.valutate} giudizi raccolti`}. Con pochi giudizi l’ordine è provvisorio.</Testo> : null}
      {d?.argomenti.map((a) => (
        <Sezione key={a.nome} titolo={`${a.nome} · ${a.valutate}`}>
          {a.ai.map((x, i) => (
            <View key={x.nome} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <Testo style={{ flexShrink: 1, color: i ? colori.tenue : colori.testo }}>{x.nome}</Testo>
              <Testo style={{ color: i ? colori.tenue : colori.azzurro }}>{x.voto.toFixed(1).replace('.', ',')}</Testo>
            </View>
          ))}
        </Sezione>
      ))}
    </Pagina>
  );
}
