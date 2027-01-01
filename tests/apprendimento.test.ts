import { describe, expect, it } from 'vitest';
import { contrassegna, difetto, giudicabile, leggiGiudizio, ordinaImparando, quantoGiudicare, stima, verifica, type Classifica } from '@/server/apprendimento';
import { ARGOMENTI, type Argomento } from '@/server/argomenti';
import { MODELLI } from '@/server/modelli';

const seme = (n: number) => () => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const IA = [...new Set(MODELLI.map((m) => m.etichetta))];
const registra = (c: Classifica, argomento: string, ia: string, voto: number, peso: number) => { for (const a of [argomento, '*']) { let r = c.find((p) => p.argomento === a && p.ia === ia); if (!r) c.push(r = { argomento: a, ia, peso: 0, somma: 0 }); r.peso += peso; r.somma += voto * peso; } };

describe('impara davvero (simulazione)', () => {
  const ARG = Object.keys(ARGOMENTI) as Argomento[];
  /** Mondo inventato: ogni AI ha una bravura nascosta diversa per argomento. Il giudice sbaglia spesso ed è severo. */
  const prova = (s: number, turni: number, impara: boolean, rumore = 0.25) => {
    const caso = seme(s), vera = new Map<string, number>(), c: Classifica = [];
    for (const a of ARG) for (const i of IA) vera.set(a + i, 0.35 + 0.6 * caso());
    const perse: number[] = [];
    for (let t = 0; t < turni; t++) {
      const a = ARG[Math.floor(caso() * 5)], scelta = ordinaImparando(MODELLI, { argomento: a, delicato: false, classifica: impara ? c : [] }, { caso })[0].etichetta;
      const q = vera.get(a + scelta)!; perse.push(Math.max(...IA.map((i) => vera.get(a + i)!)) - q);
      if (caso() < quantoGiudicare(c.find((p) => p.argomento === a && p.ia === scelta)?.peso ?? 0)) registra(c, a, scelta, Math.min(1, Math.max(0, q - 0.05 + (caso() - 0.5) * 2 * rumore)), 1);
    }
    const media = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
    return { inizio: media(perse.slice(0, turni / 5)), fine: media(perse.slice(-turni / 5)) };
  };
  it('con 600 domande perde molto meno di chi non impara, anche con un giudice impreciso', () => {
    const n = 40, m = (f: (s: number) => number) => Array.from({ length: n }, (_, i) => f(i + 1)).reduce((a, b) => a + b, 0) / n;
    const con = m((s) => prova(s, 600, true).fine), inizio = m((s) => prova(s, 600, true).inizio), senza = m((s) => prova(s, 600, false).fine);
    console.log(`distanza dalla migliore AI: senza imparare ${senza.toFixed(3)}, primi 120 ${inizio.toFixed(3)}, ultimi 120 ${con.toFixed(3)}`);
    expect(con).toBeLessThan(senza * 0.6); expect(con).toBeLessThan(inizio);
  });
});

