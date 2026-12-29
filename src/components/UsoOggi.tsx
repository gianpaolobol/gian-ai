import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { chiama } from '@/lib/api';
import { colori } from '@/lib/tema';
import type { Uso } from '@/server/uso';
import { Avviso, Bottone, Testo } from './Base';

const NOMI = { ricerche: 'Ricerche sul web', voce: 'Trascrizioni della voce', immagini: 'Immagini' } as const;

/** Per il proprietario: la somma vera delle quote gratuite di oggi, letta dai contatori che decidono se una richiesta può partire. */
export function UsoOggi() {
  const [uso, setUso] = useState<Uso | null>(null), [errore, setErrore] = useState(false);
  const leggi = useCallback(() => { setErrore(false); chiama('uso', { method: 'GET' }).then((r) => r.json()).then(setUso).catch(() => setErrore(true)); }, []);
  useEffect(leggi, [leggi]);
  if (errore) return <><Avviso>Non riesco a leggere l’uso di oggi.</Avviso><Bottone testo="Riprova" variante="linea" onPress={leggi} /></>;
  if (!uso) return null;
  const { usate, totale } = uso.ai, parte = totale ? Math.min(100, (usate / totale) * 100) : 100;
  return (
    <>
      <Testo>{usate} richieste alle AI su {totale}</Testo>
      <View role="progressbar" aria-label="Richieste ai modelli" aria-valuenow={Math.round(parte)} style={{ height: 6, borderRadius: 3, backgroundColor: colori.bordo }}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colori.fucsia, width: `${parte}%` }} />
      </View>
      {(Object.keys(NOMI) as (keyof typeof NOMI)[]).filter((k) => uso[k].totale > 0).map((k) => (
        <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}><Testo tipo="nota">{NOMI[k]}</Testo><Testo tipo="nota">{uso[k].usate} su {uso[k].totale}</Testo></View>
      ))}
      <Testo tipo="nota">{`Sono i contatori condivisi dei modelli disponibili. Ogni risposta può richiedere più invii. Restano validi il piano personale e i limiti al minuto. Le ricerche personali ripartono a mezzanotte, i modelli alle ${uso.ricarica}.${uso.fermi.length ? ` In pausa lunga, senza capacità residua per il calcolo, ${uso.fermi.join(', ')}.` : ''}`}</Testo>
    </>
  );
}
