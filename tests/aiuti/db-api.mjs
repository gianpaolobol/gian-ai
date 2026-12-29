/**
 * Il database visto dall'API per altri programmi, in memoria. Segue le funzioni SQL della 0011 e quelle su cui si appoggia, passo per passo.
 * Non è una prova del database vero: `tests/conformita.test.ts` esegue le stesse operazioni a caso qui e su PostgreSQL e confronta risposte e tabelle.
 * Ogni funzione è una transazione intera: qui non c'è concorrenza dentro una funzione. Quella si prova su PostgreSQL con più sessioni.
 */
import { createHash } from 'node:crypto';
const S = 1_000;
export class DbApi {
  constructor(adesso = () => Date.now()) {
    this.ora = adesso; this.n = 0;
    this.persone = new Map(); /* id → { proprietario: true | false | null } ; null = senza invito */
    this.permessi = new Map(); this.ricordi = new Map();
    this.chiavi = []; this.turni = new Map(); this.usoApi = new Map(); this.eliminazioni = new Map(); /* tentativo → persona */ this.rinunciati = new Set(); this.approvazioni = new Map(); /* messaggi salvati: id → persona; null = ci sono tutti */ this.messaggi = null; this.uso = new Map(); this.modelli = new Map();
    this.imp = { attivo: true, giornoMax: 300, minutoMax: 12, giorno: '', richieste: 0 }; this.piano = 7_200;
  }
  uuid() { return `00000000-0000-4000-8000-${String(++this.n).padStart(12, '0')}`; }
  oggi() { return new Date(this.ora()).toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' }); }
  utc() { return new Date(this.ora()).toISOString().slice(0, 10); }
  minuto() { return Math.floor(this.ora() / 60_000); }
  padrone(u) { return this.persone.get(u)?.proprietario === true; }
  modello(id) { let m = this.modelli.get(id); if (!m) this.modelli.set(id, m = { giorno: this.utc(), minuto: -1, delGiorno: 0, delMinuto: 0, pausa: -Infinity }); return m; }
  rigaUso(u, g) { return this.uso.get(`${u}|${g}`); }
  /** Sola lettura: non cambia nulla, si può usare come osservatore. */
  stato(u, id) { const aperti = [...this.turni.values()].filter((t) => t.utente === u && (!id || t.chiave === id) && !t.finito); return !aperti.length ? 'confermata' : Math.max(...aperti.map((t) => t.visto)) < this.ora() - 600 * S ? 'muta' : 'attesa'; }
  elimina(u) { return [...this.eliminazioni.values()].includes(u); }
  vivo(id) { const t = this.turni.get(id); return Boolean(t && !t.chiuso && this.chiavi.some((k) => k.id === t.chiave && k.annullata === null) && this.padrone(t.utente) && !this.elimina(t.utente)); }
  toglie(k) { this.chiavi = this.chiavi.filter((x) => x !== k); for (const t of this.turni.values()) if (t.chiave === k.id) t.chiave = null; }
  stato_turni(a) { return this.stato(a.p_utente, a.p_chiave); }
  pause(p) { for (const [k, v] of Object.entries(p ?? {})) { const m = this.modello(k); m.pausa = Math.max(m.pausa, this.ora() + v * S); } }

  approvazione_di(a) {
    if (this.messaggi && this.messaggi.get(a.p_messaggio) !== a.p_utente) return { esito: 'assente' };
    if (a.p_dati !== null && !this.approvazioni.has(a.p_messaggio)) this.approvazioni.set(a.p_messaggio, { utente: a.p_utente, impronta: a.p_impronta, repo: a.p_repo, dati: structuredClone(a.p_dati) });
    const v = this.approvazioni.get(a.p_messaggio); return !v ? { esito: 'nuova' } : v.impronta !== a.p_impronta ? { esito: 'diversa' } : { esito: 'legata', dati: v.dati };
  }
  crea_chiave(a) {
    if (!this.padrone(a.p_utente)) return 'riservato'; if (this.elimina(a.p_utente)) return 'eliminazione';
    for (const k of this.chiavi.filter((x) => x.utente === a.p_utente && x.annullata !== null && this.stato(x.utente, x.id) === 'confermata')) this.toglie(k);
    if (this.chiavi.filter((k) => k.utente === a.p_utente && k.annullata === null).length >= 5) return 'troppe';
    if (this.chiavi.some((k) => k.impronta === a.p_impronta)) throw new Error('impronta già presente');
    this.chiavi.push({ id: this.uuid(), utente: a.p_utente, nome: a.p_nome, impronta: a.p_impronta, coda: a.p_coda, ricordi: a.p_ricordi, web: a.p_web, giorno: this.oggi(), usate: 0, annullata: null }); return 'ok';
  }
  elenca_chiavi(a) {
    const u = this.usoApi.get(a.p_utente);
    return { oggi: u?.giorno === this.oggi() ? u.usate : 0, chiavi: this.chiavi.filter((k) => k.utente === a.p_utente).map((k) => ({ k, stato: k.annullata === null ? null : this.stato(k.utente, k.id) })).filter(({ stato }) => stato !== 'confermata').map(({ k, stato }) => ({ id: k.id, nome: k.nome, coda: k.coda, ricordi: k.ricordi, web: k.web, stato, oggi: k.giorno === this.oggi() ? k.usate : 0 })) };
  }
  annulla_chiave(a) {
    if (a.p_id === null) throw new Error('manca la chiave');
    const k = this.chiavi.find((x) => x.utente === a.p_utente && x.id === a.p_id); if (k && k.annullata === null) k.annullata = this.ora();
    const stato = this.stato(a.p_utente, a.p_id); if (k && stato === 'confermata') this.toglie(k); return stato;
  }
  prepara_eliminazione(a) {
    for (const k of this.chiavi) if (k.utente === a.p_utente && k.annullata === null) k.annullata = this.ora();
    const stato = this.stato(a.p_utente, null); if (stato === 'confermata') { if (!this.persone.has(a.p_utente) || this.eliminazioni.has(a.p_tentativo)) throw new Error('vincolo'); this.eliminazioni.set(a.p_tentativo, a.p_utente); } return stato;
  }
  rinuncia_eliminazione(a) { this.eliminazioni.delete(a.p_tentativo); return null; }
  /** La cancellazione dell'account come la fa Auth: a cascata su tutto. */
  cascata(u) { this.persone.delete(u); this.chiavi = this.chiavi.filter((k) => k.utente !== u); for (const [k, t] of this.turni) if (t.utente === u) this.turni.delete(k); for (const [k, x] of this.eliminazioni) if (x === u) this.eliminazioni.delete(k); this.usoApi.delete(u); for (const k of [...this.uso.keys()]) if (k.startsWith(`${u}|`)) this.uso.delete(k); }
  chiave_esiste(a) { return this.chiavi.some((k) => k.impronta === a.p_impronta && k.annullata === null && this.padrone(k.utente)); }
  apri_chiave(a) {
    if (this.rinunciati.has(a.p_turno)) return { esito: 'rinunciato' };
    const k = this.chiavi.find((x) => x.impronta === a.p_impronta); if (!k || k.annullata !== null || !this.padrone(k.utente) || this.elimina(k.utente)) return null;
    const oggi = this.oggi(), u = this.usoApi.get(k.utente), fatte = u?.giorno === oggi ? u.usate : 0; if (a.p_massimo <= 0 || fatte >= a.p_massimo) return { limite: true };
    this.usoApi.set(k.utente, { giorno: oggi, usate: fatte + 1 }); k.usate = k.giorno === oggi ? k.usate + 1 : 1; k.giorno = oggi;
    const esito = this.prenota_uso({ p_utente: k.utente, p_secondi: a.p_secondi }); if (esito !== 'ok') return { esito };
    for (const [id, t] of this.turni) if (t.utente === k.utente && t.finito && t.visto < this.ora() - 86_400 * S) this.turni.delete(id);
    if (this.turni.has(a.p_turno)) throw new Error('turno già aperto');
    this.turni.set(a.p_turno, { utente: k.utente, chiave: k.id, giorno: oggi, secondi: a.p_secondi, chiuso: false, finito: false, visto: this.ora() });
    const consenso = this.permessi.get(k.utente) ?? {}, ricordi = k.ricordi ? this.ricordi.get(k.utente) ?? [] : null;
    const base = [a.p_turno, a.p_impronta, k.utente, k.id, k.web, k.ricordi];
    const dati = a.p_versione === 2 ? JSON.stringify(['v2', ...base.map(String), consenso.versione?.toString() ?? null,
      JSON.stringify(consenso.permessi ?? []), ...(ricordi ?? []).map(x => JSON.stringify([String(x.id), x.tipo, x.testo]))]) : base.join('|');
    return { esito, prova: createHash('sha256').update(dati).digest('hex'), classifica: [], consenso, utente: k.utente, chiave: k.id, web: k.web, ricordi };
  }
  /** Con `p_turno`: la prenotazione dell'app, che apre anche il turno. */
  prenota_uso(a) {
    if (a.p_turno !== undefined) {
      if (this.rinunciati.has(a.p_turno)) return 'rinunciato'; if (this.elimina(a.p_utente)) return 'eliminazione';
      const { p_turno, ...b } = a, esito = this.prenota_uso(b); if (esito === 'ok') {
        for (const [id, t] of this.turni) if (t.utente === a.p_utente && t.finito && t.visto < this.ora() - 86_400 * S) this.turni.delete(id);
        if (this.turni.has(p_turno)) throw new Error('turno già aperto');
        this.turni.set(p_turno, { utente: a.p_utente, chiave: null, giorno: this.oggi(), secondi: a.p_secondi, chiuso: false, finito: false, visto: this.ora() });
      }
      return esito;
    }
    if (a.p_secondi < 1) throw new Error('secondi non validi');
    const p = this.persone.get(a.p_utente), oggi = this.oggi(), i = this.imp; if (!p || p.proprietario === null) return 'non_invitato'; if (!i.attivo) return 'spento';
    const tutte = i.giorno === oggi ? i.richieste : 0; if (tutte >= i.giornoMax - (p.proprietario ? 0 : 100)) return 'limite_globale';
    const chi = `${a.p_utente}|${oggi}`; if (!this.uso.has(chi)) this.uso.set(chi, { secondi: 0, richieste: 0, ricerche: 0, minuto: -1, delMinuto: 0 });
    const r = this.uso.get(chi), min = this.minuto(), nel = r.minuto === min ? r.delMinuto : 0; if (nel >= i.minutoMax) return 'limite_minuto'; if (r.secondi + a.p_secondi > this.piano) return 'limite_giorno';
    r.secondi += a.p_secondi; r.richieste++; r.minuto = min; r.delMinuto = nel + 1; i.giorno = oggi; i.richieste = tutte + 1; return 'ok';
  }
  apri_lavoro(a) {
    if ('p_messaggio' in a || 'p_impronta' in a) {
      if (!this.padrone(a.p_utente)) return 'riservato';
      const v = this.approvazioni.get(a.p_messaggio);
      if (!v || v.utente !== a.p_utente || v.impronta !== a.p_impronta || (this.messaggi && this.messaggi.get(a.p_messaggio) !== a.p_utente)) return 'proposta';
    }
    if (this.rinunciati.has(a.p_turno)) return 'rinunciato'; if (this.elimina(a.p_utente)) return 'eliminazione'; const p = this.persone.get(a.p_utente); if (!p || p.proprietario === null) return 'non_invitato';
    for (const [id, t] of this.turni) if (t.utente === a.p_utente && t.finito && t.visto < this.ora() - 86_400 * S) this.turni.delete(id);
    if (this.turni.has(a.p_turno)) throw new Error('turno già aperto');
    this.turni.set(a.p_turno, { utente: a.p_utente, chiave: null, giorno: this.oggi(), secondi: 0, chiuso: false, finito: false, visto: this.ora() }); return 'ok';
  }
  inizia_chat(a) { const esito = this.prenota_uso({ p_utente: a.p_utente, p_secondi: a.p_secondi, ...(a.p_turno !== undefined ? { p_turno: a.p_turno } : {}) }); return esito === 'ok' ? { esito, classifica: [], consenso: this.permessi.get(a.p_utente) ?? {} } : { esito }; }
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
  ancora(a) {
    const v = this.permessi.get(this.turni.get(a.p_turno)?.utente ?? a.p_utente);
    return !a.p_consenso || !v || a.p_consenso.every(x => v.permessi.includes(x));
  }
  prenota_modello_chiave(a) {
    if (!this.ancora(a)) return 'annullata';
    if (!this.vivo(a.p_turno)) { this.pause(a.p_pause); return 'annullata'; }
    this.turni.get(a.p_turno).visto = this.ora(); return this.prenota_modello(a);
  }
  prenota_ricerca(a) {
    const p = this.persone.get(a.p_utente); if (!p || p.proprietario === null) return { limite: true };
    const r = this.rigaUso(a.p_utente, this.oggi()); if (a.p_prima && (r?.ricerche ?? 0) >= (p.proprietario ? 62 : 10)) return { limite: true };
    const id = this.prenota_modello(a); if (id === null) return {}; if (a.p_prima && r) r.ricerche++; return { id };
  }
  prenota_ricerca_chiave(a) {
    if (!this.ancora(a)) return { annullata: true };
    const t = this.turni.get(a.p_turno); if (!this.vivo(a.p_turno) || !this.chiavi.find((k) => k.id === t.chiave).web) { this.pause(a.p_pause); return { annullata: true }; }
    t.visto = this.ora(); return this.prenota_ricerca({ ...a, p_utente: t.utente });
  }
  restituisci_uso(a) { const r = this.rigaUso(a.p_utente, a.p_giorno); if (r) r.secondi = Math.max(0, r.secondi + a.p_delta); else if (a.p_delta > 0) this.uso.set(`${a.p_utente}|${a.p_giorno}`, { secondi: a.p_delta, richieste: 0, ricerche: 0, minuto: -1, delMinuto: 0 }); this.pause(a.p_pause); return null; }
  correggi_uso(a) { return this.restituisci_uso({ ...a, p_giorno: this.oggi() }); }
  metti_in_pausa(a) { this.pause(a.p_pause); return null; }
  registra_esiti() { return null; }
  chiudi_api(a) {
    const t = this.turni.get(a.p_turno); let esce = false;
    if (t && !t.chiuso) {
      esce = Boolean(a.p_consegna && this.vivo(a.p_turno)); t.chiuso = true; t.finito = !esce; t.visto = this.ora();
      if (!esce) this.restituisci_uso({ p_utente: t.utente, p_delta: -t.secondi, p_pause: {}, p_giorno: t.giorno });
    }
    this.pause(a.p_pause); return esce;
  }
  fine_turno({ p_turno, p_delta = null, p_pause = {} }) {
    const t = this.turni.get(p_turno); if (!t) this.rinunciati.add(p_turno);
    else if (!t.finito) { const delta = p_delta ?? (t.chiuso ? 0 : -t.secondi); Object.assign(t, { chiuso: true, finito: true, visto: this.ora() }); this.restituisci_uso({ p_utente: t.utente, p_delta: delta, p_pause: {}, p_giorno: t.giorno }); }
    this.pause(p_pause); return null;
  }
  /** Come PostgREST: funzione sconosciuta o argomenti con nomi diversi = 404; errore della funzione = 400, senza cambiare nulla. */
  chiama(nome, a) {
    const extra = nome === 'prenota_modello' ? ['p_consenso?', 'p_utente?']
      : ['prenota_modello_chiave', 'prenota_ricerca_chiave'].includes(nome) ? ['p_consenso?'] : [];
    const vuole = FIRME[nome]?.concat(extra); if (!vuole || vuole.some((x) => !x.endsWith('?') && !(x in a)) || Object.keys(a).some((x) => !vuole.includes(x) && !vuole.includes(`${x}?`))) return { stato: 404, corpo: null };
    const prima = structuredClone([this.chiavi, this.turni, this.usoApi, this.uso, this.modelli, this.imp, this.eliminazioni, this.rinunciati, this.approvazioni]);
    // Come now() in PostgreSQL: l'ora è una per tutta la transazione, anche a cavallo della mezzanotte.
    const vera = this.ora, adesso = vera(); this.ora = () => adesso;
    try { return { stato: 200, corpo: this[nome](a) }; } catch (e) { [this.chiavi, this.turni, this.usoApi, this.uso, this.modelli, this.imp, this.eliminazioni, this.rinunciati, this.approvazioni] = prima; return { stato: 400, corpo: { message: e.message } }; } finally { this.ora = vera; }
  }
}
export const FIRME = {
  approvazione_di: ['p_utente', 'p_messaggio', 'p_impronta', 'p_repo', 'p_dati'],
  crea_chiave: ['p_utente', 'p_nome', 'p_impronta', 'p_coda', 'p_ricordi', 'p_web'], elenca_chiavi: ['p_utente'], annulla_chiave: ['p_utente', 'p_id'], chiave_esiste: ['p_impronta'], stato_turni: ['p_utente', 'p_chiave'],
  prepara_eliminazione: ['p_utente', 'p_tentativo'], rinuncia_eliminazione: ['p_tentativo'], apri_chiave: ['p_turno', 'p_impronta', 'p_massimo', 'p_secondi', 'p_argomento', 'p_versione?'],
  prenota_modello_chiave: ['p_turno', 'p_candidati', 'p_pause'], prenota_ricerca_chiave: ['p_turno', 'p_prima', 'p_candidati', 'p_pause'], chiudi_api: ['p_turno', 'p_pause', 'p_consegna'], fine_turno: ['p_turno', 'p_delta?', 'p_pause?'],
  apri_lavoro: ['p_utente', 'p_turno', 'p_messaggio?', 'p_impronta?'], prenota_uso: ['p_utente', 'p_secondi', 'p_turno?'], inizia_chat: ['p_utente', 'p_secondi', 'p_argomento', 'p_esiti', 'p_testo?', 'p_turno?'],
  prenota_modello: ['p_candidati', 'p_pause'], metti_in_pausa: ['p_pause'],
  restituisci_uso: ['p_utente', 'p_delta', 'p_pause', 'p_giorno'], correggi_uso: ['p_utente', 'p_delta', 'p_pause'], registra_esiti: ['p_esiti'],
};
