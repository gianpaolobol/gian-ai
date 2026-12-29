import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { chiama } from '@/lib/api';
import { CONFERMATA, IN_VIAGGIO, testoStato, type StatoChiave } from '@/lib/chiavi-testi';
import { colori } from '@/lib/tema';
import { Avviso, Bottone, Campo, Testo } from './Base';

type Chiave = { id: string; nome: string; coda: string; ricordi: boolean; web: boolean; oggi: number; stato?: StatoChiave };
const INDIRIZZO = () => `${Platform.OS === 'web' ? window.location.origin : (process.env.EXPO_PUBLIC_API_URL ?? '')}/api/v1`;

/** Solo per il proprietario: una chiave per ogni programma che usa Gian AI. */
export function Chiavi({ interruttore }: { interruttore: (p: { titolo: string; nota: string; valore: boolean; onChange: (v: boolean) => void }) => ReactNode }) {
  const [d, setD] = useState<{ chiavi: Chiave[]; oggi: number; massimo: number } | null>(null), [nome, setNome] = useState(''), [ricordi, setRicordi] = useState(false), [web, setWeb] = useState(false), [nata, setNata] = useState('');
  const [attesa, setAttesa] = useState(false), [errore, setErrore] = useState(''), [esito, setEsito] = useState(''), [via, setVia] = useState(''), [inViaggio, setInViaggio] = useState('');
  const fine = useRef<ReturnType<typeof setTimeout>>(undefined);
  const chiedi = async (method: string, corpo?: { id?: string; nome?: string; ricordi?: boolean; web?: boolean }) => {
    setAttesa(true); setErrore(''); setEsito(''); clearTimeout(fine.current);
    if (method === 'DELETE') setInViaggio(corpo?.id ?? '');
    try {
      const r = await (await chiama('chiavi', { method, ...(corpo ? { body: JSON.stringify(corpo) } : {}) })).json();
      setD({ chiavi: r.chiavi, oggi: r.oggi, massimo: r.massimo }); setVia('');
      if (r.chiave) { setNata(r.chiave); setNome(''); setRicordi(false); setWeb(false); } else if (method === 'DELETE') { setNata(''); if (r.stato === 'confermata') setEsito(CONFERMATA); }
      // Già ferma, ma un server può stare finendo una risposta: «annullata» si dice solo quando il database lo conferma. Se un server tace si riprova con il tasto.
      const aperta = (r.chiavi as Chiave[]).find((c) => c.stato === 'attesa'); if (aperta) fine.current = setTimeout(() => chiedi('DELETE', { id: aperta.id }), 2_000);
    } catch (e) { setErrore(e instanceof Error ? e.message : 'Non riuscito. Riprova.'); }
    setInViaggio(''); setAttesa(false);
  };
  useEffect(() => { chiedi('GET'); return () => clearTimeout(fine.current); }, []);
  const copia = async (t: string, cosa: string) => { if (await Clipboard.setStringAsync(t).catch(() => false)) { setErrore(''); setEsito(`${cosa} copiato.`); } else setErrore('Copia non riuscita.'); };
  return (
    <View style={{ gap: 14 }}>
      <Testo tipo="nota">Per usare Gian AI da un altro programma, come Strata. Chi ha la chiave può farle domande a tuo nome: non mandarla in chat o per email.{d ? ` Oggi ${d.oggi} richieste su ${d.massimo}, con tutte le chiavi: annullarne una non azzera il conto.` : ''}</Testo>
      <Testo tipo="nota">Ciò che un programma manda vale come riservato: segue i tuoi Permessi. I ricordi e il web li scegli per ogni chiave.</Testo>
      {nata ? <View style={{ gap: 10 }}>
        <Avviso tono="info">Copiala adesso: non si potrà più rivedere.</Avviso>
        <Testo selectable accessibilityLabel="Chiave nuova">{nata}</Testo>
        <Bottone testo="Copia la chiave" onPress={() => copia(nata, 'Testo della chiave')} />
        <Bottone testo="Copia l’indirizzo" variante="linea" onPress={() => copia(INDIRIZZO(), 'Indirizzo')} />
        <Bottone testo="Fatto" variante="testo" onPress={() => { setNata(''); setEsito(''); }} />
      </View> : d ? <>
        <Campo etichetta="Programma che la userà" value={nome} onChangeText={setNome} maxLength={40} autoCorrect={false} autoComplete="off" />
        {nome.trim() ? <>{interruttore({ titolo: 'Può usare i miei ricordi', nota: 'Chi ha questa chiave potrà farseli raccontare.', valore: ricordi, onChange: setRicordi })}
          {interruttore({ titolo: 'Può cercare sul web', nota: 'Solo se la domanda comincia con «Cerca sul web»: quelle parole vanno a Groq o Tavily.', valore: web, onChange: setWeb })}
          <Bottone testo="Crea la chiave" attesa={attesa} onPress={() => chiedi('POST', { nome, ricordi, web })} /></> : null}
      </> : null}
      {errore ? <Avviso>{errore}</Avviso> : null}
      {esito ? <Testo role="status" style={{ color: colori.azzurro }}>{esito}</Testo> : null}
      {d?.chiavi.map((c) => (
        <View key={c.id} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}><Testo numberOfLines={1}>{c.nome}</Testo><Testo tipo="nota">{c.stato ? testoStato(c.stato) : inViaggio === c.id ? IN_VIAGGIO : `…${c.coda} · ${c.oggi} oggi · ${c.ricordi ? 'con i ricordi' : 'senza ricordi'} · ${c.web ? 'con il web' : 'senza web'}`}</Testo></View>
            {c.stato ? <Bottone testo="Verifica" etichetta={`Verifica se ${c.nome} è annullata`} variante="testo" onPress={() => chiedi('DELETE', { id: c.id })} /> : inViaggio === c.id ? null : <Bottone testo={via === c.id ? 'No' : 'Annulla'} etichetta={via === c.id ? `Tieni ${c.nome}` : `Annulla la chiave ${c.nome}`} variante="testo" onPress={() => setVia(via === c.id ? '' : c.id)} />}
          </View>
          {via === c.id && !c.stato ? <Bottone testo={`Annulla per sempre ${c.nome}`} variante="pericolo" attesa={attesa} onPress={() => chiedi('DELETE', { id: c.id })} /> : null}
        </View>
      ))}
    </View>
  );
}
