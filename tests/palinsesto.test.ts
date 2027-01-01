// [Codex] La fascia oraria è parte della richiesta, anche al secondo turno.
import { expect, it } from 'vitest';
import { verificaSignificato } from '@/server/semantica';
const ora = new Date('2027-01-01T06:00:00Z');
const verifica = (t: string, q = 'Controlla cosa c’è stasera in tv.') => verificaSignificato(q, t, ora);
it.each([
  'Stasera su RAI 1 alle 08:00, su RAI 2 alle 07:05 e Rai 3 alle 08:30.',
  'RAI 1 – 08:00 Cinema\nCanale 5 – 06:09 Serie\nFonti: https://esempio.it/21:30',
  'Rai 2 **07:05** e Rai 3 **10:45**.',
  '21:30 Rai 2 – undefined 2 (episodio 3).',
])('scarta un palinsesto non utilizzabile %s', t => expect(verifica(t)).toBeTruthy());
it.each([
  'RAI 1 – 08:00 Cartoni, alle 21:30 il film.',
  'I programmi sono stati aggiornati alle 08:00.',
  'Ci sono le repliche alle 08:00 e alle 09:00. Non ho trovato gli orari serali.',
  'Il film comincia alle 08:00 PM e termina alle 10:15 PM.',
  'La guida non riporta gli orari serali.',
  'Rai 1 – 21:05. Fonti: undefined',
  'Stasera Rai 1 – 20:30, Rai 2 – 21:10.',
])('preserva palinsesti, avvertenze e riferimenti %s', t => expect(verifica(t)).toBeNull());
it.each(['Programmi TV di stamattina','TV mattina e prima serata','Trascrivi i programmi TV di stasera','Stasera a teatro','TV per bambini alle 07:00'])
('non estende il controllo a %s', q => expect(verifica('08:00 Serie, 09:00 Film.',q)).toBeNull());
it('preserva un limite esplicito della guida', () => expect(verifica('La guida mostra solo il mattino: 07:10 Notizie, 08:15 Cartoni.')).toBeNull());
it('nessun film non è un limite della guida', () => expect(verifica('Stasera: 07:10 Notizie, 08:15 Cartoni. Nessun film in programma.')).toBeTruthy());
it('il rifiuto delle repliche non cambia fascia', () => expect(verifica('07:10 Notizie, 08:15 Cartoni.', 'TV stasera. Non mi interessano le repliche')).toBeTruthy());
