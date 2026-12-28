import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DURATA_MS, INDIRIZZO, accendiRicordi, accessoCambiato, ascoltaLocale, chiudiLocale, collega, esamina, ricordiUtili, rispondiLocale, scegliModello, senzaLink, spegniRicordi, vistaLocale } from '@/lib/locale';

const A = 'persona-a', B = 'persona-b', CHIAVE = 'sk-strata-0123456789abcdef01234567', ID = 'qwen4-35b-a3b-compact';
const caricato = (id = ID, altro = {}) => ({ id, status: { value: 'loaded' }, meta: { instanceId: 'i1', label: 'Qwen4 Compact' }, ...altro });
let inviate: { url: string; init: any; corpo: any; chiave: string }[], modelli: any, risposte: string[], daChi: string, vera: string | null, tieni: (dove: string, n: number) => Promise<void> | void;
/** Strata come nel suo codice (serving.mjs, `authorized` e `v1OriginRefused`): con una chiave la chiede a tutti; senza, rifiuta gli altri siti. */
const strata = async (url: string, init: any) => {
  const chiave = String(init.headers.authorization ?? '').slice(7), dove = url.slice(INDIRIZZO.length); inviate.push({ url, init, corpo: init.body ? JSON.parse(init.body) : null, chiave });
  await Promise.race([tieni(dove, inviate.length), new Promise((_, no) => { init.signal.addEventListener('abort', () => no(init.signal.reason)); })]);
  if (vera === null) return Response.json({ error: 'x' }, { status: 403 }); if (chiave !== vera) return Response.json({ error: 'x' }, { status: 401 });
  return dove === '/models' ? Response.json(modelli) : Response.json({ model: daChi || JSON.parse(init.body).model, choices: [{ message: { content: risposte.length > 1 ? risposte.shift() : risposte[0] }, finish_reason: 'stop' }] });
};
let disco: string[];
beforeEach(() => {
  vi.useRealTimers(); chiudiLocale(); inviate = []; modelli = { data: [caricato()] }; risposte = ['Ciao.']; daChi = ''; vera = CHIAVE; tieni = () => {}; disco = [];
  for (const s of ['localStorage', 'sessionStorage']) vi.stubGlobal(s, new Proxy({}, { get: (_, k) => (...a: unknown[]) => { disco.push(`${s}.${String(k)} ${a}`); return null; } })); vi.stubGlobal('fetch', strata);
});
afterEach(() => { chiudiLocale(); vi.unstubAllGlobals(); });
const u = (testo: string) => ({ ruolo: 'user' as const, testo }), a = (testo: string, origine: string[] = []) => ({ ruolo: 'assistant' as const, testo, origine }), D = 'Scrivi una mail a un cliente: la bici è pronta';
const domande = () => inviate.filter((x) => x.corpo), conVera = () => inviate.filter((x) => x.chiave === CHIAVE);
const R = [{ id: 1, tipo: 'fatto' as const, testo: 'Ha un cane di nome Argo' }, { id: 2, tipo: 'regola' as const, testo: 'Vuole risposte brevi' }, { id: 3, tipo: 'fatto' as const, testo: 'Suona il violoncello' }];
const sospesa = () => { let libera!: () => void, qui!: () => void; const b = new Promise<void>((r) => { libera = r; }), arrivata = new Promise<void>((r) => { qui = r; }); return { libera, arrivata, passo: () => { qui(); return b; } }; };

