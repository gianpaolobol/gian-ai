import { identita } from '@/lib/identita';
import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { preparaFile } from '@/lib/preparaFile';
import { nomeFile, type Opera } from '@/lib/opere';
import { colori } from '@/lib/tema';
import { gpx, kml, linkGoogle } from '@/mappe/esporta';
import type { Vista } from '@/mappe/fondi';
import { leggiItinerario, type Itinerario, type Punto } from '@/mappe/formato';
import { conserva, ritrova } from '@/mappe/memoria';
import { calcolaPercorso, tempo, type Percorso } from '@/mappe/percorso';
import { centroDi, trovaLuogo, trovaTappe, nonTorna, type Trovato, type Zona } from '@/mappe/luoghi';
import { ErroreMappa } from '@/mappe/servizi';
import { Avviso, Bottone, Campo, Testo } from './Base';
import { Cartina } from './Cartina';

const VISTE: [Vista, string][] = [['mappa', 'Mappa'], ['sentieri', 'Sentieri'], ['satellite', 'Satellite']];
export const km = (m: number) => `${(m / 1000).toFixed(m < 99_950 ? 1 : 0).replace('.', ',')} km`;
export const durata = (s: number) => { const m = Math.round(s / 60 / 5) * 5; return m < 60 ? `${Math.max(5, m)} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const parla = (e: unknown) => (e instanceof ErroreMappa || (e instanceof Error && /Riprova/.test(e.message)) ? e.message : 'La mappa non è riuscita. Riprova.');

export function Mappa({ opera, fresca, onChiedi }: { opera: Opera; fresca: boolean; onChiedi?: (t: string) => void }) {
  const letto = leggiItinerario(opera.corpo);
  if ('errore' in letto) return <><Avviso>Le tappe non si leggono.</Avviso>{onChiedi ? <Bottone testo="Falle correggere" variante="linea" onPress={() => onChiedi(`La mappa «${opera.titolo}» non si costruisce: ${letto.errore}. Correggila.`)} /> : null}</>;
  return <Itinerante chiave={opera.corpo} titolo={opera.titolo} giro={letto} subito={fresca} />;
}

function Itinerante({ chiave, titolo, giro, subito }: { chiave: string; titolo: string; giro: Itinerario; subito: boolean }) {
  const [luoghi, setLuoghi] = useState<(Trovato | null)[] | null>(null), [percorso, setPercorso] = useState<Percorso | null>(null);
  const [vista, setVista] = useState<Vista>('mappa'), [fase, setFase] = useState(''), [errore, setErrore] = useState(''), [attesa, setAttesa] = useState('');
  const [segna, setSegna] = useState<number | null>(null), [cerca, setCerca] = useState('');
  const [chi] = useState(identita);
  const vivo = useRef(true), giroDi = useRef(0), zona = useRef<Zona | null>(null);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  /** Con le tappe nuove rifà la strada. Se nel frattempo ne arriva un'altra versione, questa si butta. */
  const strada = async (l: (Trovato | null)[]) => {
    if (chi.signal.aborted || !vivo.current) return;
    const io = ++giroDi.current;
    setLuoghi(l); setErrore('');
    const punti = l.flatMap((x) => (x ? [x.punto] : []));
    let p: Percorso | null = null;
    if (giro.mezzo !== 'nessuno' && punti.length > 1) {
      setFase('Calcolo il percorso');
      try { p = await calcolaPercorso(punti, giro.mezzo, chi); } catch (e) { if (vivo.current && io === giroDi.current) setErrore(parla(e)); }
    }
    if (chi.signal.aborted || !vivo.current || io !== giroDi.current) return;
    setPercorso(p); setFase('');
    conserva(chiave, { luoghi: l, percorso: p });
  };

  const costruisci = async () => {
    setErrore(''); setFase('Cerco i luoghi');
    try {
      const { trovati, centro } = await trovaTappe(giro.tappe.map((t) => t.luogo), giro.zona, giro.mezzo, (f) => { if (!vivo.current) throw new Error('chiusa'); setFase(f); }, giro.km, chi);
      zona.current = centro;
      if (vivo.current) await strada(trovati);
    } catch (e) { if (vivo.current) { setErrore(parla(e)); setFase(''); } }
  };
  useEffect(() => {
    const pronto = ritrova(chiave);
    if (pronto) { setLuoghi(pronto.luoghi); setPercorso(pronto.percorso); } else if (subito) costruisci();
    // Una volta sola: il testo di una risposta non cambia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const metti = (i: number, x: Trovato) => { setSegna(null); setCerca(''); strada(luoghi!.map((l, k) => (k === i ? x : l))); };
  const sposta = (i: number, punto: Punto) => metti(i, { punto, nome: 'Punto scelto da te' });
  const riprova = async () => {
    if (segna === null || !cerca.trim() || attesa) return;
    setAttesa('cerca'); setErrore('');
    try {
      // Riaprendo una chat la zona ricavata non c'è più: la si prende dalle tappe già a posto.
      const vicina = luoghi?.find((l) => l !== null), intorno = zona.current ?? (vicina ? { punto: vicina.punto, raggio: 45_000 } : await centroDi(giro.zona, chi));
      const t = await trovaLuogo(cerca.trim(), giro.zona, intorno, luoghi?.slice(0, segna).findLast(Boolean)?.punto ?? null, chi);
      if (vivo.current) { if (t) metti(segna, t); else setErrore('Non trovo nemmeno questo. Prova un nome vicino oppure tocca la mappa.'); }
    } catch (e) { if (vivo.current) setErrore(parla(e)); }
    if (vivo.current) setAttesa('');
  };

  if (!luoghi) return fase ? <Testo tipo="nota" role="status">{fase}…</Testo> : <>{errore ? <Avviso>{errore}</Avviso> : null}<Bottone testo={errore ? 'Riprova' : 'Apri la mappa'} variante="linea" onPress={costruisci} /></>;

  const nomi = giro.tappe.map((t) => t.luogo), presenti = luoghi.flatMap((l, i) => (l ? [{ punto: l.punto, numero: i + 1, nome: [nomi[i], giro.tappe[i].nota].filter(Boolean).join(' · ') }] : []));
  const mancano = luoghi.filter((l) => !l).length, linea = percorso?.linea ?? [];
  /** Chilometri dalla partenza per ogni tappa trovata: quelle saltate non hanno un tratto. */
  let somma = 0, tratto = 0;
  const distanze = luoghi.map((l) => { if (!l || !percorso) return null; if (tratto) somma += percorso.tratti[tratto - 1] ?? 0; tratto++; return somma; });
  const salva = async (quale: string, prepara: () => Promise<[string, Uint8Array, string]>) => {
    if (attesa) return;
    setAttesa(quale); setErrore('');
    try { await preparaFile(chi, prepara); } catch (e) { if (vivo.current) setErrore(parla(e)); }
    if (vivo.current) setAttesa('');
  };
  const testo = (t: string) => new TextEncoder().encode(t);

  return (
    <>
      <View role="radiogroup" aria-label="Tipo di mappa" style={s.viste}>
        {VISTE.map(([v, nome]) => <Pressable key={v} role="radio" aria-checked={vista === v} aria-label={nome} onPress={() => setVista(v)} style={[s.vista, vista === v && s.scelta]}><Testo tipo="nota" style={{ color: vista === v ? colori.nero : colori.testo }}>{nome}</Testo></Pressable>)}
      </View>
      <Cartina punti={luoghi.map((l) => l?.punto ?? null)} nomi={nomi} linea={linea} vista={vista} segna={segna} onSposta={sposta} />
      {fase ? <Testo tipo="nota" role="status">{fase}…</Testo> : percorso ? <Testo tipo="medio">{[km(percorso.metri), `circa ${durata(tempo(percorso, giro.mezzo))} ${{ piedi: 'a piedi', bici: 'in bici', auto: 'in auto', nessuno: '' }[giro.mezzo]}`, percorso.salita !== null ? `salita ${percorso.salita} m, discesa ${percorso.discesa} m` : ''].filter(Boolean).join(' · ')}</Testo> : null}
      {percorso && nonTorna(percorso.metri, giro.km) ? <Avviso tono="info">{`La tua lista dice ${String(giro.km).replace('.', ',')} km, questo percorso ne misura ${km(percorso.metri).replace(' km', '')}: forse si passa da un sentiero che la mappa non conosce, oppure una tappa va spostata. Trascina i numeri dove serve.`}</Avviso> : null}
      {mancano ? <Avviso>{mancano === 1 ? 'Una tappa non si trova sulla mappa e il percorso la salta: toccala per metterla.' : `${mancano} tappe non si trovano sulla mappa e il percorso le salta: toccale per metterle.`}</Avviso> : null}
      {errore ? <Avviso>{errore}</Avviso> : null}
      <View role="list" style={{ gap: 2 }}>
        {giro.tappe.map((t, i) => {
          const l = luoghi[i], fatti = distanze[i];
          return (
            <View key={i} role="listitem">
              <Pressable role="button" aria-label={`${i + 1}. ${t.luogo}${!l ? ', non trovata' : l.incerto ? ', da controllare' : ''}: correggi`} aria-expanded={segna === i} onPress={() => { setSegna(segna === i ? null : i); setCerca(''); setErrore(''); }} style={s.tappa}>
                <Testo tipo="nota" style={s.numero}>{i + 1}</Testo>
                <Testo tipo="nota" style={[s.nome, !l && { color: colori.errore }]}>{[t.luogo, t.nota].filter(Boolean).join(' · ')}{!l ? ' · non trovata' : l.incerto ? ' · da controllare' : ''}</Testo>
                {fatti !== null ? <Testo tipo="nota">{km(fatti)}</Testo> : null}
              </Pressable>
              {segna === i ? <View style={s.correggi}>
                <Testo tipo="nota">{l ? `Trovata: ${l.nome}. ` : ''}Tocca la mappa nel punto giusto, trascina il numero oppure scrivi un altro nome.</Testo>
                <Campo etichetta="Altro nome o indirizzo" value={cerca} onChangeText={setCerca} maxLength={120} onSubmitEditing={riprova} />
                <Bottone testo="Cerca" etichetta="Cerca questo luogo" variante="linea" attesa={attesa === 'cerca'} disabilitato={!cerca.trim()} onPress={riprova} />
              </View> : null}
            </View>
          );
        })}
      </View>
      {presenti.length ? <>
        <Bottone testo="Apri in Google Maps" variante="linea" onPress={() => { Linking.openURL(linkGoogle(presenti.map((x) => x.punto), giro.mezzo)).catch(() => {}); }} />
        <View style={s.riga}>
          <View style={{ flex: 1 }}><Bottone testo="Immagine" etichetta="Salva l’immagine della mappa" attesa={attesa === 'jpg'} onPress={() => salva('jpg', async () => [nomeFile(titolo, 'jpg'), await (await import('@/mappe/immagine')).immagine(presenti, linea, vista, chi), 'image/jpeg'])} /></View>
          <View style={{ flex: 1 }}><Bottone testo="GPX" etichetta="Scarica GPX" attesa={attesa === 'gpx'} onPress={() => salva('gpx', async () => [nomeFile(titolo, 'gpx'), testo(gpx(titolo, presenti, linea)), 'application/gpx+xml'])} /></View>
          <View style={{ flex: 1 }}><Bottone testo="KML" etichetta="Scarica KML" attesa={attesa === 'kml'} onPress={() => salva('kml', async () => [nomeFile(titolo, 'kml'), testo(kml(titolo, presenti, linea)), 'application/vnd.google-earth.kml+xml'])} /></View>
        </View>
      </> : null}
      <Testo tipo="nota">Luoghi e strade da OpenStreetMap. Tempi indicativi: prima di partire controlla che i punti siano giusti e che i sentieri siano aperti.</Testo>
    </>
  );
}

const s = StyleSheet.create({
  viste: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  vista: { minHeight: 40, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: colori.bordo, justifyContent: 'center' },
  scelta: { backgroundColor: colori.azzurro, borderColor: colori.azzurro },
  tappa: { flexDirection: 'row', gap: 10, minHeight: 40, alignItems: 'center' },
  numero: { width: 22, textAlign: 'right', color: colori.testo },
  nome: { flex: 1, color: colori.testo },
  correggi: { gap: 10, paddingLeft: 32, paddingBottom: 12 },
  riga: { flexDirection: 'row', gap: 10 },
});
