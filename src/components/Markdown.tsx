import * as Clipboard from 'expo-clipboard';
import { Fragment, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { caratteri, colori } from '@/lib/tema';
import { Testo } from './Base';

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' });

function InLinea({ testo }: { testo: string }) {
  return testo.split(/(\*\*[^*]+\*\*|(?<![\w*])\*[^\s*](?:[^*\n]*[^\s*])?\*(?![\w*])|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g).map((p, i) => {
    if (/^\*\*[^*]+\*\*$/.test(p)) return <Text key={i} style={{ fontFamily: caratteri.medio }}>{p.slice(2, -2)}</Text>;
    if (/^\*[^*]+\*$/.test(p)) return <Text key={i} style={{ fontStyle: 'italic' }}>{p.slice(1, -1)}</Text>;
    if (/^`[^`]+`$/.test(p)) return <Testo key={i} style={s.codiceInLinea}>{p.slice(1, -1)}</Testo>;
    const link = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(p);
    if (link) return <Testo key={i} role="link" style={s.link} onPress={() => { Linking.openURL(link[2]).catch(() => {}); }}>{link[1]}</Testo>;
    return <Fragment key={i}>{p}</Fragment>;
  });
}

// Su web ogni ScrollView forza un livello grafico (translateZ). Una risposta
// con molte tabelle e blocchi di codice ne accumulava decine fuori schermo.
function Orizzontale({ children }: { children: ReactNode }) {
  return Platform.OS === 'web'
    ? <div style={{ overflowX: 'auto', flexShrink: 0 }}>{children}</div>
    : <ScrollView horizontal style={{ flexGrow: 0 }}>{children}</ScrollView>;
}

function Codice({ testo }: { testo: string }) {
  const [copiato, setCopiato] = useState(false);
  const copia = async () => { if (await Clipboard.setStringAsync(testo).catch(() => false)) { setCopiato(true); setTimeout(() => setCopiato(false), 1_600); } };
  return (
    <View style={s.blocco}>
      <Pressable role="button" aria-label="Copia il codice" onPress={copia} style={s.copia}><Testo tipo="nota" style={{ fontSize: 13 }}>{copiato ? 'Copiato' : 'Copia'}</Testo></Pressable>
      <Orizzontale><View style={[{ padding: 14, paddingTop: 0 }, Platform.OS === 'web' && ({ width: 'max-content' } as object)]}><Testo selectable style={s.codice}>{testo}</Testo></View></Orizzontale>
    </View>
  );
}

const celle = (r: string) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
function Tabella({ righe }: { righe: string[] }) {
  const [testa, , ...corpo] = righe.map(celle);
  return (
    <Orizzontale>
      <View>{[testa, ...corpo].map((r, i) => (
        <View key={i} role="row" style={s.rigaTabella}>
          {testa.map((_, j) => <Testo key={j} selectable tipo={i ? 'corpo' : 'medio'} style={s.cella}><InLinea testo={r[j] ?? ''} /></Testo>)}
        </View>
      ))}</View>
    </Orizzontale>
  );
}

/** Unisce le righe consecutive di una tabella; tutto il resto resta una riga alla volta. */
function raggruppa(blocco: string): (string | string[])[] {
  const righe = blocco.split(/\n+/).filter((r) => r.trim());
  const esito: (string | string[])[] = [];
  for (let i = 0; i < righe.length; i++) {
    if (righe[i].includes('|') && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(righe[i + 1] ?? '')) {
      let fine = i + 2;
      while (righe[fine]?.includes('|')) fine++;
      esito.push(righe.slice(i, fine));
      i = fine - 1;
    } else esito.push(righe[i]);
  }
  return esito;
}

/** Sottoinsieme di markdown usato dai modelli: titoli, elenchi, tabelle, link, grassetto, codice. */
export function Markdown({ testo }: { testo: string }) {
  const blocco = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || testo.length < 1500 || typeof ResizeObserver === 'undefined'
        || typeof CSS === 'undefined' || !CSS.supports('content-visibility', 'auto')
        || !CSS.supports('contain-intrinsic-block-size', 'auto 1px')) return;
    const nodo = blocco.current as unknown as HTMLElement | null;
    if (!nodo) return;
    const stile = nodo.style;
    const libera = () => {
      stile.contentVisibility = '';
      stile.containIntrinsicBlockSize = '';
      stile.transform = '';
    };
    // Il browser comunica l’altezza dopo il layout. Al cambio di larghezza
    // rendiamo di nuovo il testo prima di memorizzarne la nuova altezza.
    let larghezza = 0;
    const osservatore = new ResizeObserver(([voce]) => {
      const { width, height } = voce.contentRect;
      if (larghezza && larghezza !== width && stile.contentVisibility) {
        libera();
        larghezza = width;
        osservatore.unobserve(nodo);
        osservatore.observe(nodo);
        return;
      }
      larghezza = width;
      if (height <= 1000) { if (stile.contentVisibility) libera(); return; }
      const misura = 'auto ' + height + 'px';
      if (stile.containIntrinsicBlockSize === misura) return;
      stile.containIntrinsicBlockSize = misura;
      stile.contentVisibility = 'auto';
      stile.transform = 'translateZ(0)';
    });
    osservatore.observe(nodo);
    return () => { osservatore.disconnect(); libera(); };
  }, [testo]);
  return (
    <View ref={blocco} style={[{ gap: 12 }, Platform.OS === 'web' && ({ contain: 'layout style' } as object)]}>
      {testo.split(/(```[\s\S]*?(?:```|$))/g).map((blocco, i) => {
        if (blocco.startsWith('```')) {
          return <Codice key={i} testo={blocco.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, '')} />;
        }
        return raggruppa(blocco).map((riga, j) => {
          if (Array.isArray(riga)) return <Tabella key={`${i}-${j}`} righe={riga} />;
          if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(riga)) return <View key={`${i}-${j}`} style={{ height: 1, backgroundColor: colori.bordo }} />;
          const titolo = /^#{1,6}\s+(.*)/.exec(riga);
          if (titolo) return <Testo key={`${i}-${j}`} selectable tipo="medio" style={{ fontSize: 19, lineHeight: 26, marginTop: 8 }}><InLinea testo={titolo[1]} /></Testo>;
          const punto = /^(\s*)([-*•]|\d+[.)])\s+(.*)/.exec(riga);
          if (punto) {
            return (
              <View key={`${i}-${j}`} style={{ flexDirection: 'row', gap: 10, paddingLeft: Math.min(punto[1].length, 6) * 6 }}>
                {/\d/.test(punto[2]) ? <Testo tipo="medio" style={{ color: colori.fucsia, minWidth: 20, lineHeight: 26 }}>{punto[2]}</Testo> : <View aria-hidden style={s.punto} />}
                <Testo selectable style={[s.corpo, { flex: 1 }]}><InLinea testo={punto[3]} /></Testo>
              </View>
            );
          }
          return <Testo key={`${i}-${j}`} selectable style={s.corpo}><InLinea testo={riga} /></Testo>;
        });
      })}
    </View>
  );
}

const s = StyleSheet.create({
  corpo: { fontSize: 17, lineHeight: 26 },
  punto: { width: 6, height: 6, borderRadius: 3, marginTop: 10, marginRight: 4, backgroundColor: colori.fucsia },
  blocco: { backgroundColor: colori.superficie, borderRadius: 12, borderWidth: 1, borderColor: colori.bordo },
  copia: { alignSelf: 'flex-end', minHeight: 40, justifyContent: 'center', paddingHorizontal: 14 },
  link: { color: colori.azzurro, textDecorationLine: 'underline' },
  rigaTabella: { flexDirection: 'row', borderBottomWidth: 1, borderColor: colori.bordo },
  cella: { width: 148, paddingVertical: 9, paddingRight: 14, fontSize: 15, lineHeight: 21 },
  codice: { fontFamily: mono, fontSize: 13.5, lineHeight: 20 },
  codiceInLinea: { fontFamily: mono, fontSize: 14, color: colori.azzurro },
});