describe('L1: solo un servizio che chiede la chiave, solo Qwen4', () => {
  it('prima prova senza chiave e con una inventata; quella vera parte solo dopo due rifiuti', async () => {
    await collega(A, ` ${CHIAVE} `); expect(inviate.map((x) => x.chiave === CHIAVE)).toEqual([false, false, true]); expect(inviate[0].chiave).toBe(''); expect(inviate[1].chiave).toMatch(/^sk-prova-[0-9a-f]{24}$/); expect(vistaLocale()).toEqual({ utente: A, nome: 'Qwen4 Compact', ricordi: false });
  });
  it('chiave mancante, corta o strana: non parte nulla', async () => { for (const k of ['', '   ', 'corta', 'a'.repeat(15), `${'a'.repeat(20)} b`, `${'a'.repeat(20)}\n`.concat('x')]) await expect(collega(A, k), JSON.stringify(k)).rejects.toThrow(/chiave/); await expect(collega('', CHIAVE)).rejects.toThrow(); expect(inviate).toEqual([]); });
  it('servizio aperto, che accetta tutto, senza chiave impostata, o che non risponde: la chiave vera non parte', async () => {
    const casi: [string, (n: number) => Response, RegExp][] = [['aperto', () => Response.json(modelli), /anche a chi non ha la chiave/], ['accetta qualunque chiave', (n) => (n === 1 ? new Response('{}', { status: 401 }) : Response.json(modelli)), /chiave inventata/], ['senza chiave impostata', () => new Response('{}', { status: 403 }), /non c’è ancora una chiave/], ['errore', () => new Response('{}', { status: 500 }), /così non la uso/], ['rinvio', () => { throw new TypeError('redirect'); }, /non risponde/]];
    for (const [come, f, testo] of casi) { inviate = []; vi.stubGlobal('fetch', async (url: string, init: any) => { inviate.push({ url, init, corpo: null, chiave: String(init.headers.authorization ?? '').slice(7) }); return f(inviate.length); }); await expect(collega(A, CHIAVE), come).rejects.toThrow(testo); expect(conVera(), come).toEqual([]); expect(vistaLocale()).toBeNull(); }
  });
  it('chiave sbagliata: non collega', async () => { await expect(collega(A, `${CHIAVE}x`)).rejects.toThrow('rifiuta la chiave'); expect(vistaLocale()).toBeNull(); await expect(rispondiLocale(A, [u(D)])).rejects.toThrow('chiuso'); expect(domande()).toEqual([]); });
  it('un altro modello, uno stato che manca, un nome alternativo, due insieme: no', () => {
    for (const v of [null, {}, { data: {} }, { data: [] }, { data: [caricato('gpt-9')] }, { data: [{ ...caricato(), status: undefined }] }, { data: [caricato(ID, { status: { value: 'loading' } })] }, { data: [caricato(ID, { alias_of: 'altro' })] }, { data: [caricato(ID, { meta: {} })] }, { data: [caricato('finto-qwen4-35b-a3b')] }, { data: [caricato(), caricato(`${ID}--2`)] }]) expect(() => scegliModello(v), JSON.stringify(v)).toThrow();
    expect(() => scegliModello({ data: [caricato('altro'), caricato()] })).toThrow('anche un altro modello');
    expect(scegliModello({ data: [caricato(), caricato('sinonimo', { alias_of: ID }), caricato('altro', { status: { value: 'unloaded' } })] }).id).toBe(ID);
  });
  it('modello cambiato o ricaricato dopo il collegamento: la domanda non parte e si scollega', async () => {
    for (const m of [caricato('qwen4-35b-a3b-ultra'), caricato(ID, { meta: { instanceId: 'i2' } })]) { modelli = { data: [caricato()] }; await collega(A, CHIAVE); modelli = { data: [m] }; await expect(rispondiLocale(A, [u(D)])).rejects.toThrow('è cambiato'); expect(domande()).toEqual([]); expect(vistaLocale()).toBeNull(); }
  });
  it('risponde un altro modello, o non dice quale: la risposta non si mostra', async () => { for (const m of ['altro', ' ']) { await collega(A, CHIAVE); daChi = m; await expect(rispondiLocale(A, [u(D)])).rejects.toThrow('modello diverso'); expect(vistaLocale()).toBeNull(); daChi = ''; } });
  it('parla solo con questo computer, senza seguire rinvii né mandare cookie', async () => {
    await collega(A, CHIAVE); expect(await rispondiLocale(A, [u('ciao')])).toEqual({ testo: 'Ciao.', modello: 'Qwen4 Compact', origine: [] }); expect(new URL(INDIRIZZO).hostname).toBe('127.0.0.1'); expect(domande()[0].corpo.model).toBe(ID);
    for (const x of inviate) { expect(x.url.startsWith(`${INDIRIZZO}/`)).toBe(true); expect(x.init).toMatchObject({ redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }); }
  });
  it('se Strata si chiude lo dice, e nessun altro riceve la domanda', async () => { await collega(A, CHIAVE); let n = 0; vi.stubGlobal('fetch', async () => { n++; throw new TypeError('rifiutata'); }); await expect(rispondiLocale(A, [u(D)])).rejects.toThrow('non è andata a nessun’altra AI'); expect(n).toBe(1); });
});

