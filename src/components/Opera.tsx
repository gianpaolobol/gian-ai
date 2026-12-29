import { Asset } from 'expo-asset';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { ErroreRete } from '@/lib/api';
import { IMMAGINI_DA_CHIEDERE } from '@/lib/consenso';
import { CLAUDE, richiestaClaude } from '@/lib/claude3d';
import { identita } from '@/lib/identita';
import { preparaFile } from '@/lib/preparaFile';
import { useStato } from '@/lib/stato';
import { byte, disegna, ritrova, type Immagine } from '@/lib/immagini';
import { ritrovaAllegato } from '@/lib/allegati';
import { nomeFile, type Allegato, type Base, type Opera as DatiOpera } from '@/lib/opere';
import { colori } from '@/lib/tema';
import type { Maglia, Solido } from '@/solido/esporta';
import type { Tavola as DatiTavola } from '@/vettori/nucleo';
import { Avviso, Bottone, Testo } from './Base';
import { Compila, PaginaLetta } from './Compila';
import { Icona } from './Icona';
import { Mappa } from './Mappa';
import { Markdown } from './Markdown';
import { Scultura } from './Scultura';
import { Sfera } from './Sfera';
import { Vista2D } from './Vista2D';
import { Vista3D } from './Vista3D';

const FONT = {
  normale: require('@expo-google-fonts/instrument-sans/400Regular/InstrumentSans_400Regular.ttf'),
  grassetto: require('@expo-google-fonts/instrument-sans/600SemiBold/InstrumentSans_600SemiBold.ttf'),
  corsivo: require('@expo-google-fonts/instrument-sans/400Regular_Italic/InstrumentSans_400Regular_Italic.ttf'),
};
const carattere = async (k: keyof typeof FONT) => (await fetch(Asset.fromModule(FONT[k]).uri)).arrayBuffer();
const messaggio = (e: unknown, se: string) => (e instanceof Error && e.message ? e.message : se);

type Props = { opera: DatiOpera; /** Appena arrivata: si può spendere una richiesta per disegnarla. */ fresca: boolean; onChiedi?: (testo: string) => void; /** File allegato su cui si lavora, con i ritocchi già fatti. */ base?: Base | null; /** Cosa ha scritto l'utente per averla. */ chiesta?: string };
export function Opera(p: Props) { return <View style={s.scheda}><Testo tipo="medio" role="heading">{p.opera.titolo}</Testo>{p.opera.tipo === 'immagine' ? <Disegno {...p} /> : p.opera.tipo === 'scultura' ? <Scultura opera={p.opera} foto={p.base?.allegato.tipo === 'immagine' ? p.base.allegato : null} /> : p.opera.tipo === 'solido' ? <Pezzo {...p} /> : p.opera.tipo === 'disegno' || p.opera.tipo === 'ritocco' ? <Tavola {...p} /> : p.opera.tipo === 'mappa' ? <Mappa opera={p.opera} fresca={p.fresca} onChiedi={p.onChiedi} /> : p.opera.tipo === 'pagina' ? <Compila opera={p.opera} onChiedi={p.onChiedi} pagina={p.base?.allegato.tipo === 'pagina' ? p.base.allegato : null} /> : <Carta {...p} />}</View>; }

function useSalva() {
  const [chi] = useState(identita);
  const [attesa, setAttesa] = useState(''), [errore, setErrore] = useState('');
  const salva = async (quale: string, prepara: () => Promise<[string, Uint8Array, string]>) => {
    if (attesa) return; setAttesa(quale); setErrore('');
    try { await preparaFile(chi, prepara); } catch { setErrore('File non creato. Riprova.'); }
    setAttesa('');
  };
  return { attesa, errore, setErrore, salva };
}

