// @vitest-environment node
/**
 * API40D-4: il database finto dei test si comporta come quello vero? Le stesse operazioni a caso, nello stesso ordine, su `db-api.mjs` e su
 * PostgreSQL: si confrontano ogni risposta e, alla fine di ogni storia, tutte le tabelle. Gira dentro `npm run test:sql`, dove c'è un database temporaneo.
 * Il tempo si sposta in entrambi: nel finto con l'orologio, nel vero portando indietro date e scadenze.
 */
import { afterAll, expect, it } from 'vitest';
import { DbApi } from './aiuti/db-api.mjs';
import { PG, Sessione } from './aiuti/psql';

const A = '00000000-0000-0000-0000-0000000000a1', B = '00000000-0000-0000-0000-0000000000b1', C = '00000000-0000-0000-0000-0000000000c1';
const s = PG ? new Sessione() : null; afterAll(() => s?.chiudi());

it.skipIf(!PG)('duecento storie a caso: stesse risposte e stesse tabelle', async () => {
  let x = Number(process.env.SEME ?? 40_004); const dado = (n: number) => { x = (Math.imul(x, 1_103_515_245) + 12_345) >>> 0; return Math.floor((x / 4_294_967_296) * n); }, uno = <T,>(l: readonly T[]) => l[dado(l.length)];
  // Vicino a una mezzanotte (Roma o UTC) i piccoli spostamenti cambierebbero giorno solo da una parte.
  const vicino = () => [Date.now(), Date.now() + 20 * 60_000].map((t) => new Date(t).toISOString().slice(0, 10) + new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' })).some((x, _, t) => x !== t[0]);
  const q = (t: string) => s!.sql(t), visti: Record<string, number> = {};
  for (const [id, mail] of [[A, 'a@c.it'], [B, 'b@c.it'], [C, 'c@c.it']]) await q(`insert into auth.users values ('${id}','${mail}')`);
  for (let giro = 0; giro < 200; giro++) {
    // Mai a cavallo di un minuto vero: i due leggono l'ora in istanti diversi.
    const sec = new Date().getSeconds(); if (sec > 55) await new Promise((r) => setTimeout(r, (61 - sec) * 1_000));
    let avanti = 0, giorni = 0; const db: any = new DbApi(() => Date.now() + avanti), nomi = new Map<string, string>();
    await q('begin; truncate turni_api, chiavi_api, uso_api, uso_giornaliero, uso_modelli, consensi, ricordi; delete from inviti; commit');
    const inv = { [A]: true, [B]: false } as Record<string, boolean>; for (const [id, p] of Object.entries(inv)) { db.persone.set(id, { proprietario: p }); await q(`insert into inviti (email,proprietario) values ('${id === A ? 'a' : 'b'}@c.it',${p})`); } db.persone.set(C, { proprietario: null });
    const minutoMax = uno([3, 1_000]), giornoMax = uno([4, 105, 1_000]); Object.assign(db.imp, { minutoMax, giornoMax, richieste: 0, giorno: '' }); await q(`update impostazioni set attivo=true, max_richieste_minuto_utente=${minutoMax}, max_richieste_giorno=${giornoMax}, richieste=0`);
    if (dado(2)) { db.permessi.set(A, { permessi: ['groq'], versione: 4 }); await q(`insert into consensi (utente,permessi,versione) values ('${A}','{groq}',4)`); }
    const impronte = 'abc'.split('').map((c) => c.repeat(64)), turni = ['00000000-0000-0000-0000-0000000000ee'], chiavi: string[] = ['00000000-0000-0000-0000-0000000000ff'];
    /** Gli identificativi nascono a caso da una parte e in fila dall'altra: si traducono. */
    /** I giorni passati nel vero si tolgono dalle date, nel finto si aggiungono all'orologio. */
    const data = (g: string) => new Date(Date.parse(g) - giorni * 86_400_000).toISOString().slice(0, 10);
    const la = (v: any): any => typeof v === 'string' ? nomi.get(v) ?? (/^20\d\d-\d\d-\d\d$/.test(v) ? data(v) : v) : Array.isArray(v) ? v.map(la) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, y]) => [k, la(y)])) : v;
    const MODELLI = ['m1', 'm2', 'm3'].map((id, i) => ({ id, fornitore: i < 2 ? 'f1' : 'f2', minuto: uno([1, 2, 50]), giorno: uno([1, 3, 50]) })), pause = () => dado(3) ? {} : { [uno(['m1', 'm2', 'fornitore:f1', 'fornitore:f2'])]: uno([1, 40, 600]) };
    const cand = () => MODELLI.filter(() => dado(3)).sort(() => dado(2) - 0.5), t = () => uno(turni.slice(-4)), dura = () => uno([10, 33, 33, 33, dado(9) ? 33 : 0]), storia: string[] = [];
    for (let i = 0; i < 25; i++) {
      const op = uno(['crea_chiave', 'apri_chiave', 'apri_chiave', 'inizia_api', 'inizia_api', 'prenota_modello_chiave', 'prenota_modello_chiave', 'prenota_ricerca_chiave', 'chiudi_api', 'chiudi_api', 'annulla_chiave', 'elenca_chiavi', 'chiave_esiste', 'restituisci_uso', 'tempo', 'ruolo']);
      if (op === 'tempo') {
        // Un giorno intero oppure pochi secondi, in tutte e due le parti.
        const g = !dado(3), ds = g ? 86_400 : uno([5, 20, 35]); if (!g && vicino()) continue; avanti += ds * 1_000; if (g) giorni++; const i2 = `interval '${ds} seconds'`;
        await q(`begin; update turni_api set fino_a=fino_a-${i2}, nato_il=nato_il-${i2}${g ? ', giorno=giorno-1' : ''}; update uso_modelli set pausa_fino=pausa_fino-${i2}${g ? ", giorno=giorno-1, minuto=minuto-interval '1 day'" : ''}; ${g ? "update chiavi_api set giorno=giorno-1; update uso_api set giorno=giorno-1; update uso_giornaliero set giorno=giorno-1, minuto=minuto-interval '1 day'; update impostazioni set giorno=giorno-1; " : ''}commit`);
        // I conti «al minuto» non si spostano di pochi secondi: nel finto si tengono nello stesso minuto vero.
        if (!g) { const base = Math.floor(Date.now() / 60_000), ora = Math.floor((Date.now() + avanti) / 60_000); if (ora !== base) { for (const m of [...db.modelli.values(), ...db.uso.values()]) if (m.minuto >= 0) m.minuto += Math.floor(ds / 60) + (Math.floor((Date.now() + avanti) / 60_000) - Math.floor((Date.now() + avanti - ds * 1_000) / 60_000)); } }
        storia.push(`+${ds}s`); continue;
      }
      if (op === 'ruolo') { const p = Boolean(dado(3)); db.persone.set(A, { proprietario: p }); await q(`update inviti set proprietario=${p} where email='a@c.it'`); storia.push(`ruolo ${p}`); continue; }
      const a: any = { crea_chiave: () => ({ p_utente: uno([A, A, A, B, C]), p_nome: 'n', p_impronta: uno(impronte), p_coda: 'abcd', p_ricordi: Boolean(dado(2)), p_web: Boolean(dado(2)) }), apri_chiave: () => ({ p_impronta: uno(impronte), p_massimo: uno([0, 2, 60]), p_dura: dura() }), inizia_api: () => ({ p_turno: t(), p_dura: dura(), p_secondi: uno([30, 30, 7_000]), p_argomento: 'cultura' }), prenota_modello_chiave: () => ({ p_turno: t(), p_dura: dura(), p_candidati: cand(), p_pause: pause() }), prenota_ricerca_chiave: () => ({ p_turno: t(), p_dura: dura(), p_prima: Boolean(dado(2)), p_candidati: cand(), p_pause: pause() }), chiudi_api: () => ({ p_turno: t(), p_dura: dura(), p_pause: pause(), p_consegna: Boolean(dado(2)) }), annulla_chiave: () => ({ p_utente: uno([A, A, B]), p_id: uno([null, ...chiavi]) }), elenca_chiavi: () => ({ p_utente: uno([A, B]) }), chiave_esiste: () => ({ p_impronta: uno(impronte) }), restituisci_uso: () => ({ p_utente: A, p_delta: uno([-30, 15]), p_pause: pause(), p_giorno: db.oggi() }) }[op]!();
      // Una seconda chiave con la stessa impronta la rifiuta il vincolo di unicità: nel finto non serve riprodurlo.
      if (op === 'crea_chiave' && db.chiavi.some((k: any) => k.impronta === a.p_impronta)) continue;
      const vero = await s!.rpc(op, la(a)), finto = db.chiama(op, a); storia.push(`${op} ${JSON.stringify(a)}`); visti[op] = (visti[op] ?? 0) + 1;
      if (op === 'crea_chiave' && finto.corpo === 'ok') { const k = db.chiavi.at(-1); nomi.set(k.id, await q(`select id from chiavi_api where impronta='${k.impronta}'`)); chiavi.push(k.id); }
      if (op === 'apri_chiave' && finto.corpo?.turno) { nomi.set(finto.corpo.turno, vero.corpo?.turno); turni.push(finto.corpo.turno); }
      const pulita = (v: any) => { const c = structuredClone(v); if (c.stato !== 200) c.corpo = null; if (op === 'elenca_chiavi') for (const k of c.corpo.chiavi) { delete k.usata; if (k.attesa) k.attesa = Math.round(k.attesa / 3); } if (op === 'annulla_chiave') c.corpo = Math.round(c.corpo / 3); if (op === 'inizia_api' && c.corpo) { delete c.corpo.classifica; } return c; };
      const [v, f] = [pulita(vero), la(pulita(finto))]; if (op === 'annulla_chiave' || op === 'elenca_chiavi') { /* un secondo di differenza sulle attese è solo il tempo di risposta */ const n = (c: any) => op === 'annulla_chiave' ? [c.corpo] : c.corpo.chiavi.map((k: any) => k.attesa ?? -1); n(v).forEach((y: number, j: number) => expect(Math.abs(y - n(f)[j]), storia.join('\n')).toBeLessThanOrEqual(1)); if (op === 'annulla_chiave') { expect(vero.corpo > 0, storia.join('\n')).toBe(finto.corpo > 0); continue; } for (const c of [v, f]) for (const k of c.corpo.chiavi) k.attesa = k.attesa ? 1 : k.attesa; }
      expect(v, `storia ${giro}\n${storia.join('\n')}`).toEqual(f);
    }
    const tab = async (t: string) => (await q(t)).split('\n').filter(Boolean).sort();
    expect(await tab('select id::text||utente||coalesce(chiave::text,$$-$$)||coalesce(giorno::text,$$-$$)||secondi||chiuso||(fino_a>clock_timestamp()) from turni_api'), storia.join('\n')).toEqual([...db.turni].filter(([, y]: any) => true).map(([id, y]: any) => `${nomi.get(id)}${y.utente}${y.chiave ? nomi.get(y.chiave) : '-'}${y.giorno ? data(y.giorno) : '-'}${y.secondi}${y.chiuso ? 'true' : 'false'}${y.fino > db.ora() ? 'true' : 'false'}`).sort());
    expect(await tab('select utente::text||giorno||$$ $$||secondi||$$ $$||richieste||$$ $$||ricerche from uso_giornaliero'), storia.join('\n')).toEqual([...db.uso].map(([k, y]: any) => `${k.split('|')[0]}${data(k.split('|')[1])} ${y.secondi} ${y.richieste} ${y.ricerche}`).sort());
    expect(await tab('select modello||$$ $$||case when giorno=(now() at time zone $$UTC$$)::date then richieste_giorno else 0 end||(pausa_fino is not null and pausa_fino>now()) from uso_modelli'), storia.join('\n')).toEqual([...db.modelli].map(([k, y]: any) => `${k} ${y.giorno === db.utc() ? y.delGiorno : 0}${y.pausa > db.ora() ? 'true' : 'false'}`).sort());
    expect(await tab('select usate from uso_api where giorno=(now() at time zone $$Europe/Rome$$)::date and usate>0'), storia.join('\n')).toEqual([...db.usoApi.values()].filter((y: any) => y.giorno === db.oggi()).map((y: any) => String(y.usate)));
  }
  process.stderr.write(`\nconfronto con PostgreSQL: ${Object.entries(visti).map(([k, v]) => `${k} ${v}`).join(', ')}\n`);
}, 600_000);