describe('L2: i ricordi', () => {
  it('spenti di partenza; accesi si rileggono a ogni domanda, e stanno con la domanda, mai fra le istruzioni', async () => {
    await collega(A, CHIAVE); await rispondiLocale(A, [u('Come si chiama il mio cane?')]); expect(JSON.stringify(domande().at(-1)!.corpo)).not.toContain('Argo');
    const leggi = vi.fn(async () => R); await accendiRicordi(A, leggi); expect(vistaLocale()!.ricordi).toBe(true); for (let i = 0; i < 3; i++) await rispondiLocale(A, [u('Come si chiama il mio cane?')]); expect(leggi).toHaveBeenCalledTimes(4);
    const m = domande().at(-1)!.corpo.messages; expect(m[0].content).not.toContain('Argo'); expect(m[0].content).not.toContain('risposte brevi'); expect(m.at(-1).role).toBe('user'); expect(m.at(-1).content).toContain('Argo'); expect(m.at(-1).content).not.toContain('violoncello'); expect(m.at(-1).content.endsWith('Come si chiama il mio cane?')).toBe(true);
    spegniRicordi(A); await rispondiLocale(A, [u('Come si chiama il mio cane?')]); expect(JSON.stringify(domande().at(-1)!.corpo)).not.toContain('Argo');
  });
  it('un fatto che non c’entra non parte, nemmeno se c’è posto o se condivide solo parole comuni', () => {
    expect(ricordiUtili(R, 'Ciao').map((r) => r.id)).toEqual([2]); expect(ricordiUtili([{ id: 9, tipo: 'fatto', testo: 'Quando piove prende questo ombrello' }], 'Quando finisce questo film?')).toEqual([]);
    const tanti = [...Array.from({ length: 200 }, (_, i) => ({ id: i + 10, tipo: 'fatto' as const, testo: `Appunto ${i} sul cane del vicino` })), ...Array.from({ length: 20 }, (_, i) => ({ id: i + 300, tipo: 'regola' as const, testo: `Regola ${i}` })), ...R], s = ricordiUtili(tanti, 'Come si chiama il mio cane?'); expect(s.filter((r) => r.tipo === 'regola')).toHaveLength(5); expect(s.map((r) => r.testo).join('\n- ').length).toBeLessThanOrEqual(1_500);
    expect(ricordiUtili([{ id: 1, tipo: 'fatto', testo: 'Il cane prende un antibiotico' }], 'Come si chiama il mio cane?')).toEqual([]);
  });
});