const OOXML = 'application/vnd.openxmlformats-officedocument.';
function Carta({ opera: o }: Props) {
  const [aperta, setAperta] = useState(false), { attesa, errore, salva } = useSalva(), foglio = o.tipo === 'foglio';
  // Il titolo è già in cima alla scheda: nell'anteprima non si ripete.
  const vista = o.corpo.replace(/^#\s+(.*)\n+/, (r, x) => (x.replace(/[*`"«»]/g, '').trim().toLowerCase() === o.titolo.toLowerCase() ? '' : r)), lunga = vista.length > 700;
  return (
    <>
      <View style={!aperta && lunga ? s.chiusa : undefined}><Markdown testo={vista} /></View>
      {lunga ? <Bottone testo={aperta ? 'Mostra meno' : 'Mostra tutto'} variante="testo" onPress={() => setAperta(!aperta)} /> : null}
      {o.incompleta ? <Avviso>Il testo è arrivato tagliato: chiedi di completarlo o di dividerlo in parti.</Avviso> : null}
      {errore ? <Avviso>{errore}</Avviso> : null}
      <View style={s.tasti}>
        {foglio ? <Bottone testo="Scarica Excel" attesa={attesa === 'xlsx'} onPress={() => salva('xlsx', async () => [nomeFile(o.titolo, 'xlsx'), (await import('@/documenti/excel')).excel(o.corpo, o.titolo), `${OOXML}spreadsheetml.sheet`])} /> : <>
          <Bottone testo="Scarica Word" attesa={attesa === 'docx'} onPress={() => salva('docx', async () => [nomeFile(o.titolo, 'docx'), (await import('@/documenti/word')).word(o.corpo, o.titolo), `${OOXML}wordprocessingml.document`])} />
          <Bottone testo="Scarica PDF" variante="linea" attesa={attesa === 'pdf'} onPress={() => salva('pdf', async () => {
            const [{ pdf }, normale, grassetto, corsivo] = await Promise.all([import('@/documenti/pdf'), carattere('normale'), carattere('grassetto'), carattere('corsivo')]);
            return [nomeFile(o.titolo, 'pdf'), await pdf(o.corpo, o.titolo, { normale, grassetto, corsivo }), 'application/pdf'];
          })} /></>}
      </View>
    </>
  );
}

const mm = (x: number) => x.toFixed(x < 10 ? 1 : 0).replace('.', ',').replace(/,0$/, '');
/** Sul web expo-clipboard risponde «copiato» anche quando il browser rifiuta: lì si chiede direttamente al browser. */
const scriviAppunti = (t: string): Promise<boolean> => (Platform.OS === 'web' ? (async () => { await navigator.clipboard.writeText(t); return true; })() : Clipboard.setStringAsync(t)).catch(() => false);
/**
 * Solo per il proprietario: il suo piano Claude comprende 3D Builds. Prima la bozza si legge e si corregge qui, poi si copia, poi si apre Claude.
 * Nell'indirizzo non va mai il testo: arriverebbe a Claude prima che l'utente decida di inviarlo (rilievo di Dot sulla PR 55).
 */
function ConClaude({ titolo, chiesta, misure, allegato }: { titolo: string; chiesta: string; misure?: Solido['misure'] | null; allegato: boolean }) {
  const { account } = useStato(), [bozza, setBozza] = useState<string | null>(null), [copiata, setCopiata] = useState(false), [errore, setErrore] = useState('');
  if (!account?.proprietario) return null;
  if (bozza === null) return <Bottone testo="Progettalo con Claude 3D Builds" variante="linea" onPress={() => setBozza(richiestaClaude(titolo, chiesta, misure))} />;
  const copia = async () => { const si = await scriviAppunti(bozza); setCopiata(si); setErrore(si ? '' : 'Non si è copiata. Tieni premuto sul testo e scegli Copia.'); };
  const apri = () => { if (Platform.OS === 'web') window.open(CLAUDE, '_blank', 'noopener'); else Linking.openURL(CLAUDE).catch(() => setErrore('Claude non si è aperto.')); };
  return (
    <View style={{ gap: 10 }}>
      <Testo tipo="nota">Questo testo andrà a Claude solo quando lo incolli e lo invii. Toglici ciò che è riservato.</Testo>
      <TextInput aria-label="Richiesta per Claude" multiline value={bozza} onChangeText={(t) => { setBozza(t); setCopiata(false); }} style={s.bozza} />
      {errore ? <Avviso>{errore}</Avviso> : null}
      <Bottone testo={copiata ? 'Copiata' : 'Copia la richiesta'} variante="linea" onPress={copia} />
      <Bottone testo="Apri Claude" variante="linea" onPress={apri} />
      <Testo tipo="nota">{`Incollala in Claude e invia.${allegato ? ' Se vuoi, allega lì anche il file di partenza.' : ''} Lo STL o il 3MF che ottieni si può allegare qui.`}</Testo>
      <Bottone testo="Chiudi" variante="testo" onPress={() => { setBozza(null); setCopiata(false); setErrore(''); }} />
    </View>
  );
}
function Pezzo({ opera: o, onChiedi, base, chiesta = '' }: Props) {
  const allegato = base?.allegato ?? null;
  const [pronto, setPronto] = useState<Solido | null>(null), { attesa, errore, setErrore, salva } = useSalva();
  useEffect(() => {
    let vivo = true;
    // Un respiro prima del calcolo, così la scheda si vede subito.
    const t = setTimeout(() => import('@/solido/nucleo').then((n) => n.solido(o.corpo, () => carattere('grassetto'), allegato)).then((r) => vivo && setPronto(r)).catch((e) => vivo && setErrore(messaggio(e, 'Il modello non si costruisce.'))), 30);
    return () => { vivo = false; clearTimeout(t); };
    // L'allegato si riconosce dal suo id: l'oggetto cambia a ogni disegno della chat.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.corpo, allegato?.id, setErrore]);
  const m = pronto?.misure;
  return (
    <>
      {pronto ? <Vista3D maglia={pronto.maglia} nome={o.titolo} /> : errore ? null : <View role="status" aria-label="Costruisco il modello" style={{ alignItems: 'center', padding: 24 }}><Sfera dimensione={44} fase="pensa" /></View>}
      {m ? <Testo tipo="nota">{`${mm(m.x)} × ${mm(m.y)} × ${mm(m.z)} mm · al massimo ${mm(Math.max(0.1, m.grammi))} g di PLA`}</Testo> : null}
      {m && m.pezzi > 1 ? <Testo tipo="nota">{`Sono ${m.pezzi} pezzi staccati fra loro.`}</Testo> : null}
      {m?.sbalzi ? <Testo tipo="nota">Ha parti sospese: probabilmente servono supporti.</Testo> : null}
      {errore ? <><Avviso>{errore}</Avviso>{!pronto && onChiedi ? <Bottone testo="Fallo correggere" variante="linea" onPress={() => onChiedi(`Il modello 3D «${o.titolo}» non si costruisce. ${errore} Correggilo.`)} /> : null}</> : null}
      {pronto ? <View style={s.tasti}>
        <Bottone testo="Scarica 3MF" attesa={attesa === '3mf'} onPress={() => salva('3mf', async () => [nomeFile(o.titolo, '3mf'), (await import('@/solido/esporta')).tremf(pronto.maglia, o.titolo), 'model/3mf'])} />
        <Bottone testo="Scarica STL" variante="linea" attesa={attesa === 'stl'} onPress={() => salva('stl', async () => [nomeFile(o.titolo, 'stl'), (await import('@/solido/esporta')).stl(pronto.maglia), 'model/stl'])} />
      </View> : null}
      {pronto || errore ? <ConClaude titolo={o.titolo} chiesta={chiesta} misure={m} allegato={Boolean(allegato)} /> : null}
    </>
  );
}

/** Gli stessi quattro formati per ciò che Gian AI disegna e per un file aperto: allegare un DWG basta già per convertirlo. */
function Formati({ tavola: t, nome }: { tavola: DatiTavola; nome: string }) {
  const { attesa, errore, setErrore, salva } = useSalva(), [persi, setPersi] = useState(0);
  const cad = (f: 'dwg' | 'dxf') => salva(f, async () => { const [{ cad: libreria }, { salva: scrivi }] = await Promise.all([import('@/vettori/nucleo'), import('@/vettori/cad')]), r = scrivi(await libreria(), t.disegno, f); setPersi(r.persi); setErrore(''); return [nomeFile(nome, f), r.byte, f === 'dwg' ? 'image/vnd.dwg' : 'image/vnd.dxf']; });
  return (
    <>
      {errore ? <Avviso>{errore}</Avviso> : null}
      {persi ? <Avviso>{`${persi === 1 ? 'Un elemento particolare non si è potuto' : `${persi} elementi particolari non si sono potuti`} salvare in questo formato. Prova l’altro.`}</Avviso> : null}
      <View style={s.coppia}>
        <View style={s.meta}><Bottone testo="DWG" etichetta="Scarica DWG" attesa={attesa === 'dwg'} onPress={() => cad('dwg')} /></View>
        <View style={s.meta}><Bottone testo="DXF" etichetta="Scarica DXF" attesa={attesa === 'dxf'} onPress={() => cad('dxf')} /></View>
      </View>
      <View style={s.coppia}>
        <View style={s.meta}><Bottone testo="PDF" etichetta="Scarica PDF" variante="linea" attesa={attesa === 'pdf'} onPress={() => salva('pdf', async () => { const [{ pdf }, c] = await Promise.all([import('@/vettori/resa'), carattere('normale')]); return [nomeFile(nome, 'pdf'), await pdf(t.segni, t.unita, nome, c), 'application/pdf']; })} /></View>
        <View style={s.meta}><Bottone testo="SVG" etichetta="Scarica SVG" variante="linea" attesa={attesa === 'svg'} onPress={() => salva('svg', async () => [nomeFile(nome, 'svg'), new TextEncoder().encode((await import('@/vettori/resa')).svg(t.segni, t.unita, nome)), 'image/svg+xml'])} /></View>
      </View>
    </>
  );
}
const attendi = (cosa: string) => <View role="status" aria-label={cosa} style={{ alignItems: 'center', padding: 24 }}><Sfera dimensione={44} fase="pensa" /></View>;
function Tavola({ opera: o, onChiedi, base }: Props) {
  const [t, setT] = useState<DatiTavola | null>(null), [errore, setErrore] = useState(''), chiave = `${base?.allegato.id}|${base?.prima.length}`;
  useEffect(() => {
    let vivo = true; const k = setTimeout(() => import('@/vettori/nucleo').then((n) => n.tavola(o.tipo as 'disegno', o.corpo, base ?? null)).then((r) => vivo && setT(r)).catch((e) => vivo && setErrore((e as { noto?: boolean }).noto ? (e as Error).message : messaggio(null, 'Il disegno non si costruisce.'))), 30);
    return () => { vivo = false; clearTimeout(k); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.corpo, chiave]);
  if (errore) return <><Avviso>{errore}</Avviso>{onChiedi ? <Bottone testo="Fallo correggere" variante="linea" onPress={() => onChiedi(`Il disegno «${o.titolo}» non è riuscito. ${errore} Correggi il disegno.`)} /> : null}</>;
  if (!t) return attendi('Preparo il disegno');
  return <><Vista2D segni={t.segni} nome={o.titolo} />{t.avvisi.map((a) => <Testo key={a} tipo="nota">{a}</Testo>)}<Formati tavola={t} nome={o.tipo === 'ritocco' && base ? base.allegato.nome.replace(/\.\w+$/, ' modificato') : o.titolo} /></>;
}

/** Il file allegato nel messaggio dell'utente: chiuso è una riga, aperto si guarda e si converte. */
export function FileAllegato({ allegato: a, aperto: subito = false }: { allegato: Allegato; aperto?: boolean }) {
  const [aperto, setAperto] = useState(subito), [t, setT] = useState<DatiTavola | null>(null), [m, setM] = useState<Maglia | null>(null), [foto, setFoto] = useState(''), [errore, setErrore] = useState('');
  useEffect(() => {
    if (!aperto || a.tipo === 'pagina' || a.tipo === 'lettura') return; let vivo = true, url = '';
    (async () => {
      const f = await ritrovaAllegato(a.id); if (!f) throw new Error('Questo file non è più su questo dispositivo.');
      if (a.tipo === 'immagine') { url = URL.createObjectURL(new Blob([f.dati as BlobPart])); if (vivo) setFoto(url); }
      else if (a.tipo === 'solido') { const r = (await import('@/solido/nucleo')).maglia(f.nome, f.dati); if (vivo) setM(r); }
      else { const [n, c] = await Promise.all([import('@/vettori/nucleo'), import('@/vettori/cad')]), d = await n.apriDisegno(f.nome, f.dati); if (vivo) setT({ disegno: d, segni: c.segni(d), unita: c.unitaDi(d), avvisi: [] }); }
    })().catch((e) => vivo && setErrore(messaggio(e, 'Il file non si apre.')));
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
  }, [aperto, a.id, a.tipo]);
  return (
    <View style={{ gap: 12 }}>
      <Pressable role="button" aria-expanded={aperto} aria-label={`${aperto ? 'Chiudi' : 'Apri'} ${a.nome}`} onPress={() => setAperto(!aperto)} style={s.file}><Icona nome="allega" misura={18} colore={colori.azzurro} /><Testo tipo="nota" numberOfLines={1} style={{ flexShrink: 1, color: colori.azzurro }}>{a.nome}</Testo></Pressable>
      {aperto ? a.tipo === 'lettura' ? <Testo selectable>{a.scheda}</Testo> : a.tipo === 'pagina' ? <PaginaLetta allegato={a} /> : errore ? <Avviso>{errore}</Avviso> : foto ? <Image source={{ uri: foto }} accessibilityLabel={a.nome} alt={a.nome} resizeMode="contain" style={{ width: '100%', height: 260, borderRadius: 12 }} /> : m ? <Vista3D maglia={m} nome={a.nome} /> : t ? <><Vista2D segni={t.segni} nome={a.nome} /><Formati tavola={t} nome={a.nome.replace(/\.\w+$/, '')} /></> : attendi('Apro il file') : null}
    </View>
  );
}

const RAPPORTO = { quadrata: 1, orizzontale: 1344 / 768, verticale: 768 / 1344 };
function Disegno({ opera: o, fresca }: Props) {
  const [chi] = useState(identita);
  const { permetti } = useStato(), [chiede, setChiede] = useState(false);
  const [img, setImg] = useState<Immagine | null>(null), [fase, setFase] = useState<'cerca' | 'disegna' | 'ferma'>('cerca'), { attesa, errore, setErrore, salva } = useSalva();
  const crea = async () => { if (chi.signal.aborted) return; setFase('disegna'); setErrore(''); try { setImg(await disegna(o)); } catch (e) { if (e instanceof ErroreRete && e.codice === 'consenso_immagini') setChiede(true); else setErrore(messaggio(e, 'Immagine non riuscita. Riprova.')); } setFase('ferma'); };
  const consenti = async () => { setErrore(''); try { await permetti(['immagini']); } catch (e) { setErrore(messaggio(e, 'Scelta non salvata. Riprova.')); return; } setChiede(false); await crea(); };
  useEffect(() => { ritrova(o).then((v) => { if (v) { setImg(v); setFase('ferma'); } else if (fresca) crea(); else setFase('ferma'); }); /* Una volta sola: l'opera di una risposta non cambia. */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (img) return (
    <>
      <Image source={{ uri: `data:${img.tipo};base64,${img.dati}` }} accessibilityLabel={o.titolo} alt={o.titolo} style={{ width: '100%', aspectRatio: RAPPORTO[o.forma], borderRadius: 12 }} />
      <Testo tipo="nota">Creata con {img.autore}. Resta solo su questo dispositivo.</Testo>
      {errore ? <Avviso>{errore}</Avviso> : null}
      <View style={s.tasti}><Bottone testo="Salva l’immagine" attesa={attesa === 'img'} onPress={() => salva('img', async () => [nomeFile(o.titolo, img.tipo.split('/')[1].replace('jpeg', 'jpg')), byte(img.dati), img.tipo])} /></View>
    </>
  );
  if (fase !== 'ferma') return <View role="status" aria-label="Disegno l’immagine" style={{ alignItems: 'center', padding: 24 }}><Sfera dimensione={64} fase="pensa" /></View>;
  if (chiede) return <>{errore ? <Avviso>{errore}</Avviso> : null}<Testo>{IMMAGINI_DA_CHIEDERE}</Testo><Bottone testo="Va bene, disegna" variante="linea" onPress={consenti} /></>;
  return <>{errore ? <Avviso>{errore}</Avviso> : <Testo tipo="nota">Questa immagine non è più sul dispositivo.</Testo>}<Bottone testo={errore ? 'Riprova' : 'Disegnala di nuovo'} variante="linea" onPress={crea} /></>;
}

const s = StyleSheet.create({
  bozza: { minHeight: 150, borderWidth: 1, borderColor: colori.bordo, borderRadius: 12, padding: 12, color: colori.testo, fontSize: 16, lineHeight: 23, textAlignVertical: 'top' },
  scheda: { gap: 14, borderWidth: 1, borderColor: colori.bordo, borderRadius: 18, padding: 16, backgroundColor: colori.superficie },
  chiusa: { maxHeight: 260, overflow: 'hidden' },
  tasti: { gap: 10 },
  coppia: { flexDirection: 'row', gap: 10 },
  meta: { flex: 1 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
});