describe('scelta', () => {
  const x = (argomento: Argomento, classifica: Classifica = [], delicato = false) => ({ argomento, delicato, classifica });
  it('senza esperienza parte dalle attitudini e tiene le riserve in fondo', () => {
    for (let s = 0; s < 50; s++) { const o = ordinaImparando(MODELLI, x('codice'), { caso: seme(s) }); expect(['GPT-OSS 120B', 'Qwen 3.8 27B']).toContain(o[0].etichetta); expect(o).toHaveLength(MODELLI.length); }
  });
  it('sugli argomenti delicati non fa esperimenti', () => {
    const c: Classifica = []; for (let i = 0; i < 12; i++) { registra(c, 'salute', 'GPT-OSS 120B', 0.9, 1); registra(c, 'salute', 'Qwen 3.8 27B', 0.85, 1); }
    expect(new Set(Array.from({ length: 60 }, (_, s) => ordinaImparando(MODELLI, x('salute', c, true), { caso: seme(s) })[0].etichetta))).toEqual(new Set(['GPT-OSS 120B']));
  });
  it('chi va male non viene più provato per primo, nemmeno per caso', () => {
    const c: Classifica = []; for (let i = 0; i < 15; i++) { registra(c, 'codice', 'Qwen 3.8 27B', 0.2, 1); registra(c, 'codice', 'GPT-OSS 120B', 0.85, 1); }
    for (let s = 0; s < 100; s++) expect(ordinaImparando(MODELLI, x('codice', c), { caso: seme(s) })[0].etichetta).toBe('GPT-OSS 120B');
  });
  it('la scelta dell’utente vince sempre e la stessa AI altrove è la prima riserva', () => {
    expect(ordinaImparando(MODELLI, x('codice'), { scelto: 'cloudflare-20b' }).slice(0, 2).map((m) => m.id)).toEqual(['cloudflare-20b', 'groq-20b']);
  });
  it('un voto solo non ribalta la stima e quelli di altri argomenti aiutano poco', () => {
    const m = MODELLI[0], c: Classifica = []; const prima = stima(m, 'codice', c).media; registra(c, 'codice', m.etichetta, 0, 1); expect(stima(m, 'codice', c).media).toBeGreaterThan(prima - 0.15);
    const d: Classifica = []; for (let i = 0; i < 100; i++) registra(d, 'salute', m.etichetta, 0, 1); expect(stima(m, 'codice', d).media).toBeGreaterThan(0.3); expect(stima(m, 'codice', d).media).toBeLessThan(prima);
  });
});

describe('controlli', () => {
  it('trova i difetti certi', () => {
    expect(difetto('ciao', ' ')).toBe('vuota'); expect(difetto('Come si fa?', 'Prima di tut', 'length')).toBe('troncata'); expect(difetto('x', '<think>uhm')).toBe('segni interni');
    expect(difetto('Come si pulisce la stampante e che cosa serve?', 'You have to clean the nozzle and the bed with the right tools for this job. '.repeat(4))).toBe('lingua sbagliata');
    expect(difetto('elenco', 'Questa è sempre la stessa frase ripetuta. '.repeat(9))).toBe('ripetuta');
  });
  it('non scarta le buone', () => {
    for (const [d, r] of [['Quanto fa 2+2?', '4'], ['Come si dice ciao in inglese? Dimmi anche una frase', 'Hello. For example: this is what you say when you meet the people that you know and like. '.repeat(3)], ['scrivi il codice per la somma', '```js\nfor (const a of the) { is, are, you, for }\n```\nEcco la somma.'], ['Fammi un elenco', '- uno\n- due\n- tre']]) expect(difetto(d, r, 'stop'), d).toBeNull();
  });
  it('giudica solo ciò che si capisce da sé', () => {
    const r = 'Una risposta abbastanza lunga.';
    expect(giudicabile('Chi era Palladio?', r, true)).toBe(true); expect(giudicabile('E a Modena?', r, false)).toBe(false); expect(giudicabile('Riscrivi quello che hai detto prima in modo più semplice e chiaro', r, false)).toBe(false); expect(giudicabile('Quali documenti servono per vendere una casa a Bologna nel 2026?', r, false)).toBe(true);
    expect(quantoGiudicare(0)).toBe(1); expect(quantoGiudicare(500)).toBe(0.1);
  });
  it('legge il voto e rifiuta il resto', () => {
    expect(leggiGiudizio('```json\n{"voto": 7, "argomento": "codice"}```')).toEqual({ voto: 0.7, argomento: 'codice' }); expect(leggiGiudizio('{"voto": 8, "argomento": "boh"}')).toEqual({ voto: 0.8, argomento: null });
    for (const t of ['', 'ottima', '{"voto": 55}', '{"voto": -1}']) expect(leggiGiudizio(t), t).toBeNull();
  });
  it('il contrassegno vale solo per quella risposta e per poco', async () => {
    const x = { utente: '00000000-0000-4000-8000-0000000000aa', ia: 'GPT-OSS 20B', argomento: 'codice' as const, domanda: 'è?', risposta: 'sì' }, s = await contrassegna('k', x);
    expect(await verifica('k', s, '00000000-0000-4000-8000-0000000000aa', x.domanda, x.risposta)).toMatchObject({ ia: x.ia, argomento: 'codice' });
    for (const [k, d, r, t] of [['altro', 'è?', 'sì', 0], ['k', 'è?', 'no', 0], ['k', 'altra', 'sì', 0], ['k', 'è?', 'sì', 700_000]] as const) expect(await verifica(k, s, '00000000-0000-4000-8000-0000000000aa', d, r, Date.now() + t)).toBeNull();
    expect(await verifica('k', 'a.b.c', '00000000-0000-4000-8000-0000000000aa', 'è?', 'sì')).toBeNull(); expect(await verifica('k', '', '00000000-0000-4000-8000-0000000000aa', '', '')).toBeNull();
  });
});

