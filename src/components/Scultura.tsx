import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { identita, verifica } from '@/lib/identita';
import { consegna } from '@/lib/file';
import { nomeFile, type Allegato, type Opera } from '@/lib/opere';
import { altezzaDa, leggiOrdine, ritrovaScultura, scolpisci, type Dettaglio, type Ordine, type Passo } from '@/lib/scultura';
import { colori } from '@/lib/tema';
import type { Rapporto } from '@/server/scultura';
import type { Maglia } from '@/solido/esporta';
import { Avviso, Bottone, Campo, Testo } from './Base';
import { Sfera } from './Sfera';
import { Vista3D } from './Vista3D';

const PASSI: Record<Passo, string> = { invio: 'Mando la foto…', accensione: 'Il motore si sta accendendo: possono servire alcuni minuti. Tieni aperta questa chat.', lavoro: 'Sto creando il modello. Puoi anche uscire: riaprendo la chat lo ritrovi qui.', ritiro: 'Ritiro il modello…' };
const DETTAGLI: [Dettaglio, string][] = [['bozza', 'Bozza'], ['normale', 'Normale'], ['fine', 'Fine']];
const mm = (x: number) => x.toFixed(x < 10 ? 1 : 0).replace('.', ',').replace(/,0$/, '');

/** Foto → oggetto intero. Parte solo con un tocco, perché la foto esce dal dispositivo. */
export function Scultura({ opera: o, foto }: { opera: Opera; foto: Allegato | null }) {
  const chiesto = useMemo(() => leggiOrdine(o.corpo), [o.corpo]);
  const [altezza, setAltezza] = useState(mm(chiesto.altezza)), [dettaglio, setDettaglio] = useState(chiesto.dettaglio), [seme, setSeme] = useState(chiesto.seme);
  const [passo, setPasso] = useState<Passo | 'cerca' | null>('cerca'), [errore, setErrore] = useState(''), [salva, setSalva] = useState('');
  const [fatto, setFatto] = useState<{ maglia: Maglia; rapporto?: Rapporto } | null>(null);
  const [chi] = useState(identita);
  const corsa = useRef<AbortController | null>(null);

  const vai = async (ordine: Ordine | null) => {
    if (chi.signal.aborted || !foto || (corsa.current && !corsa.current.signal.aborted)) return;
    const c = new AbortController(); corsa.current = c; setErrore(''); setPasso(ordine ? 'invio' : 'lavoro');
    try {
      const l = await scolpisci(foto, o, ordine, (x) => { if (!c.signal.aborted) setPasso(x); }, c.signal), { leggiMaglia } = await import('@/solido/scultura');
      if (!c.signal.aborted) { setFatto({ maglia: leggiMaglia(l.maglia!), rapporto: l.rapporto }); setSeme(l.ordine.seme); setAltezza(mm(l.ordine.altezza)); setDettaglio(l.ordine.dettaglio); }
    } catch (e) { if (!c.signal.aborted) setErrore(e instanceof Error && e.message ? e.message : 'Il modello non è riuscito. Riprova.'); }
    if (corsa.current === c) corsa.current = null;
    if (!c.signal.aborted) setPasso(null);
  };
  // Un lavoro già partito, o già finito, si riprende da solo: la foto è già stata mandata con il consenso.
  useEffect(() => {
    let vivo = true;
    if (!foto) { setPasso(null); return; }
    ritrovaScultura(foto, o).then((l) => { if (!vivo) return; if (l && (!l.sospeso || l.prima)) vai(null); else setPasso(null); });
    return () => { vivo = false; corsa.current?.abort(); corsa.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foto?.id, o.corpo]);

  const h = altezzaDa(altezza), r = fatto?.rapporto;
  const scarica = async (f: '3mf' | 'stl') => {
    if (salva || !fatto) return; setSalva(f); setErrore('');
    try { verifica(chi); const e = await import('@/solido/esporta'); verifica(chi); await consegna(nomeFile(o.titolo, f), f === 'stl' ? e.stl(fatto.maglia) : e.tremf(fatto.maglia, o.titolo), f === 'stl' ? 'model/stl' : 'model/3mf', chi); } catch { setErrore('File non creato. Riprova.'); }
    setSalva('');
  };
  if (!foto) return <Avviso>Manca la foto da cui partire.</Avviso>;
  if (passo) return <View role="status" aria-label="Creo il modello 3D" style={s.attesa}><Sfera dimensione={64} fase="pensa" />{passo !== 'cerca' ? <Testo tipo="nota" style={{ textAlign: 'center' }}>{PASSI[passo]}</Testo> : null}</View>;
  return (
    <>
      {fatto ? <>
        <Vista3D maglia={fatto.maglia} nome={o.titolo} />
        {r ? <Testo tipo="nota">{`${r.dimensioni.map(mm).join(' × ')} mm${r.volume ? ` · al massimo ${mm(Math.max(0.1, (r.volume / 1000) * 1.24))} g di PLA` : ''}`}</Testo> : null}
        {r && !r.chiuso ? <Avviso>La superficie non è chiusa: riparala nel programma di stampa prima di stampare.</Avviso> : null}
        {r?.guscio ? <Avviso>È venuto un guscio sottile, non un oggetto pieno: può essere fragile. Prova un’altra variante.</Avviso> : null}
        {r && r.pezzi > 1 ? <Testo tipo="nota">{`Sono ${r.pezzi} pezzi staccati fra loro.`}</Testo> : null}
        {errore ? <Avviso>{errore}</Avviso> : null}
        <Bottone testo="Scarica 3MF" attesa={salva === '3mf'} onPress={() => scarica('3mf')} />
        <Bottone testo="Scarica STL" variante="linea" attesa={salva === 'stl'} onPress={() => scarica('stl')} />
      </> : errore ? <Avviso>{errore}</Avviso> : null}
      <Campo etichetta="Altezza in mm" value={altezza} onChangeText={setAltezza} inputMode="decimal" maxLength={6} />
      <View role="radiogroup" aria-label="Dettaglio" style={s.scelte}>{DETTAGLI.map(([d, nome]) => <Pressable key={d} role="radio" aria-checked={dettaglio === d} aria-label={nome} onPress={() => setDettaglio(d)} style={[s.scelta, dettaglio === d && s.scelto]}><Testo tipo="nota" style={dettaglio === d ? { color: colori.testo } : undefined}>{nome}</Testo></Pressable>)}</View>
      {h ? null : <Testo tipo="nota">Scrivi un’altezza fra 5 e 1000 mm.</Testo>}
      <Bottone testo={fatto ? 'Rifai con un’altra variante' : 'Crea il modello'} variante={fatto ? 'linea' : 'pieno'} disabilitato={!h} onPress={() => { const n = fatto ? seme + 1 : seme; vai({ altezza: h!, dettaglio, seme: n }); }} />
      <Testo tipo="nota">La foto viene mandata al tuo motore su Hugging Face, fuori da Gian AI. Non usare foto riservate. I minuti gratuiti sono pochi al giorno.</Testo>
    </>
  );
}

const s = StyleSheet.create({
  attesa: { alignItems: 'center', gap: 14, padding: 24 },
  scelte: { flexDirection: 'row', gap: 8 },
  scelta: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colori.bordo, borderRadius: 14 },
  scelto: { borderColor: colori.fucsia },
});
