/**
 * Il database visto dall'API per altri programmi, in memoria. Segue le funzioni SQL della 0011 e quelle su cui si appoggia, passo per passo.
 * Non è una prova del database vero: `tests/conformita.test.ts` esegue le stesse operazioni a caso qui e su PostgreSQL e confronta risposte e tabelle.
 * Ogni funzione è una transazione intera: qui non c'è concorrenza dentro una funzione. Quella si prova su PostgreSQL con più sessioni.
 */
const S = 1_000;
export class DbApi {
  constructor(adesso = () => Date.now()) {
    this.ora = adesso; this.n = 0;
    this.persone = new Map(); /* id → { proprietario: true | false | null } ; null = senza invito */
    this.permessi = new Map(); this.ricordi = new Map();
    this.chiavi = []; this.turni = new Map(); this.usoApi = new Map(); this.uso = new Map(); this.modelli = new Map();
    this.imp = { attivo: true, giornoMax: 300, minutoMax: 12, giorno: '', richieste: 0 }; this.piano = 7_200;
  }
  uuid() { return `00000000-0000-4000-8000-${String(++this.n).padStart(12, '0')}`; }
  oggi() { return new Date(this.ora()).toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' }); }
  utc() { return new Date(this.ora()).toISOString().slice(0, 10); }
  minuto() { return Math.floor(this.ora() / 60_000); }
  padrone(u) { return this.persone.get(u)?.proprietario === true; }
  modello(id) { let m = this.modelli.get(id); if (!m) this.modelli.set(id, m = { giorno: this.utc(), minuto: -1, delGiorno: 0, delMinuto: 0, pausa: -Infinity }); return m; }
  rigaUso(u, g) { return this.uso.get(`${u}|${g}`); }
  scadenza(d) { if (!Number.isInteger(d) || d < 1 || d > 60) throw new Error('durata non valida'); return this.ora() + d * S; }
  attesa(id) { let fino = -Infinity; for (const t of this.turni.values()) if (t.chiave === id) fino = Math.max(fino, t.fino); return Math.max(0, Math.ceil((fino - this.ora()) / S)) || 0; }
  vivo(id) { const t = this.turni.get(id); return Boolean(t && !t.chiuso && this.chiavi.some((k) => k.id === t.chiave && !k.annullata) && this.padrone(t.utente)); }
  togliFerme(u, id) { this.chiavi = this.chiavi.filter((k) => { const via = k.utente === u && (!id || k.id === id) && k.annullata && !this.attesa(k.id); if (via) for (const t of this.turni.values()) if (t.chiave === k.id) t.chiave = null; return !via; }); }
  pause(p) { for (const [k, v] of Object.entries(p ?? {})) { const m = this.modello(k); m.pausa = Math.max(m.pausa, this.ora() + v * S); } }

  crea_chiave(a) {
    if (!this.padrone(a.p_utente)) return 'riservato';
    this.togliFerme(a.p_utente);
    if (this.chiavi.filter((k) => k.utente === a.p_utente && !k.annullata).length >= 5) return 'troppe';
    this.chiavi.push({ id: this.uuid(), utente: a.p_utente, nome: a.p_nome, impronta: a.p_impronta, coda: a.p_coda, ricordi: a.p_ricordi, web: a.p_web, giorno: this.oggi(), usate: 0, annullata: false }); return 'ok';
  }
  elenca_chiavi(a) {
    const u = this.usoApi.get(a.p_utente);
    return { oggi: u?.giorno === this.oggi() ? u.usate : 0, chiavi: this.chiavi.filter((k) => k.utente === a.p_utente && (!k.annullata || this.attesa(k.id) > 0)).map((k) => ({ id: k.id, nome: k.nome, coda: k.coda, ricordi: k.ricordi, web: k.web, attesa: k.annullata ? this.attesa(k.id) : null, oggi: k.giorno === this.oggi() ? k.usate : 0 })) };
  }
  annulla_chiave(a) {
    const mie = () => this.chiavi.filter((k) => k.utente === a.p_utente && (!a.p_id || k.id === a.p_id));
    for (const k of mie()) k.annullata = true;
    this.togliFerme(a.p_utente, a.p_id); return Math.max(0, ...mie().map((k) => this.attesa(k.id)));
  }
  chiave_esiste(a) { return this.chiavi.some((k) => k.impronta === a.p_impronta && !k.annullata && this.padrone(k.utente)); }
  apri_chiave(a) {
    const k = this.chiavi.find((x) => x.impronta === a.p_impronta); if (!k || k.annullata || !this.padrone(k.utente)) return null;
    const oggi = this.oggi(), u = this.usoApi.get(k.utente), fatte = u?.giorno === oggi ? u.usate : 0; if (a.p_massimo <= 0 || fatte >= a.p_massimo) return { limite: true };
    const fino = this.scadenza(a.p_dura);
    this.usoApi.set(k.utente, { giorno: oggi, usate: fatte + 1 }); k.usate = k.giorno === oggi ? k.usate + 1 : 1; k.giorno = oggi;
    const turno = this.uuid(); this.turni.set(turno, { utente: k.utente, chiave: k.id, giorno: null, secondi: 0, fino, chiuso: false });
    return { utente: k.utente, turno, web: k.web, ricordi: k.ricordi ? this.ricordi.get(k.utente) ?? [] : null };
  }
  prenota_uso(a) {
    const p = this.persone.get(a.p_utente), oggi = this.oggi(), i = this.imp; if (!p || p.proprietario === null) return 'non_invitato'; if (!i.attivo) return 'spento';
    const tutte = i.giorno === oggi ? i.richieste : 0; if (tutte >= i.giornoMax - (p.proprietario ? 0 : 100)) return 'limite_globale';
    const chi = `${a.p_utente}|${oggi}`; if (!this.uso.has(chi)) this.uso.set(chi, { secondi: 0, richieste: 0, ricerche: 0, minuto: -1, delMinuto: 0 });
    const r = this.uso.get(chi), min = this.minuto(), nel = r.minuto === min ? r.delMinuto : 0; if (nel >= i.minutoMax) return 'limite_minuto'; if (r.secondi + a.p_secondi > this.piano) return 'limite_giorno';
    r.secondi += a.p_secondi; r.richieste++; r.minuto = min; r.delMinuto = nel + 1; i.giorno = oggi; i.richieste = tutte + 1; return 'ok';
  }
  inizia_api(a) {
    if (!this.vivo(a.p_turno)) return { annullata: true };
    const t = this.turni.get(a.p_turno); if (t.giorno) throw new Error('turno già iniziato');
    const esito = this.prenota_uso({ p_utente: t.utente, p_secondi: a.p_secondi }); if (esito !== 'ok') return { esito };
    t.giorno = this.oggi(); t.secondi = a.p_secondi; t.fino = this.scadenza(a.p_dura);
    return { esito, classifica: [], consenso: this.permessi.get(t.utente) ?? {} };
  }
  prenota_modello(a) {
    this.pause(a.p_pause); const g = this.utc(), min = this.minuto(), ora = this.ora();
    for (const c of a.p_candidati) {
      if ((this.modelli.get(`fornitore:${c.fornitore}`)?.pausa ?? -Infinity) > ora) continue;
      const m = this.modello(c.id); if (m.pausa > ora) continue;
      const giorno = m.giorno === g ? m.delGiorno : 0, minuto = m.minuto === min ? m.delMinuto : 0; if (giorno >= c.giorno || minuto >= c.minuto) continue;
      Object.assign(m, { giorno: g, minuto: min, delGiorno: giorno + 1, delMinuto: minuto + 1 }); return c.id;
    }
    return null;
  }
  prenota_modello_chiave(a) {
    if (!this.vivo(a.p_turno)) { this.pause(a.p_pause); return 'annullata'; }
    const id = this.prenota_modello(a); if (id !== null) this.turni.get(a.p_turno).fino = this.scadenza(a.p_dura); return id;
  }
  prenota_ricerca(a) {
    const p = this.persone.get(a.p_utente); if (!p || p.proprietario === null) return { limite: true };
    const r = this.rigaUso(a.p_utente, this.oggi()); if (a.p_prima && (r?.ricerche ?? 0) >= (p.proprietario ? 40 : 10)) return { limite: true };
    const id = this.prenota_modello(a); if (id === null) return {}; if (a.p_prima && r) r.ricerche++; return { id };
  }
  prenota_ricerca_chiave(a) {
    const t = this.turni.get(a.p_turno); if (!this.vivo(a.p_turno) || !this.chiavi.find((k) => k.id === t.chiave).web) { this.pause(a.p_pause); return { annullata: true }; }
    const v = this.prenota_ricerca({ ...a, p_utente: t.utente }); if (v.id) t.fino = this.scadenza(a.p_dura); return v;
  }
  restituisci_uso(a) { const r = this.rigaUso(a.p_utente, a.p_giorno); if (r) r.secondi = Math.max(0, r.secondi + a.p_delta); this.pause(a.p_pause); return null; }
  correggi_uso(a) { return this.restituisci_uso({ ...a, p_giorno: this.oggi() }); }
  metti_in_pausa(a) { this.pause(a.p_pause); return null; }
  registra_esiti() { return null; }
  chiudi_api(a) {
    const t = this.turni.get(a.p_turno); let esce = false;
    if (t && !t.chiuso) {
      esce = Boolean(a.p_consegna && t.giorno && this.vivo(a.p_turno)); t.fino = esce ? this.scadenza(a.p_dura) : this.ora(); t.chiuso = true;
      if (!esce) this.restituisci_uso({ p_utente: t.utente, p_delta: -t.secondi, p_pause: {}, p_giorno: t.giorno });
    }
    this.pause(a.p_pause); return esce;
  }
  /** Come PostgREST: funzione sconosciuta o argomenti con nomi diversi = 404; errore della funzione = 400, senza cambiare nulla. */
  chiama(nome, a) {
    const vuole = FIRME[nome]; if (!vuole || vuole.some((x) => !(x in a)) || Object.keys(a).some((x) => !vuole.includes(x))) return { stato: 404, corpo: null };
    const prima = structuredClone([this.chiavi, this.turni, this.usoApi, this.uso, this.modelli, this.imp]);
    try { return { stato: 200, corpo: this[nome](a) }; } catch (e) { [this.chiavi, this.turni, this.usoApi, this.uso, this.modelli, this.imp] = prima; return { stato: 400, corpo: { message: e.message } }; }
  }
}
export const FIRME = {
  crea_chiave: ['p_utente', 'p_nome', 'p_impronta', 'p_coda', 'p_ricordi', 'p_web'], elenca_chiavi: ['p_utente'], annulla_chiave: ['p_utente', 'p_id'], chiave_esiste: ['p_impronta'],
  apri_chiave: ['p_impronta', 'p_massimo', 'p_dura'], inizia_api: ['p_turno', 'p_dura', 'p_secondi', 'p_argomento'], prenota_modello_chiave: ['p_turno', 'p_dura', 'p_candidati', 'p_pause'],
  prenota_ricerca_chiave: ['p_turno', 'p_dura', 'p_prima', 'p_candidati', 'p_pause'], chiudi_api: ['p_turno', 'p_dura', 'p_pause', 'p_consegna'], restituisci_uso: ['p_utente', 'p_delta', 'p_pause', 'p_giorno'],
  correggi_uso: ['p_utente', 'p_delta', 'p_pause'], registra_esiti: ['p_esiti'],
};
