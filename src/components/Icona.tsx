import Svg, { Path } from 'react-native-svg';
import { colori } from '@/lib/tema';

const forme = {
  menu: 'M4 8h16M4 16h10',
  nuova: 'M12 5v14M5 12h14',
  invia: 'M12 19V5M6 11l6-6 6 6',
  ferma: 'M8 8h8v8H8z',
  voce: 'M5 10v4M9 6v12M13 9v6M17 4v16M21 10v4',
  chiudi: 'M6 6l12 12M18 6L6 18',
  indietro: 'M15 5l-7 7 7 7',
  impostazioni: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M8 14.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5',
  elimina: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  giu: 'M7 10l5 5 5-5',
};

export function Icona({ nome, colore = colori.testo, misura = 24 }: { nome: keyof typeof forme; colore?: string; misura?: number }) {
  return (
    <Svg width={misura} height={misura} viewBox="0 0 24 24" fill="none" aria-hidden>
      <Path d={forme[nome]} stroke={colore} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
