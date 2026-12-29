import { afterEach, expect, it, vi } from 'vitest';
import { cambiaIdentita, identita } from '@/lib/identita';
import { preparaFile } from '@/lib/preparaFile';
import { immagine } from '@/mappe/immagine';
import { trovaLuogo } from '@/mappe/luoghi';

vi.mock('@/lib/file', () => import('@/lib/file.web'));
afterEach(() => { cambiaIdentita(null); vi.unstubAllGlobals(); vi.useRealTimers(); });

it.each(['A', 'B', null])('immagine pronta dopo il passaggio da A a %s', async id => {
  cambiaIdentita('A');
  const click = vi.fn(), share = vi.fn();
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('navigator', { canShare: () => true, share });
  vi.stubGlobal('document', { createElement: () => ({ click, remove() {} }), body: { append() {} } });
  let fine!: () => void;
  const attesa = new Promise<void>(ok => { fine = ok; });
  const lavoro = preparaFile(identita(), async () => {
    await attesa;
    return ['mappa-A.jpg', new Uint8Array([42]), 'image/jpeg'];
  });
  cambiaIdentita(id);
  fine();
  if (id === 'A') await lavoro;
  else await expect(lavoro).rejects.toThrow('Accesso cambiato');
  expect(click).toHaveBeenCalledTimes(id === 'A' ? 1 : 0);
  expect(share).not.toHaveBeenCalled();
  vi.runAllTimers();
});

it('il cambio annulla le quattro tessere in corso e non fa partire il gruppo dopo', async () => {
  cambiaIdentita('A');
  const carica = vi.fn(), annulla = vi.fn();
  vi.stubGlobal('Image', class { set src(s: string) { carica(s); } removeAttribute = annulla; });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {} }) }) });
  const lavoro = immagine([{ punto: [44, 11], numero: 1 }], [], 'mappa');
  cambiaIdentita('B');
  await expect(lavoro).rejects.toThrow('Accesso cambiato');
  expect(carica).toHaveBeenCalledTimes(4);
  expect(annulla).toHaveBeenCalledTimes(4);
});

it('annulla la prima ricerca e non passa al secondo servizio', async () => {
  cambiaIdentita('A');
  const invio = vi.fn((_url: string, init: RequestInit) => new Promise((_ok, ko) => {
    init.signal!.addEventListener('abort', () => ko(Error('annullata')));
  }));
  vi.stubGlobal('fetch', invio);
  const lavoro = trovaLuogo('Luogo di prova', '', null, null);
  await vi.waitFor(() => expect(invio).toHaveBeenCalledOnce());
  cambiaIdentita('B');
  await expect(lavoro).rejects.toThrow();
  expect(invio).toHaveBeenCalledOnce();
  expect(invio.mock.calls[0][1].signal?.aborted).toBe(true);
});
