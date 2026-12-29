import { identita, verifica } from '@/lib/identita';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { Avviso, Bottone, Campo, Testo } from './Base';
import { campi, commessa, leggiDati, salvaDati, type Dati } from '@/lib/officina';
import { progetti, type Progetto } from '@/lib/progetti';
import { consegna } from '@/lib/file';

export function Officina({ p, salva, attesa }: { p: Progetto; salva: (note: string) => void; attesa: boolean }) {
  const [chi] = useState(identita);
  const [aperta, apri] = useState(false), [dati, cambia] = useState(() => leggiDati(p.note));
  const [errore, avvisa] = useState(''), [ok, conferma] = useState(false);
  if (!aperta) return <Bottone variante="linea" testo="Officina · libreria su misura" onPress={() => apri(true)} />;
  let lavoro, nota = '', limite = '';
  try {
    nota = salvaDati(p.note, dati);
    lavoro = commessa(dati, p.versione + (nota === p.note ? 0 : 1));
  } catch (e) { limite = (e as Error).message; }
  const c = lavoro?.c, precedente = nota !== p.note;
  const esporta = async () => {
    if (!ok || precedente) return;
    try {
      verifica(chi);
      if (!(await progetti()).some(x => x.id === p.id && x.versione === p.versione)) throw new Error('Scheda cambiata. Riaprila prima di esportare.');
      verifica(chi);
      await consegna('libreria-v' + p.versione + '.zip', commessa(dati,p.versione).archivio(), 'application/zip', chi);
    } catch (e) { avvisa((e as Error).message); }
  };
  return <View style={{ gap: 10 }}>
    <Testo tipo="medio">Libreria a vani uguali</Testo>
    <Testo tipo="nota">Verifica i valori letti dalle note. Per esempio, larghezza 90 cm, altezza 2 m, profondità 300 mm, spessore 18 mm e 4 ripiani. Studio dimensionale senza verifica di carichi, giunzioni o fissaggi.</Testo>
    {(Object.keys(campi) as (keyof Dati)[]).map(k => <Campo key={k} etichetta={campi[k]} maxLength={k === 'fonte' ? 180 : 10} value={dati[k]}
      keyboardType={k === 'fonte' ? 'default' : 'decimal-pad'} onChangeText={x => { cambia(v => ({...v, [k]: x})); conferma(false); avvisa(''); }} />)}
    {limite || errore ? <Avviso>{errore || limite}</Avviso> : null}
    {lavoro && c ? <>
      <Svg height={220} width="100%" viewBox={'0 0 ' + c.l + ' ' + c.h}>
        {c.pezzi.map((q,i) => <Rect key={i} x={q.x} y={q.y} width={q.w} height={q.h} fill="#b9dddb" />)}
      </Svg>
      <Testo>{c.pezzi.length} pannelli · {c.area.toFixed(3)} m² · vani da {c.luce.toFixed(2)} mm</Testo>
      <Testo selectable>{lavoro.messaggio}</Testo>
      {precedente ? <>
        <Avviso>Le misure sono cambiate. Rigenera disegno, modello e preventivo dopo il salvataggio.</Avviso>
        <Bottone testo="Conferma e salva misure" disabilitato={attesa} onPress={() => salva(nota)} />
      </> : ok ? <>
        <Testo tipo="nota">Lo ZIP include la fonte delle misure, prospetto SVG, STL e 3MF, Word, Excel e una bozza del messaggio. Nessun invio al cliente.</Testo>
        <Bottone testo={'Esporta ZIP v' + p.versione} onPress={() => void esporta()} />
      </> : <Bottone testo="Conferma misure e preventivo" onPress={() => conferma(true)} />}
    </> : null}
    <Bottone testo="Chiudi officina" variante="linea" onPress={() => { apri(false); conferma(false); }} />
  </View>;
}
