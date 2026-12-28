// @vitest-environment node
/**
 * API40D-4 e API40E-4: il database finto dei test si comporta come quello vero? Le stesse operazioni a caso, nello stesso ordine, su `db-api.mjs` e
 * su PostgreSQL: ogni risposta e, dopo OGNI operazione, tutte le tabelle devono essere uguali, senza tolleranze. Gira dentro `npm run test:sql`.
 * Il tempo si sposta in entrambi: nel finto con l'orologio, nel vero portando indietro date e istanti.
 */
import { createHash } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import { VERSIONE } from '@/lib/consenso';
import { DbApi } from './aiuti/db-api.mjs';
import { PG, Sessione } from './aiuti/psql';

const A = '00000000-0000-0000-0000-0000000000a1', B = '00000000-0000-0000-0000-0000000000b1', C = '00000000-0000-0000-0000-0000000000c1', NESSUNO = '00000000-0000-0000-0000-0000000000ee';
const s = PG ? new Sessione() : null; afterAll(() => s?.chiudi());

it.skipIf(!PG)('almeno quattrocentottanta storie a caso: stesse risposte e stesse tabelle, passo per passo', async () => {
  let x = Number(process.env.SEME ?? 40_004), n = 0; const dado = (k: number) => { x = (Math.imul(x, 1_103_515_245) + 12_345) >>> 0; return Math.floor((x / 4_294_967_296) * k); }, uno = <T,>(l: readonly T[]) => l[dado(l.length)], uuid = () => `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`;
  const vicino = () => [0, 25 * 60_000].map((k) => new Date(Date.now() + k)).map((d) => d.toISOString().slice(0, 10) + d.toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' })).some((d, _, t) => d !== t[0]);
  const q = (t: string) => s!.sql(t), visti: Record<string, number> = {}, stati: Record<string, number> = {};
  // L'altra prova dello stesso giro alza il piano, e può girare prima.
  await q('update piani set secondi_giorno=7200');
  for (const [id, mail] of [[A, 'a@c.it'], [B, 'b@c.it'], [C, 'c@c.it']]) await q(`insert into auth.users values ('${id}','${mail}')`);
  // Vicino a mezzanotte gli spostamenti di minuti si saltano e i silenzi sono più rari: si continua finché ogni stato è stato visto abbastanza, mai con meno storie.
  const STATI = ['confermata', 'attesa', 'muta', 'errore'], bastano = () => STATI.every((k) => (stati[k] ?? 0) > 40);
  for (let giro = 0; giro < 480 || (!bastano() && giro < 1_440); giro++) {
    // Mai a cavallo di un minuto vero: i due leggono l'ora in istanti diversi.
    const sec = new Date().getSeconds(); if (sec > 54) await new Promise((r) => setTimeout(r, (61 - sec) * 1_000));
    let avanti = 0, giorni = 0; const db: any = new DbApi(() => Date.now() + avanti), nomi = new Map<string, string>();
    await q('begin; truncate turni_api, turni_rinunciati, chiavi_api, uso_api, eliminazioni_account, uso_giornaliero, uso_modelli, consensi, ricordi; delete from inviti; commit');
    for (const [id, m, p] of [[A, 'a', true], [B, 'b', false]] as const) { db.persone.set(id, { proprietario: p }); await q(`insert into inviti (email,proprietario) values ('${m}@c.it',${p})`); } db.persone.set(C, { proprietario: null });
    const minutoMax = uno([3, 1_000]), giornoMax = uno([4, 105, 1_000]); Object.assign(db.imp, { minutoMax, giornoMax, richieste: 0, giorno: '' }); await q(`update impostazioni set attivo=true, max_richieste_minuto_utente=${minutoMax}, max_richieste_giorno=${giornoMax}, richieste=0`);
    if (dado(2)) { db.permessi.set(A, { permessi: ['groq'], versione: VERSIONE }); await q(`insert into consensi (utente,permessi,versione) values ('${A}','{groq}',${VERSIONE})`); }
    const impronte = 'abc'.split('').map((c) => c.repeat(64)), turni = [NESSUNO], chiavi = ['00000000-0000-0000-0000-0000000000ff'], tentativi = [NESSUNO];
    /** Gli identificativi delle chiavi nascono a caso di là e in fila di qua; i giorni passati di là si tolgono dalle date. */
    const data = (g: string) => new Date(Date.parse(g) - giorni * 86_400_000).toISOString().slice(0, 10);
    const la = (v: any): any => typeof v === 'string' ? nomi.get(v) ?? (/^20\d\d-\d\d-\d\d$/.test(v) ? data(v) : v) : Array.isArray(v) ? v.map(la) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, y]) => [k, la(y)])) : v;
    const MODELLI = ['m1', 'm2', 'm3'].map((id, i) => ({ id, fornitore: i < 2 ? 'f1' : 'f2', minuto: uno([1, 2, 50]), giorno: uno([1, 3, 50]) })), pause = () => dado(3) ? {} : { [uno(['m1', 'm2', 'fornitore:f1', 'fornitore:f2'])]: uno([60, 600]) };
    const cand = () => MODELLI.filter(() => dado(3)).sort(() => dado(2) - 0.5), t = () => uno(turni.slice(-4)), storia: string[] = [], tab = async (k: string) => (await q(k)).split('\n').filter(Boolean).sort();
    const uguali = async () => {
      const dove = `giro ${giro}\n${storia.join('\n')}`;
      expect(await tab("select concat_ws(' ',id,utente,coalesce(chiave::text,'-'),giorno,secondi,chiuso,finito) from turni_api"), dove).toEqual([...db.turni].map(([id, y]: any) => [id, y.utente, y.chiave ? nomi.get(y.chiave) : '-', data(y.giorno), y.secondi, y.chiuso ? 't' : 'f', y.finito ? 't' : 'f'].join(' ')).sort());
      expect(await tab("select concat_ws(' ',id,utente,impronta,annullata_il is not null,case when giorno=(now() at time zone 'Europe/Rome')::date then usate else 0 end) from chiavi_api"), dove).toEqual(db.chiavi.map((k: any) => [nomi.get(k.id), k.utente, k.impronta, k.annullata !== null ? 't' : 'f', k.giorno === db.oggi() ? k.usate : 0].join(' ')).sort());
      expect(await tab("select concat_ws(' ',utente,giorno,secondi,richieste,ricerche) from uso_giornaliero"), dove).toEqual([...db.uso].map(([k, y]: any) => [k.split('|')[0], data(k.split('|')[1]), y.secondi, y.richieste, y.ricerche].join(' ')).sort());
      expect(await tab("select concat_ws(' ',modello,case when giorno=(now() at time zone 'UTC')::date then richieste_giorno else 0 end,coalesce(pausa_fino>now(),false)) from uso_modelli"), dove).toEqual([...db.modelli].map(([k, y]: any) => [k, y.giorno === db.utc() ? y.delGiorno : 0, y.pausa > db.ora() ? 't' : 'f'].join(' ')).sort());
      expect(await tab('select id from turni_rinunciati'), dove).toEqual([...db.rinunciati].sort());
      expect(await tab("select concat_ws(' ',tentativo,utente) from eliminazioni_account"), dove).toEqual([...db.eliminazioni].map(([k, y]: any) => `${k} ${y}`).sort());
      expect(await tab("select concat_ws(' ',utente,usate) from uso_api where giorno=(now() at time zone 'Europe/Rome')::date"), dove).toEqual([...db.usoApi].filter(([, y]: any) => y.giorno === db.oggi()).map(([k, y]: any) => `${k} ${y.usate}`).sort());
    };
    const elimina = !dado(4), inizio = ['crea_chiave', 'apri_chiave', 'apri_chiave'];
    for (let i = 0; i < 30; i++) {
      // Quasi tutte partono con una chiave e due domande in corso, altrimenti non resterebbe nulla da aspettare.
      const parte = i < 3 && giro % 5 > 0, op = parte ? inizio[i] : uno(['crea_chiave', 'crea_chiave', 'apri_chiave', 'apri_chiave', 'apri_chiave', 'prenota_modello_chiave', 'prenota_modello_chiave', 'prenota_ricerca_chiave', 'chiudi_api', 'chiudi_api', 'fine_turno', 'fine_turno', 'fine_turno', 'prenota_uso', 'inizia_chat', 'apri_lavoro', 'apri_lavoro', 'annulla_chiave', 'annulla_chiave', 'elenca_chiavi', 'chiave_esiste', 'stato_turni', 'restituisci_uso', 'correggi_uso', 'prepara_eliminazione', 'rinuncia_eliminazione', 'tempo', 'ruolo', 'cascata']);
      if (/eliminazione|cascata/.test(op) && !elimina) continue;
      if (op === 'tempo') {
        // Un giorno intero, oppure minuti: sotto e sopra i dieci del silenzio.
        const g = !dado(3), ds = g ? 86_400 : uno([120, 300, 660]); if (!g && (vicino() || avanti % 86_400_000 > 1_200_000)) continue; avanti += ds * 1_000; if (g) giorni++; const i2 = `interval '${ds} seconds'`;
        await q(`begin; update turni_api set visto_il=visto_il-${i2}${g ? ', giorno=giorno-1' : ''}; update chiavi_api set annullata_il=annullata_il-${i2}${g ? ', giorno=giorno-1' : ''}; update uso_modelli set pausa_fino=pausa_fino-${i2}, minuto=minuto-${i2}${g ? ', giorno=giorno-1' : ''}; update uso_giornaliero set minuto=minuto-${i2}; ${g ? 'update uso_giornaliero set giorno=giorno+10000; update uso_giornaliero set giorno=giorno-10001; update uso_api set giorno=giorno-1; update impostazioni set giorno=giorno-1; ' : ''}commit`);
        storia.push(`+${ds}s`); await uguali(); continue;
      }
      if (op === 'ruolo') { const p = Boolean(dado(3)); db.persone.set(A, { proprietario: p }); await q(`update inviti set proprietario=${p} where email='a@c.it'`); storia.push(`ruolo ${p}`); continue; }
      if (op === 'cascata') { if (dado(4)) continue; const p = db.persone.get(A), c = db.permessi.get(A); db.cascata(A); db.persone.set(A, p); await q(`begin; delete from auth.users where id='${A}'; insert into auth.users values ('${A}','a@c.it'); commit`); db.permessi.delete(A); void c; storia.push('account eliminato e rinato'); await uguali(); continue; }
      const a: any = { crea_chiave: () => ({ p_utente: uno([A, A, A, B, C]), p_nome: 'n', p_impronta: uno(impronte), p_coda: 'abcd', p_ricordi: Boolean(dado(2)), p_web: Boolean(dado(2)) }), apri_chiave: () => ({ p_turno: dado(8) ? uuid() : t(), p_impronta: uno(impronte), p_massimo: uno([0, 2, 60, 60]), p_secondi: uno([30, 30, 7_000, 0]), p_argomento: 'cultura' }), prenota_modello_chiave: () => ({ p_turno: t(), p_candidati: cand(), p_pause: pause() }), prenota_ricerca_chiave: () => ({ p_turno: t(), p_prima: Boolean(dado(2)), p_candidati: cand(), p_pause: pause() }), chiudi_api: () => ({ p_turno: t(), p_pause: pause(), p_consegna: Boolean(dado(2)) }), fine_turno: () => ({ p_turno: dado(4) ? t() : (turni.push(uuid()), turni.at(-1)), ...(dado(2) ? {} : { p_delta: uno([null, 0, -30, 25]), p_pause: pause() }) }), prenota_uso: () => ({ p_utente: uno([A, A, B, C]), p_secondi: uno([15, 30, 7_000]), ...(dado(5) ? { p_turno: dado(4) ? uuid() : t() } : {}) }), inizia_chat: () => ({ p_utente: uno([A, A, B, C]), p_secondi: 30, p_argomento: 'cultura', p_esiti: [], p_testo: null, p_turno: dado(4) ? uuid() : t() }), apri_lavoro: () => ({ p_utente: uno([A, A, B, C]), p_turno: dado(4) ? uuid() : t() }), annulla_chiave: () => ({ p_utente: uno([A, A, B]), p_id: uno([null, ...chiavi, ...chiavi]) }), elenca_chiavi: () => ({ p_utente: uno([A, B]) }), chiave_esiste: () => ({ p_impronta: uno(impronte) }), stato_turni: () => ({ p_utente: A, p_chiave: uno([null, ...chiavi]) }), restituisci_uso: () => ({ p_utente: A, p_delta: uno([-30, 0, 15]), p_pause: pause(), p_giorno: db.oggi() }), correggi_uso: () => ({ p_utente: A, p_delta: uno([-30, 15]), p_pause: pause() }), prepara_eliminazione: () => ({ p_utente: uno([A, B]), p_tentativo: dado(6) ? uuid() : uno(tentativi) }), rinuncia_eliminazione: () => ({ p_tentativo: uno(tentativi) }) }[op]!();
      if (parte) Object.assign(a, i ? { p_turno: uuid(), p_impronta: impronte[0], p_massimo: 60, p_secondi: 30 } : { p_utente: A, p_impronta: impronte[0] }); const vero = await s!.rpc(op, la(a)), finto = db.chiama(op, a); storia.push(`${op} ${JSON.stringify(a)} → ${JSON.stringify(finto.corpo)?.slice(0, 90)}`); visti[op] = (visti[op] ?? 0) + 1;
      if (op === 'crea_chiave' && finto.corpo === 'ok') { const k = db.chiavi.at(-1); nomi.set(k.id, await q(`select id from chiavi_api where impronta='${k.impronta}'`)); chiavi.push(k.id); }
      if ((op === 'apri_chiave' && finto.corpo?.utente || /^(prenota_uso|inizia_chat|apri_lavoro)$/.test(op) && (finto.corpo === 'ok' || finto.corpo?.esito === 'ok')) && a.p_turno && !turni.includes(a.p_turno)) turni.push(a.p_turno); if (op === 'prepara_eliminazione') tentativi.push(a.p_tentativo);
      if (/^(annulla|stato|prepara)/.test(op)) { const k = finto.stato === 200 ? finto.corpo : 'errore'; stati[k] = (stati[k] ?? 0) + 1; }
      const pulita = (v: any) => { const c = structuredClone(v); if (c.stato !== 200) c.corpo = null; if (op === 'elenca_chiavi') for (const k of c.corpo.chiavi) delete k.usata; if (c.corpo?.classifica) delete c.corpo.classifica; return c; };
      // La prova comprende l'identificativo della chiave, che di là è un altro: si rifà con quello vero, come fa il server.
      const atteso = la(pulita(finto)); if (atteso.corpo?.prova) { const k = db.chiavi.find((y: any) => y.impronta === a.p_impronta); atteso.corpo.prova = createHash('sha256').update([a.p_turno, a.p_impronta, atteso.corpo.utente, atteso.corpo.chiave, k.web, k.ricordi].join('|')).digest('hex'); }
      expect(pulita(vero), `giro ${giro}\n${storia.join('\n')}`).toEqual(atteso); await uguali();
    }
  }
  process.stderr.write(`\nconfronto con PostgreSQL: ${Object.values(visti).reduce((a, b) => a + b, 0)} operazioni. ${Object.entries(visti).map(([k, v]) => `${k} ${v}`).join(', ')}. Stati: ${Object.entries(stati).map(([k, v]) => `${k} ${v}`).join(', ')}\n`);
  for (const k of STATI) expect(stati[k], k).toBeGreaterThan(40);
}, 900_000);