it('[Codex] priorità iniziale più rapida senza scartare riserve, scelta o cautele', () => {
  const lento = { ...MODELLI[0], avvioLento: true };
  const altro = { ...lento, etichetta: 'Alternativa', id: 'alternativa', avvioLento: false };
  const ordina = (delicato: boolean, scelto?: string, classifica: Classifica = []) =>
    ordinaImparando([lento, altro], { argomento: 'tecnica', delicato, classifica }, { scelto, caso: () => 0.4 }).map(x => x.id);
  expect(ordina(false)).toEqual([altro.id, lento.id]);
  expect(ordina(true)[0]).toBe(lento.id);
  expect(ordina(false, lento.id)[0]).toBe(lento.id);
  expect(ordina(false, undefined, [{ argomento: 'tecnica', ia: lento.etichetta, peso: 10, somma: 10 }])[0]).toBe(lento.id);
});

it('[Codex] i risultati iniziali non sono voti di utilizzo', () => {
  const lento = { ...MODELLI[0], avvioLento: true };
  const altro = { ...lento, etichetta: 'Alternativa', id: 'alternativa', avvioLento: false };
  const iniziale = {argomento:'tecnica', ia:lento.etichetta, peso:3, somma:2.61};
  const classifica = [iniziale,{...iniziale,ia:altro.etichetta}];
  const ordine = (esperienza: Classifica, delicato=false, scelto?:string) =>
    ordinaImparando([lento,altro], {argomento:'tecnica', delicato, classifica, esperienza}, {scelto, caso:()=>0.4}).map(x=>x.id);
  expect(ordine([])).toEqual([altro.id,lento.id]);
  expect(ordine([],true)[0]).toBe(lento.id);
  for (const argomento of ['leggi','salute','natura'] as const) {
    expect(ordinaImparando([lento, altro], {argomento,delicato:false,classifica:[],esperienza:[]}, {caso:()=>0.4})[0].id).toBe(lento.id);
  }
  expect(ordine([],false,lento.id)[0]).toBe(lento.id);
  expect(ordine([iniziale])[0]).toBe(lento.id);
  expect(ordine([{...iniziale,argomento:'cultura'}])[0]).toBe(altro.id);
  expect(ordine([{...iniziale,peso:0,somma:0}])[0]).toBe(altro.id);
});

// [Codex] Un dato incompleto non deve introdurre esperimenti sui temi delicati.
it.each(['leggi','salute','natura'] as const)('non campiona per %s anche se il flag è incoerente', argomento => {
  const contesto = {argomento, delicato:false, classifica:[], esperienza:[]};
  const caso = () => { throw new Error('Estrazione su tema delicato'); };
  const atteso = ordinaImparando(MODELLI, {...contesto, delicato:true}, {caso});
  expect(ordinaImparando(MODELLI, contesto, {caso})).toEqual(atteso);
  const scelto = atteso.at(-1)!.id;
  expect(ordinaImparando(MODELLI, contesto, {caso,scelto})[0].id).toBe(scelto);
});
it('mantiene il campionamento sui temi ordinari, salvo rischio esplicito', () => {
  let n=0;
  const caso = () => { n++; return 0.4; };
  const contesto = {argomento:'tecnica' as const, delicato:true, classifica:[]};
  ordinaImparando(MODELLI,contesto,{caso});
  expect(n).toBe(0);
  ordinaImparando(MODELLI,{...contesto,delicato:false},{caso});
  expect(n).toBeGreaterThan(0);
});