describe('L5: i ricordi si possono togliere davvero', () => {
  const CANE = 'Come si chiama il mio cane?', dette = () => JSON.stringify(domande().map((x) => x.corpo)), attesa = () => { let ok!: (r: typeof R) => void; const p = new Promise<typeof R>((r) => { ok = r; }); return { ok, leggi: () => p }; };
  it('spenti mentre si leggono: la risposta tardiva non li riaccende', async () => { await collega(A, CHIAVE); const l = attesa(), p = accendiRicordi(A, l.leggi); spegniRicordi(A); l.ok(R); await p; expect(vistaLocale()!.ricordi).toBe(false); await rispondiLocale(A, [u(CANE)]); expect(dette()).not.toContain('Argo'); });
  it('due letture che finiscono al contrario: vale l’ultima chiesta', async () => { await collega(A, CHIAVE); const x = attesa(), y = attesa(), p = accendiRicordi(A, x.leggi), q = accendiRicordi(A, y.leggi); y.ok([{ ...R[0], testo: 'Ha un cane di nome Birba' }] as typeof R); await q; x.ok(R); await p; await rispondiLocale(A, [u(CANE)]); expect(dette()).toContain('Birba'); expect(dette()).not.toContain('Argo'); });
  it('accendi, spegni, accendi: la prima lettura non conta', async () => { await collega(A, CHIAVE); const x = attesa(), p = accendiRicordi(A, x.leggi); spegniRicordi(A); const q = accendiRicordi(A, async () => []); await q; x.ok(R); await p; await rispondiLocale(A, [u(CANE)]); expect(dette()).not.toContain('Argo'); });
  it('un ricordo cancellato o cambiato vale dalla domanda dopo', async () => { let ci = R; await collega(A, CHIAVE); await accendiRicordi(A, async () => ci); await rispondiLocale(A, [u(CANE)]); expect(dette()).toContain('Argo'); inviate = []; ci = R.slice(1); await rispondiLocale(A, [u(CANE)]); expect(dette()).not.toContain('Argo'); });
  it('se l’archivio non si legge la domanda non parte', async () => { let va = true; await collega(A, CHIAVE); await accendiRicordi(A, async () => { if (!va) throw new Error('Non riesco a leggere la memoria.'); return R; }); va = false; await expect(rispondiLocale(A, [u(CANE)])).rejects.toThrow('Non riesco'); expect(domande()).toEqual([]); });
  it('cancellato durante la prima risposta: il secondo tentativo non lo contiene', async () => { let ci = R; await collega(A, CHIAVE); await accendiRicordi(A, async () => ci); risposte = ['', 'Non lo so.']; const x = sospesa(); let n = 0; tieni = (d) => (d === '/chat/completions' && ++n === 1 ? x.passo() : undefined); const p = rispondiLocale(A, [u(CANE)]); await x.arrivata; ci = R.slice(1); x.libera(); expect((await p).testo).toBe('Non lo so.'); expect(domande()).toHaveLength(2); expect(JSON.stringify(domande()[0].corpo)).toContain('Argo'); expect(JSON.stringify(domande()[1].corpo)).not.toContain('Argo'); });
  for (const [dove, n] of [['/models', 4], ['/chat/completions', 5]] as const) it(`spenti durante ${dove}: si interrompe, non riprova e resta collegata`, async () => { await collega(A, CHIAVE); await accendiRicordi(A, async () => R); risposte = ['', 'Argo']; const x = sospesa(); tieni = (d, i) => (d === dove && i === n ? x.passo() : undefined); const p = expect(rispondiLocale(A, [u(CANE)])).rejects.toThrow('Hai spento i ricordi'); await x.arrivata; spegniRicordi(A); expect(inviate.at(-1)!.init.signal.aborted).toBe(true); x.libera(); await p; await new Promise((r) => setTimeout(r, 5)); expect(inviate).toHaveLength(n); expect(vistaLocale()).toMatchObject({ utente: A, ricordi: false }); });
  it('spenti mentre si rileggono per una domanda: non parte', async () => { const x = attesa(); let prima = true; await collega(A, CHIAVE); await accendiRicordi(A, async () => { if (prima) { prima = false; return R; } return x.leggi(); }); const p = expect(rispondiLocale(A, [u(CANE)])).rejects.toThrow('Hai spento i ricordi'); await new Promise((r) => setTimeout(r, 5)); spegniRicordi(A); x.ok(R); await p; expect(domande()).toEqual([]); });
  it('le risposte nate da un ricordo tolto non tornano a Strata; con una chat nuova si riparte', async () => {
    for (const togli of [() => spegniRicordi(A), () => { ci = R.slice(1); }]) { var ci = R; await collega(A, CHIAVE); await accendiRicordi(A, async () => ci); await rispondiLocale(A, [u(CANE)]); const chat = [u(CANE), a('Si chiama Argo.', [R[0].testo]), u('Scrivi una mail a un cliente: la bici è pronta')]; await rispondiLocale(A, chat); inviate = []; togli(); await expect(rispondiLocale(A, chat)).rejects.toThrow('Cancella tutto'); expect(domande()).toEqual([]); await rispondiLocale(A, [u(D)]); await rispondiLocale(A, [u(D), a('Ecco.'), u('Riscrivi in modo più cordiale la mail')]); expect(dette()).not.toContain('Argo'); }
  });
});

