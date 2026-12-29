import { expect, it } from 'vitest';
import { modalitaDettatura } from '@/lib/sfondo';
it('solo su app abilitata e per la singola dettatura scelta', () => {
  for (const n of [true, false]) for (const a of [true, false]) for (const s of [true, false]) {
    expect(modalitaDettatura(n,a,s)).toEqual({ sfondo: n && a && s, secondi: 600 });
  }
});

import { vi } from 'vitest';
const voce = vi.hoisted(() => ({ invia: vi.fn(), leggi: vi.fn(), riproduci: vi.fn() }));
vi.mock('expo-audio', () => ({ setAudioModeAsync: vi.fn(), createAudioPlayer: voce.riproduci, RecordingPresets: { HIGH_QUALITY: {} } }));
vi.mock('expo-file-system', () => ({}));
vi.mock('expo-speech', () => ({ speak: voce.leggi, stop: vi.fn() }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('@/lib/api', () => ({ chiama: voce.invia }));
import { parla, zitto } from '@/lib/audio';

it('una sintesi arrivata dopo lo stop resta silenziosa', async () => {
  let libera!: (r: Response) => void;
  voce.invia.mockReturnValueOnce(new Promise<Response>(ok => { libera = ok; }));
  const r = parla('Una prova', true);
  await vi.waitFor(() => expect(voce.invia).toHaveBeenCalledOnce());
  zitto(); libera(new Response('audio'));
  await r;
  expect(voce.riproduci).not.toHaveBeenCalled();
  expect(voce.leggi).not.toHaveBeenCalled();
});
it('la voce di sistema riceve la frase completa oltre il limite di sintesi', async () => {
  voce.leggi.mockImplementationOnce((_, o) => o.onDone());
  const testo = 'a'.repeat(1201);
  expect(await parla(testo, true)).toBe('dispositivo');
  expect(voce.leggi).toHaveBeenCalledWith(testo, expect.anything());
});
