import { Asset } from 'expo-asset';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { consegna } from '@/lib/file';
import { byte, disegna, ritrova, type Immagine } from '@/lib/immagini';
import { nomeFile, type Opera as DatiOpera } from '@/lib/opere';
import { colori } from '@/lib/tema';
import type { Solido } from '@/solido/esporta';
import { Avviso, Bottone, Testo } from './Base';
import { Markdown } from './Markdown';
import { Sfera } from './Sfera';
import { Vista3D } from './Vista3D';

const FONT = {
  normale: require('@expo-google-fonts/instrument-sans/400Regular/InstrumentSans_400Regular.ttf'),
  grassetto: require('@expo-google-fonts/instrument-sans/600SemiBold/InstrumentSans_600SemiBold.ttf'),
  corsivo: require('@expo-google-fonts/instrument-sans/400Regular_Italic/InstrumentSans_400Regular_Italic.ttf'),
};
const carattere = async (k: keyof typeof FONT) => (await fetch(Asset.fromModule(FONT[k]).uri)).arrayBuffer();
const messaggio = (e: unknown, se: string) => (e instanceof Error && e.message ? e.message : se);

type Props = { opera: DatiOpera; /** Appena arrivata: si può spendere una richiesta per disegnarla. */ fresca: boolean; onChiedi?: (testo: string) => void };
export function Opera(p: Props) { return <View style={s.scheda}><Testo tipo="medio" role="heading">{p.opera.titolo}</Testo>{p.opera.tipo === 'immagine' ? <Disegno {...p} /> : p.opera.tipo === 'solido' ? <Pezzo {...p} /> : <Carta {...p} />}</View>; }

function useSalva() {
  const [attesa, setAttesa] = useState(''), [errore, setErrore] = useState('');
  const salva = async (quale: string, prepara: () => Promise<[string, Uint8Array, string]>) => {
    if (attesa) return; setAttesa(quale); setErrore('');
    try { await consegna(...(await prepara())); } catch { setErrore('File non creato. Riprova.'); }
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
function Pezzo({ opera: o, onChiedi }: Props) {
  const [pronto, setPronto] = useState<Solido | null>(null), { attesa, errore, setErrore, salva } = useSalva();
  useEffect(() => {
    let vivo = true;
    // Un respiro prima del calcolo, così la scheda si vede subito.
    const t = setTimeout(() => import('@/solido/nucleo').then((n) => n.solido(o.corpo, () => carattere('grassetto'))).then((r) => vivo && setPronto(r)).catch((e) => vivo && setErrore(messaggio(e, 'Il modello non si costruisce.'))), 30);
    return () => { vivo = false; clearTimeout(t); };
  }, [o.corpo, setErrore]);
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
    </>
  );
}

const RAPPORTO = { quadrata: 1, orizzontale: 1344 / 768, verticale: 768 / 1344 };
function Disegno({ opera: o, fresca }: Props) {
  const [img, setImg] = useState<Immagine | null>(null), [fase, setFase] = useState<'cerca' | 'disegna' | 'ferma'>('cerca'), { attesa, errore, setErrore, salva } = useSalva();
  const crea = async () => { setFase('disegna'); setErrore(''); try { setImg(await disegna(o)); } catch (e) { setErrore(messaggio(e, 'Immagine non riuscita. Riprova.')); } setFase('ferma'); };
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
  return <>{errore ? <Avviso>{errore}</Avviso> : <Testo tipo="nota">Questa immagine non è più sul dispositivo.</Testo>}<Bottone testo={errore ? 'Riprova' : 'Disegnala di nuovo'} variante="linea" onPress={crea} /></>;
}

const s = StyleSheet.create({
  scheda: { gap: 14, borderWidth: 1, borderColor: colori.bordo, borderRadius: 18, padding: 16, backgroundColor: colori.superficie },
  chiusa: { maxHeight: 260, overflow: 'hidden' },
  tasti: { gap: 10 },
});
