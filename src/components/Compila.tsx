import { setStringAsync } from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import type { Allegato, Opera } from '@/lib/opere';
import { colori } from '@/lib/tema';
import { compilaAperta, nelPannello } from '@/lib/estensione';
import { aperture, erroreCompilazione, leggiCompilazione, leggiScheda, pacchetto } from '@/pagina/formato';
import { Avviso, Bottone, Testo } from './Base';

/** Copia e lo dice per due secondi. Se gli appunti sono bloccati resta il testo da selezionare. */
export function useCopia() {
  const [copiato, setCopiato] = useState(''), [errore, setErrore] = useState(''), t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (t.current) clearTimeout(t.current); }, []);
  const copia = async (quale: string, testo: string) => {
    setErrore('');
    try { if (!(await setStringAsync(testo))) throw new Error(); setCopiato(quale); if (t.current) clearTimeout(t.current); t.current = setTimeout(() => setCopiato(''), 2_000); }
    catch { setCopiato(''); setErrore('Copia non riuscita. Riprova, oppure tieni premuto sul testo e scegli Copia.'); }
  };
  return { copiato, errore, copia };
}

const installata = () => Platform.OS !== 'web' || (typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || Boolean((navigator as { standalone?: boolean }).standalone)));
export function Apri({ indirizzo }: { indirizzo: string }) {
  const [errore, setErrore] = useState('');
  const vai = async (u: string) => {
    setErrore('');
    try { if (Platform.OS === 'web') { if (/^https?:/.test(u)) window.open(u, '_blank', 'noopener'); else window.location.href = u; } else await Linking.openURL(u); }
    catch { setErrore('Non si è aperto. Apri tu il browser e incolla l’indirizzo.'); }
  };
  if (!indirizzo) return null;
  return (
    <>
      {errore ? <Avviso>{errore}</Avviso> : null}
      <View style={s.coppia}>{aperture(indirizzo, Platform.OS === 'web' ? navigator.userAgent : 'iPhone', installata()).map((b) => <View key={b.nome} style={{ flex: 1 }}><Bottone testo={b.nome} variante="linea" onPress={() => vai(b.indirizzo)} /></View>)}</View>
    </>
  );
}

/** Ciò che un'AI propone di scrivere in una pagina: si legge tutto prima, poi si porta nel browser. */
export function Compila({ opera: o, pagina, onChiedi }: { opera: Opera; pagina: Allegato | null; onChiedi?: (testo: string) => void }) {
  const router = useRouter(), { copiato, errore, copia } = useCopia(), [aperti, setAperti] = useState<string[]>([]), [scrive, setScrive] = useState(false), [esito, setEsito] = useState<{ fatto?: string; ferma?: string }>({});
  /** Nel pannello di Chrome il tasto scrive nella pagina: è l'approvazione dell'utente, e vale per ciò che ha appena letto qui sopra. */
  const porta = async () => { setScrive(true); setEsito({}); setEsito(await compilaAperta(pacchetto(c, scheda))); setScrive(false); };
  const c = leggiCompilazione(o.corpo), scheda = pagina?.scheda ?? '', letta = scheda ? leggiScheda(scheda) : null, indirizzo = letta?.indirizzo || c.indirizzo;
  const guasto = o.incompleta ? 'La proposta è arrivata tagliata.' : erroreCompilazione(o.corpo, scheda) ? 'La proposta non corrisponde alla pagina.' : '';
  if (guasto) return <><Avviso>{guasto}</Avviso>{onChiedi ? <Bottone testo="Falla correggere" variante="linea" onPress={() => onChiedi(`La compilazione «${o.titolo}» non va bene: ${o.incompleta ? 'è arrivata tagliata' : erroreCompilazione(o.corpo, scheda)}. Correggila.`)} /> : null}</>;
  return (
    <>
      {indirizzo ? <Testo tipo="nota" selectable numberOfLines={2}>{indirizzo}</Testo> : null}
      {c.campi.map((x) => {
        const lungo = x.valore.length > 280 && !aperti.includes(x.etichetta);
        return (
          <View key={x.etichetta} style={s.campo}>
            <Testo tipo="nota">{x.etichetta}</Testo>
            <Testo selectable>{lungo ? `${x.valore.slice(0, 280)}…` : x.valore || '(vuoto)'}</Testo>
            <View style={s.riga}>
              <Bottone testo={copiato === x.etichetta ? 'Copiato' : 'Copia'} etichetta={copiato === x.etichetta ? `Copiato ${x.etichetta}` : `Copia ${x.etichetta}`} variante="testo" onPress={() => copia(x.etichetta, x.valore)} />
              {lungo ? <Bottone testo="Mostra tutto" etichetta={`Mostra tutto ${x.etichetta}`} variante="testo" onPress={() => setAperti([...aperti, x.etichetta])} /> : null}
            </View>
          </View>
        );
      })}
      {errore ? <Avviso>{errore}</Avviso> : null}
      {esito.ferma ? <Avviso>{esito.ferma}</Avviso> : null}
      {esito.fatto ? <Testo role="status" style={{ color: colori.azzurro }}>{esito.fatto}</Testo> : null}
      {c.campi.length && nelPannello ? <Bottone testo="Compila la pagina" attesa={scrive} onPress={porta} /> : null}
      {c.campi.length && !nelPannello ? <Bottone testo={copiato === '*' ? 'Copiato: ora tocca il segnalibro' : 'Copia per compilare'} onPress={() => copia('*', pacchetto(c, scheda))} /> : null}
      {nelPannello && letta ? null : <Apri indirizzo={indirizzo} />}
      {c.passi.length ? <View style={{ gap: 6 }}>{c.passi.map((x, i) => <Testo key={i} tipo="nota">{`${i + 1}. ${x}`}</Testo>)}</View> : null}
      {c.campi.length && !nelPannello ? <><Testo tipo="nota">Nella pagina tocca il segnalibro Gian AI, poi «Incolla e compila». Controlla e salva tu.</Testo><Bottone testo="Come si mette il segnalibro" variante="testo" onPress={() => router.push('/browser')} /></> : null}
    </>
  );
}

/** La pagina letta, com'era quando è stata copiata. */
export function PaginaLetta({ allegato: a }: { allegato: Allegato }) {
  const p = leggiScheda(a.scheda);
  return <View style={{ gap: 10 }}>{p.indirizzo ? <Testo tipo="nota" selectable>{p.indirizzo}</Testo> : null}{p.campi.length ? p.campi.map((c) => <Testo key={c.etichetta} tipo="nota">{`${c.etichetta}: ${c.ora || '(vuoto)'}`}</Testo>) : <Testo tipo="nota">Nessun campo da compilare.</Testo>}<Apri indirizzo={p.indirizzo} /></View>;
}

const s = StyleSheet.create({
  campo: { gap: 4, borderTopWidth: 1, borderColor: colori.bordo, paddingTop: 12 },
  riga: { flexDirection: 'row', marginLeft: -24 },
  coppia: { flexDirection: 'row', gap: 10 },
});
