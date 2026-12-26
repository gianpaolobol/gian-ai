import Svg, { Path } from 'react-native-svg';
import { colori } from '@/lib/tema';

const forme = {
  menu: 'M4 8h16M4 16h10',
  nuova: 'M12 5v14M5 12h14',
  invia: 'M12 19V5M6 11l6-6 6 6',
  ferma: 'M8 8h8v8H8z',
  microfono: 'M12 3.5a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3',
  chiudi: 'M6 6l12 12M18 6L6 18',
  indietro: 'M15 5l-7 7 7 7',
  impostazioni: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M8 14.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5',
  elimina: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  giu: 'M7 10l5 5 5-5',
  avanti: 'M10 6l6 6-6 6',
  fondo: 'M12 5v14M6 13l6 6 6-6',
  copia: 'M9 9h11v11H9zM5 15H4V4h11v1',
  fatto: 'M5 12.5l4.5 4.5L19 7.5',
  ascolta: 'M4 10v4h3l5 4V6l-5 4H4M15.5 9.5a4 4 0 0 1 0 5M18 7a8 8 0 0 1 0 10',
  rifai: 'M19 12a7 7 0 1 1-2.2-5.1M19 4v4h-4',
  codice: 'M9 7l-5 5 5 5M15 7l5 5-5 5',
  altro: 'M6 12h.01M12 12h.01M18 12h.01',
  memoria: 'M7 4h10v16l-5-4-5 4z',
  allega: 'M19 11.5l-7.4 7.4a4.6 4.6 0 0 1-6.5-6.5l7.8-7.8a3.1 3.1 0 0 1 4.4 4.4l-7.8 7.8a1.5 1.5 0 0 1-2.2-2.2l7-7',
  cerca: 'M11 5a6 6 0 1 0 0 12a6 6 0 1 0 0-12M15.5 15.5L20 20',
};

export function Icona({ nome, colore = colori.testo, misura = 24 }: { nome: keyof typeof forme; colore?: string; misura?: number }) {
  return (
    <Svg width={misura} height={misura} viewBox="0 0 24 24" fill="none" aria-hidden>
      <Path d={forme[nome]} stroke={colore} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