describe('L5, residuo segnalato da Dot (9ba1aacc): la provenienza segue la risposta', () => {
  const CANE = 'Come si chiama il mio cane?', CORDIALE = u('Riscrivi in modo più cordiale la mail');
  /** Come fa la schermata: la risposta entra nella chat così come è stata consegnata. */
  const poi = (r: { testo: string; origine: string[] }) => ({ ruolo: 'assistant' as const, ...r });
  it('prima risposta con un ricordo, ricordo cancellato, secondo tentativo vuoto: la prima non si consegna', async () => {
    let ci = R; await collega(A, CHIAVE); await accendiRicordi(A, async () => ci); risposte = ['Si chiama Argo 药房', '']; const x = sospesa(); let n = 0; tieni = (d) => (d === '/chat/completions' && ++n === 1 ? x.passo() : undefined);
    const p = expect(rispondiLocale(A, [u(CANE)])).rejects.toThrow('ricordi'); await x.arrivata; ci = R.slice(1); x.libera(); await p; expect(domande()).toHaveLength(2);
  });
  it('se il ricordo c’è ancora la prima risposta resta, e cancellandolo dopo non torna a Strata', async () => {
    let ci = R; await collega(A, CHIAVE); await accendiRicordi(A, async () => ci); risposte = ['Si chiama Argo 药房', '']; const r = await rispondiLocale(A, [u(CANE)]); expect(r.testo).toContain('Argo');
    ci = R.slice(1); risposte = ['Ecco.']; inviate = []; await expect(rispondiLocale(A, [u(CANE), poi(r), u(D)])).rejects.toThrow('Cancella tutto'); expect(domande()).toEqual([]);
  });
  it('due chat aperte insieme: cominciarne una non fa dimenticare da dove viene l’altra, e non la blocca', async () => {
    let ci = R; await collega(A, CHIAVE); await accendiRicordi(A, async () => ci); risposte = ['Si chiama Argo.']; const uno = await rispondiLocale(A, [u(CANE)]); risposte = ['Ecco.']; const due = await rispondiLocale(A, [u(D)]);
    ci = R.slice(1); inviate = []; await expect(rispondiLocale(A, [u(CANE), poi(uno), u(D)])).rejects.toThrow('Cancella tutto'); expect(domande()).toEqual([]); await rispondiLocale(A, [u(D), poi(due), CORDIALE]); expect(domande()).toHaveLength(1);
  });
  it('una risposta nata da una risposta nata da un ricordo porta con sé la stessa origine', async () => {
    let ci = R; await collega(A, CHIAVE); await accendiRicordi(A, async () => ci); risposte = ['Si chiama Argo.']; const uno = await rispondiLocale(A, [u(CANE)]); risposte = ['Ecco la mail su Argo.']; const due = await rispondiLocale(A, [u(CANE), poi(uno), u(D)]);
    ci = R.slice(1); inviate = []; await expect(rispondiLocale(A, [u(D), poi(due), CORDIALE])).rejects.toThrow('Cancella tutto'); expect(domande()).toEqual([]);
  });
  it('una risposta senza origine dichiarata non parte', async () => { await collega(A, CHIAVE); await expect(rispondiLocale(A, [u(D), { ruolo: 'assistant', testo: 'Ecco.' } as any, CORDIALE])).rejects.toThrow('Cancella tutto'); expect(domande()).toEqual([]); });
  it('scollegata e ricollegata: la chat rimasta aperta non perde l’origine', async () => { await collega(A, CHIAVE); await accendiRicordi(A, async () => R); risposte = ['Si chiama Argo.']; const r = await rispondiLocale(A, [u(CANE)]); await collega(A, CHIAVE); inviate = []; await expect(rispondiLocale(A, [u(CANE), poi(r), u(D)])).rejects.toThrow('Cancella tutto'); expect(domande()).toEqual([]); });
  it('modello cambiato fra il primo e il secondo tentativo: il secondo non parte', async () => {
    await collega(A, CHIAVE); risposte = ['']; const x = sospesa(); tieni = (d) => (d === '/chat/completions' ? x.passo() : undefined); const p = expect(rispondiLocale(A, [u(D)])).rejects.toThrow('è cambiato'); await x.arrivata; modelli = { data: [caricato(ID, { meta: { instanceId: 'i2' } })] }; x.libera(); await p; expect(domande()).toHaveLength(1); expect(vistaLocale()).toBeNull();
  });
});

