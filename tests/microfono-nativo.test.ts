// [Codex] Registratore nativo simulato, nessun accesso al microfono.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { haParlato } from '@/lib/ascolto';
import { useDettatura } from '@/lib/dettatura';
import { useMicrofono } from '@/lib/microfono';

const audio = vi.hoisted(() => ({
  trascrivi: vi.fn(async () => 'Voce recuperata'), scarta: vi.fn(),
  modo: vi.fn(async (_opzioni: unknown) => {}),
  permesso: vi.fn(async () => ({ granted: true })),
  registratore: {
    uri: 'file:///prova.m4a', isRecording: true, getStatus: () => ({ metering: -62 }),
    prepareToRecordAsync: vi.fn(async () => {}), record: vi.fn(), stop: vi.fn(async () => {}),
  },
}));
vi.mock('react', () => ({ useMemo: (f: () => unknown) => f(), useEffect: () => {}, useCallback: (f: unknown) => f, useRef: (current: unknown) => ({ current }), useState: (v: unknown) => [v, vi.fn()] }));
vi.mock('expo-audio', () => ({
  useAudioRecorder: () => audio.registratore, setAudioModeAsync: audio.modo,
  requestRecordingPermissionsAsync: audio.permesso,
}));
vi.mock('@/lib/audio', () => ({ REGISTRAZIONE: {}, scarta: audio.scarta, trascrivi: audio.trascrivi, zitto: vi.fn() }));
vi.mock('@/lib/api', () => ({ ErroreRete: class extends Error {} }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.stubEnv('EXPO_PUBLIC_DETTATURA_SFONDO', 'accesa');
  audio.registratore.isRecording = true;
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it('non scarta il file se il telefono ha sospeso i campioni durante il parlato', async () => {
  const dettatura = useDettatura(false);
  await dettatura.inizia(undefined, true);
  expect(audio.registratore.record).toHaveBeenCalledWith({ forDuration: 600 });
  await vi.advanceTimersByTimeAsync(800);
  vi.setSystemTime(Date.now() + 30_000);
  await vi.advanceTimersByTimeAsync(200);
  await expect(dettatura.ferma()).rejects.toThrow('Riprova');
  expect(audio.trascrivi).not.toHaveBeenCalled();
  expect(audio.scarta).not.toHaveBeenCalledWith(audio.registratore.uri);
  expect(await dettatura.riprova()).toBe('Voce recuperata');
  expect(audio.trascrivi).toHaveBeenCalledWith(audio.registratore.uri, false);
  expect(audio.scarta).toHaveBeenCalledWith(audio.registratore.uri);
  expect(audio.modo).toHaveBeenLastCalledWith(expect.objectContaining({ allowsBackgroundRecording: false }));
});

it('riconosce ancora il silenzio quando la misura è continua', async () => {
  const mic = useMicrofono();
  await mic.avvia(undefined, true);
  await vi.advanceTimersByTimeAsync(1800);
  expect(haParlato((await mic.ferma()).livelli)).toBe(false);
  await mic.avvia();
  expect(audio.modo).toHaveBeenLastCalledWith(expect.objectContaining({ allowsBackgroundRecording: false }));
  expect(audio.registratore.record).toHaveBeenLastCalledWith(undefined);
  await mic.annulla();
});

it('annullare mentre viene preparato il microfono impedisce di avviarlo', async () => {
  const mic = useMicrofono();
  audio.registratore.prepareToRecordAsync.mockImplementationOnce(() => mic.annulla());
  expect(await mic.avvia(undefined, true)).toBe(false);
  expect(audio.registratore.record).not.toHaveBeenCalled();
  expect(audio.modo).toHaveBeenLastCalledWith(expect.objectContaining({ allowsBackgroundRecording: false }));
});

it('il limite nativo o una telefonata chiudono una sola volta', async () => {
  const mic = useMicrofono(), interrotto = vi.fn();
  await mic.avvia(interrotto, true);
  audio.registratore.isRecording = false;
  await vi.advanceTimersByTimeAsync(3000);
  expect(interrotto).toHaveBeenCalledOnce();
  await mic.ferma();
  expect(vi.getTimerCount()).toBe(0);
});

it('se il timer non riparte prima dello stop, la persona può scartare senza trascrivere', async () => {
  const dettatura = useDettatura(false);
  await dettatura.inizia(undefined, true);
  vi.setSystemTime(Date.now() + 60_000);
  await expect(dettatura.ferma()).rejects.toThrow('Riprova');
  dettatura.annulla();
  expect(await dettatura.riprova()).toBeNull();
  expect(audio.trascrivi).not.toHaveBeenCalled();
  expect(audio.scarta).toHaveBeenCalledWith(audio.registratore.uri);
});

it('la dettatura ordinaria continua a scartare un silenzio misurato', async () => {
  const dettatura = useDettatura(false);
  await dettatura.inizia();
  await vi.advanceTimersByTimeAsync(1200);
  await expect(dettatura.ferma()).rejects.toThrow('Non ho sentito nulla');
  expect(await dettatura.riprova()).toBeNull();
  expect(audio.scarta).toHaveBeenCalledWith(audio.registratore.uri);
  expect(audio.trascrivi).not.toHaveBeenCalled();
});
