import { Fragment } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { caratteri, colori } from '@/lib/tema';
import { Testo } from './Base';

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' });

function InLinea({ testo }: { testo: string }) {
  return testo.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) => {
    if (/^\*\*[^*]+\*\*$/.test(p)) return <Testo key={i} style={{ fontFamily: caratteri.medio }}>{p.slice(2, -2)}</Testo>;
    if (/^`[^`]+`$/.test(p)) return <Testo key={i} style={s.codiceInLinea}>{p.slice(1, -1)}</Testo>;
    return <Fragment key={i}>{p}</Fragment>;
  });
}

/** Sottoinsieme di markdown usato dai modelli: titoli, elenchi, grassetto, codice. */
export function Markdown({ testo }: { testo: string }) {
  return (
    <View style={{ gap: 10 }}>
      {testo.split(/(```[\s\S]*?(?:```|$))/g).map((blocco, i) => {
        if (blocco.startsWith('```')) {
          return (
            <ScrollView key={i} horizontal style={s.blocco} contentContainerStyle={{ padding: 14 }}>
              <Testo selectable style={s.codice}>{blocco.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, '')}</Testo>
            </ScrollView>
          );
        }
        return blocco.split(/\n+/).filter((r) => r.trim()).map((riga, j) => {
          const titolo = /^#{1,6}\s+(.*)/.exec(riga);
          if (titolo) return <Testo key={`${i}-${j}`} selectable tipo="medio" style={{ fontSize: 18, marginTop: 4 }}><InLinea testo={titolo[1]} /></Testo>;
          const punto = /^(\s*)([-*•]|\d+[.)])\s+(.*)/.exec(riga);
          if (punto) {
            return (
              <View key={`${i}-${j}`} style={{ flexDirection: 'row', gap: 10, paddingLeft: Math.min(punto[1].length, 6) * 6 }}>
                <Testo style={{ color: colori.fucsia, minWidth: 14 }}>{/\d/.test(punto[2]) ? punto[2] : '•'}</Testo>
                <Testo selectable style={{ flex: 1 }}><InLinea testo={punto[3]} /></Testo>
              </View>
            );
          }
          return <Testo key={`${i}-${j}`} selectable><InLinea testo={riga} /></Testo>;
        });
      })}
    </View>
  );
}

const s = StyleSheet.create({
  blocco: { backgroundColor: colori.superficie, borderRadius: 12, borderWidth: 1, borderColor: colori.bordo, flexGrow: 0 },
  codice: { fontFamily: mono, fontSize: 13.5, lineHeight: 20 },
  codiceInLinea: { fontFamily: mono, fontSize: 14, color: colori.azzurro },
});