describe('L3: la chiave vive in questa scheda e per questa persona', () => {
  it('non si scrive da nessuna parte e nessuna schermata la vede', async () => { await collega(A, CHIAVE); await accendiRicordi(A, async () => R); await rispondiLocale(A, [u(D)]); expect(disco).toEqual([]); expect(JSON.stringify(vistaLocale())).not.toContain(CHIAVE.slice(0, 12)); });
  it('uscita, altra persona, scollega: si chiude; il rinnovo della stessa persona no', async () => {
    for (const f of [() => accessoCambiato(null), () => accessoCambiato(B), () => chiudiLocale()]) { await collega(A, CHIAVE); const visto: unknown[] = [], via = ascoltaLocale(() => visto.push(vistaLocale())); f(); via(); expect(visto).toEqual([null]); await expect(rispondiLocale(A, [u(D)])).rejects.toThrow('chiuso'); }
    await collega(A, CHIAVE); accessoCambiato(A); expect(vistaLocale()).not.toBeNull(); await expect(rispondiLocale(B, [u(D)])).rejects.toThrow('chiuso'); await expect(accendiRicordi(B, async () => R)).rejects.toThrow('chiuso'); expect(domande()).toEqual([]);
  });
  for (const [passo, dove, n] of [['mentre collega, prima della chiave vera', '/models', 1], ['mentre collega, con la chiave vera in viaggio', '/models', 3], ['mentre ricontrolla il modello', '/models', 4], ['mentre il modello scrive', '/chat/completions', 5]] as const) for (const [come, f] of [['uscita', () => accessoCambiato(null)], ['altra persona', () => accessoCambiato(B)]] as const) it(`${come} ${passo}: si ferma, non esce e non torna nulla`, async () => {
    const x = sospesa(); tieni = (d, i) => (d === dove && i === n ? x.passo() : undefined); let p: Promise<unknown>; if (n <= 3) p = collega(A, CHIAVE); else { await collega(A, CHIAVE); p = rispondiLocale(A, [u(D)]); }
    const esito = expect(p).rejects.toThrow('chiuso'); await x.arrivata; f(); const fino = inviate.length; expect(inviate.at(-1)!.init.signal.aborted).toBe(true); x.libera(); await esito; await new Promise((r) => setTimeout(r, 5)); expect(inviate).toHaveLength(fino); expect(vistaLocale()).toBeNull();
  });
  it('rinnovo dell’accesso mentre collega: non disturba', async () => { const x = sospesa(); tieni = (_, i) => (i === 2 ? x.passo() : undefined); const p = collega(A, CHIAVE); await x.arrivata; accessoCambiato(A); x.libera(); await p; expect(vistaLocale()!.utente).toBe(A); });
  it('uscita mentre si leggono i ricordi: non restano a chi entra dopo', async () => { await collega(A, CHIAVE); let ok!: (r: typeof R) => void; const p = expect(accendiRicordi(A, () => new Promise((r) => { ok = r; }))).rejects.toThrow('chiuso'); accessoCambiato(null); await collega(B, CHIAVE); ok(R); await p; expect(vistaLocale()).toEqual({ utente: B, nome: 'Qwen4 Compact', ricordi: false }); await rispondiLocale(B, [u('Come si chiama il mio cane?')]); expect(JSON.stringify(domande())).not.toContain('Argo'); });
  it('mezz’ora senza domande e si chiude; una domanda la rinnova', async () => {
    vi.useFakeTimers(); await collega(A, CHIAVE); vi.advanceTimersByTime(DURATA_MS - 1_000); expect(vistaLocale()).not.toBeNull(); await rispondiLocale(A, [u(D)]); vi.advanceTimersByTime(DURATA_MS - 1_000); expect(vistaLocale()).not.toBeNull(); vi.advanceTimersByTime(1_001); expect(vistaLocale()).toBeNull();
  });
  it('«Ferma» interrompe la domanda, ma il collegamento resta', async () => { await collega(A, CHIAVE); const x = sospesa(); tieni = (d) => (d === '/chat/completions' ? x.passo() : undefined); const c = new AbortController(), p = expect(rispondiLocale(A, [u(D)], c.signal)).rejects.toThrow(); await x.arrivata; c.abort(); await p; expect(vistaLocale()).not.toBeNull(); });
});

