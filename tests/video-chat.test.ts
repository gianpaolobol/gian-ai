// [Codex] Simulazione del programma locale, nessuna rete.
import { afterEach, expect, it, vi } from 'vitest';
import { domandaVideo, linkVideo, leggiVideo } from '@/lib/video-chat';
const url = 'https://www.youtube.com/watch?v=abcdefghijk';
afterEach(() => vi.unstubAllGlobals());

it.each(['youtu.be/abcdefghijk?si=privato', 'www.youtube.com/watch?v=abcdefghijk&list=privato',
  'm.youtube.com/shorts/abcdefghijk', 'youtube.com/embed/abcdefghijk'])('ripulisce %s', t => {
  expect(linkVideo('Guarda https://' + t + ' adesso')?.url).toBe(url);
});
it.each(['instagram.com/reel/abc/', 'www.tiktok.com/@utente/video/123',
  'x.com/esempio/status/123', 'facebook.com/reel/123', 'facebook.com/utente/videos/123/'])('riconosce %s', t => {
  expect(linkVideo('https://' + t + '?si=privato')?.url).toBe('https://' + t.replace('www.', ''));
});
it.each(['http://youtu.be/abcdefghijk', 'https://youtu.be.evil.example/abcdefghijk',
  'https://localhost/abcdefghijk', 'https://youtu.be@x.com/utente/status/123',
  'https://x.com/../utente/status/123', 'https://facebook.com/share/v/123/',
  'https://youtube.com/playlist?list=abc', url + ' ' + url, url + '&v=abcdefghijk',
  'https://999.999.999.999/watch?v=abcdefghijk'])('ignora %s', t => expect(linkVideo(t)).toBeNull());
it('usa solo il ponte e non trasmette domanda, credenziali o parametri di condivisione', async () => {
  const traccia = 'WEBVTT\n\n00:00.120 --> 00:01.600\nProva 3 < 5 e 9 > 6';
  const f = vi.fn(async () => new Response(traccia, { headers:{'content-type':'text/vtt', 'content-length':String(traccia.length)} }));
  vi.stubGlobal('fetch', f);
  const c = new AbortController();
  expect(await leggiVideo(url, c.signal)).toContain('[0:00.120] Prova 3 < 5 e 9 > 6');
  expect(f).toHaveBeenCalledWith('http://127.0.0.1:47832/sottotitoli', expect.objectContaining({ body:url, credentials:'omit', referrerPolicy:'no-referrer', redirect:'error' }));
  await expect(leggiVideo(url + '&si=abc', c.signal)).rejects.toThrow();
  expect(f).toHaveBeenCalledTimes(1);
});
it.each([url, url + '.', '(' + url + ')', '[' + url + ']', url + '?'])('propone un riepilogo per %s', t => {
  expect(domandaVideo(t, linkVideo(t)!.originale)).toMatch(/^Riassumi il video/);
});
it('mantiene la domanda dopo il link', () => {
  expect(domandaVideo(url + ' È vero?', url)).toBe('È vero?');
});
it.each([502,504])('distingue il recupero interrotto %i da una traccia mancante', async status => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status })));
  await expect(leggiVideo(url, new AbortController().signal)).rejects.toThrow(/recupero/);
});
it.each([422,429,500,200])('nessun ripiego esterno per risposta invalida %i', async status => {
  const f = vi.fn(async () => new Response('errore', { status }));
  vi.stubGlobal('fetch', f);
  await expect(leggiVideo(url, new AbortController().signal)).rejects.toThrow();
  expect(f).toHaveBeenCalledTimes(1);
});
