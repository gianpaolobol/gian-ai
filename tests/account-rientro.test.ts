// [Codex] Solo provider simulato. Nessuna credenziale o chiamata reale.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cambiaIdentita } from '@/lib/identita';
import { leggiAccount, chiama } from '@/lib/api';
const leggi = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: () => ({auth:{getSession:leggi}}) }));
vi.mock('expo/fetch', () => ({fetch:vi.fn()}));
vi.mock('react-native', () => ({Platform:{OS:'web'}}));
const stato = (id: string | null) => ({data:{session:id ? {user:{id}, access_token:'simulato-'+id} : null}});
const rete = vi.fn(async () => Response.json({permessi:['web']}));
beforeEach(() => {
  cambiaIdentita('B');
  vi.stubGlobal('fetch',rete);
  leggi.mockReset();
  rete.mockClear();
});
afterEach(() => { cambiaIdentita(null); vi.unstubAllGlobals(); });
it('ricontrolla la sessione se al rientro la prima lettura è ancora vuota', async () => {
  leggi.mockResolvedValueOnce(stato(null)).mockResolvedValue(stato('B'));
  expect((await leggiAccount()).permessi).toEqual(['web']);
  expect(leggi).toHaveBeenCalledTimes(2);
  expect(rete).toHaveBeenCalledOnce();
  expect(rete).toHaveBeenCalledWith('/api/account',expect.objectContaining({headers:{authorization:'Bearer simulato-B'}}));
});
it('non rallenta una lettura coerente', async () => {
  leggi.mockResolvedValue(stato('B'));
  await leggiAccount();
  expect(leggi).toHaveBeenCalledOnce();
});
it('non usa la sessione di un altro e non insiste', async () => {
  leggi.mockResolvedValue(stato('A'));
  await expect(leggiAccount()).rejects.toThrow('Accesso cambiato');
  expect(rete).not.toHaveBeenCalled();
});
it('non ripete una scrittura', async () => {
  leggi.mockResolvedValueOnce(stato(null)).mockResolvedValue(stato('B'));
  await expect(chiama('account',{method:'POST'})).rejects.toThrow('Accesso cambiato');
  expect(leggi).toHaveBeenCalledOnce();
  expect(rete).not.toHaveBeenCalled();
});
it('un altro rientro non riattiva la lettura precedente', async () => {
  leggi.mockResolvedValueOnce(stato(null)).mockResolvedValue(stato('B'));
  const r = leggiAccount();
  await Promise.resolve();
  cambiaIdentita(null);
  cambiaIdentita('B');
  await expect(r).rejects.toThrow('Accesso cambiato');
  expect(rete).not.toHaveBeenCalled();
});
it('con sessione ancora assente si ferma dopo il secondo controllo', async () => {
  leggi.mockResolvedValue(stato(null));
  await expect(leggiAccount()).rejects.toThrow('Accesso cambiato');
  expect(leggi).toHaveBeenCalledTimes(2);
  expect(rete).not.toHaveBeenCalled();
});
it('non riprova dopo un errore esplicito', async () => {
  leggi.mockResolvedValueOnce({...stato(null),error: new Error('prova')}).mockResolvedValue(stato('B'));
  await expect(leggiAccount()).rejects.toThrow('Accesso cambiato');
  expect(leggi).toHaveBeenCalledOnce();
  expect(rete).not.toHaveBeenCalled();
});