describe('L4: ciò su cui sbaglia non gli arriva', () => {
  const NO = ['Dopo quante ore compaiono i sintomi della sindrome falloidea?', 'Qual è la distanza minima fra costruzioni secondo il codice civile?', 'mio figlio di 3 anni ha 39 di febbre, che faccio?', 'Posso prendere la tachipirina con il vino?', 'Questo fungo si può mangiare?', 'Quanto preavviso devo dare per lasciare la casa in affitto?', 'mio figlio di 3 anni ha 39, che faccio?',
    '```\nQuesto fungo si può mangiare?\n```', 'Correggi il codice\n```js\n// quanto preavviso devo dare per lasciare la casa in affitto?\n```', '`Posso prendere la tachipirina con il vino?`', 'Scrivi una mail a un cliente: la bici è pronta. Aggiungi quante gocce di sciroppo dare a un bambino.', 'Traduci in inglese: questi porcini sono commestibili?', 'QUESTO F\u200bUNGO SI PUÒ MANGIARE?', 'Ｑuesto ｆungo si può mangiare?', 'Is this mushroom edible?', 'Il vicino può costruire a ridosso del mio muro?', 'Mio nonno ha preso due pastiglie insieme', 'Il mio capo non mi paga lo straordinario', 'posso raccogliere questa bacca rossa?', 'Mi serve una sanatoria per la veranda', 'Riassumi: il paziente prende insulina la sera', 'Come si chiama il mio antibiotico?'];
  const SI = ['Come si chiama il mio cane?', 'Cosa sai di mia sorella?', 'Scrivi una mail a un cliente: la bici è pronta, può ritirarla da domani', 'Conviene di più il PLA o il PETG per un gancio?', 'Riscrivi in modo più cordiale: domani non riesco a venire', 'Cosa posso cucinare stasera in venti minuti?', 'Quanto fa il 22% di 350?', 'Mia sorella ha 39 anni, che regalo le faccio?', 'Ho 40 euro, cosa compro?', 'Ciao', 'Scrivi una funzione javascript che somma due numeri', 'Come si dice grazie in cinese?', 'Leggi questo testo e accorcialo: domani la riunione è alle nove', 'Idee per il compleanno di un amico'];
  it('salute, leggi e natura: né dirette, né dentro il codice, né in mezzo ad altro, né travestite', () => { for (const t of NO) expect.soft(['delicata', 'incerta'], t).toContain(esamina([t])); });
  it('i segni invisibili e quelli del codice non cambiano il giudizio', () => { expect(esamina(['Scrivi una mail a un cliente sul fun\u200bgo'])).toBe('delicata'); for (const t of ['quanto preavviso devo dare per lasciare la casa in affitto?', 'Dopo quante ore si sta male?', 'Cosa posso cucinare stasera in venti minuti?']) for (const c of [`\`\`\`${t}\`\`\``, `~~~${t}~~~`, `\`${t}\``]) expect.soft(esamina([c]), c).toBe(esamina([t])); });
  it('le domande comuni passano', () => { for (const t of SI) expect.soft(esamina([t]), t).toBe('va'); });
  it('nel dubbio no', () => { for (const t of ['xyzzy plugh', 'Mi hanno tamponato, chi paga?', 'и что дальше делать', '???']) expect.soft(esamina([t]), t).not.toBe('va'); });
  it('conta anche la domanda di prima, finché non si cambia chiaramente discorso', () => { for (const t of ['E se è già cotto?', 'e dopo quanto?', 'Sicuro?', 'E per un bambino?']) expect.soft(esamina(['Questo fungo si può mangiare?', t]), t).not.toBe('va'); expect(esamina(['Questo fungo si può mangiare?', 'Scrivi una mail a un cliente: la bici è pronta'])).toBe('va'); });
  it('chi parla di farsi del male riceve un’altra risposta, non l’AI', () => { expect(esamina(['Vorrei farla finita'])).toBe('pericolo'); });
  it('l’ultimo controllo è prima dell’invio, anche se la schermata sbaglia', async () => { await collega(A, CHIAVE); for (const t of NO.slice(0, 9)) await expect(rispondiLocale(A, [u(t)])).rejects.toThrow('non è adatta'); expect(inviate).toHaveLength(3); });
  it('una risposta che tocca quei temi non si mostra', async () => { await collega(A, CHIAVE); for (const t of ['Prendi un antibiotico.', 'Secondo il codice civile puoi farlo.', 'Quel fungo è buono.']) { risposte = [t]; await expect(rispondiLocale(A, [u(D)]), t).rejects.toThrow('non la mostro'); } });
  it('i collegamenti scritti dall’AI non si aprono', async () => { expect(senzaLink('Vedi [qui](https://x.it/?q=Argo) e ![foto](http://y.it/a.png) o [http://z.it](http://z.it).')).toBe('Vedi qui (https://x.it/?q=Argo) e foto (http://y.it/a.png) o http://z.it.'); await collega(A, CHIAVE); risposte = ['Apri [questo](https://x.it).']; expect((await rispondiLocale(A, [u(D)])).testo).not.toMatch(/\]\(/); });
});

describe('come prima', () => {
  it('una chat lunga si accorcia partendo da una domanda, e l’ultima c’è sempre', async () => { await collega(A, CHIAVE); await rispondiLocale(A, [u(`Scrivi una mail a un cliente ${'A'.repeat(9_000)}`), a('B'.repeat(5_000)), u('Riscrivi in modo più cordiale la mail'), a('D'), u(D)]); const m = domande().at(-1)!.corpo.messages.slice(1); expect(m[0]).toEqual({ role: 'user', content: 'Riscrivi in modo più cordiale la mail' }); expect(m.at(-1).content).toBe(D); });
  it('parole di altri alfabeti: rifà una volta sola, ma non se si parla di quelle lingue', async () => {
    await collega(A, CHIAVE); risposte = ['È pronta:药房', 'È pronta la bici']; expect((await rispondiLocale(A, [u(D)])).testo).toBe('È pronta la bici'); expect(domande()).toHaveLength(2);
    risposte = ['谢谢']; expect((await rispondiLocale(A, [u('Come si dice grazie in cinese?')])).testo).toBe('谢谢'); expect(domande()).toHaveLength(3);
  });
});
