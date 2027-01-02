import { readFileSync } from 'node:fs';
// Supabase e fornitori AI finti, solo per le prove. Nessuna chiamata esce dal computer.
import { createServer } from 'node:http';
import { DbApi } from '../aiuti/db-api.mjs';

const utente = { id: '00000000-0000-4000-8000-00000000000a', aud: 'authenticated', role: 'authenticated', email: 'prova@esempio.it', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: utente.id, exp: 4102444800, role: 'authenticated' })}.firma`;
let contatore = 0;
/** Il database delle chiavi, uno per ogni giro di prove. */
function apiDi(stato, id) { if (!stato.api) { stato.api = new DbApi(); stato.api.persone.set(id, { proprietario: true }); stato.api.piano = 1e9; Object.assign(stato.api.imp, { giornoMax: 1e9, minutoMax: 1e9 }); } return stato.api; }

export const stato = { consenso: { permessi: ['gemini'], versione: 2 }, sculture: {}, hf: { sonno: true, conto: { name: 'prova', isPro: false, canPay: false }, lavori: {}, eventi: {}, foto: [], dura: 6000 }, create: [], conversazioni: [], messaggi: [], uso: 0, esiti: [], giudizi: [], riletture: [], viste: [], schede: [], compilazioni: 0, disegni: [], chiamate: [], pause: {}, tuttiEsauriti: false, eliminato: false, rami: [], pr: [], idRepo: 900000007, github: [], ricordi: [], richiesteAi: [], ricerche: [], trascrizioni: [], whisperRotto: false, groqWebEsaurito: false, inviti: ['amico@esempio.it'], account: {}, codici: [] };
let attuale = 'prova@esempio.it';
const sessione = () => ({ access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { ...utente, email: attuale } });
const no = { 'x-supabase-api-version': '2024-01-01' };

export const server = createServer(async (req, res) => {
  const parti = []; for await (const p of req) parti.push(p);
  const grezzo = Buffer.concat(parti);
  const u = new URL(req.url, 'http://x');
  const j = () => { try { return JSON.parse(grezzo.toString()); } catch { return null; } };
  const dai = (corpo, codice = 200, testate = {}) => {
    res.writeHead(codice, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'x-supabase-api-version', ...testate });
    res.end(codice === 204 || codice === 201 && corpo === null ? '' : JSON.stringify(corpo));
  };
  if (req.method === 'OPTIONS') return dai({});
  const p = u.pathname, uno = String(req.headers.accept).includes('vnd.pgrst.object');
  if (p === '/auth/v1/otp') { stato.codici.push(['otp', j().email, j().create_user]); return j().email === 'prova@esempio.it' || stato.account[j().email] ? dai({}) : dai({ code: 'otp_disabled', message: 'x' }, 422, no); }
  if (p === '/auth/v1/resend') { stato.codici.push(['resend', j().email]); return dai({}); }
  if (p === '/auth/v1/signup') {
    const { email, password } = j();
    if (!stato.inviti.includes(email)) return dai({ code: 'hook_error', message: 'non_invitato' }, 403, no);
    stato.account[email] = { password, confermato: false }; return dai({ ...utente, email, identities: [{ id: '1' }] });
  }
  if (p === '/auth/v1/token') {
    if (u.searchParams.get('grant_type') === 'refresh_token') return dai(sessione());
    const { email, password } = j(), a = stato.account[email];
    if (!a || a.password !== password) return dai({ code: 'invalid_credentials', message: 'x' }, 400, no);
    if (!a.confermato) return dai({ code: 'email_not_confirmed', message: 'x' }, 400, no);
    attuale = email; return dai(sessione());
  }
  if (p === '/auth/v1/verify') {
    if (j().token !== '123456') return dai({ code: 403, error_code: 'otp_expired', msg: 'x' }, 403, no);
    attuale = j().email; stato.account[attuale] = { ...stato.account[attuale], confermato: true }; return dai(sessione());
  }
  if (p === '/auth/v1/user' && req.method === 'PUT') { stato.account[attuale].password = j().password; return dai({ ...utente, email: attuale }); }
  if (p === '/auth/v1/user') return req.headers.authorization === `Bearer ${token}` ? dai({ ...utente, email: attuale }) : dai({}, 401);
  if (p === '/rest/v1/inviti') {
    if (req.headers.apikey !== 'sb_secret_prova') return dai({}, 403);
    if (req.method === 'POST') { stato.inviti.unshift(j().email); return dai(null, 201); }
    if (req.method === 'DELETE') { stato.inviti = stato.inviti.filter((e) => e !== u.searchParams.get('email').slice(3)); return dai(null, 204); }
    return dai(stato.inviti.map((email) => ({ email })));
  }
  if (p === '/auth/v1/logout') return dai(null, 204);
  if (p.startsWith('/auth/v1/admin/users/')) { stato.eliminato = req.headers.apikey === 'sb_secret_prova'; return dai({}); }
  if (p.startsWith('/rest/v1/rpc/')) {
    if (req.headers.apikey !== 'sb_secret_prova') return dai({}, 403);
    const a = j();
    // Il turno dell'app sta nello stesso modello dei programmi: chi elimina l'account lo aspetta.
    if (a.p_turno && /(prenota_uso|inizia_chat)$/.test(p)) { const r = apiDi(stato, utente.id).chiama('prenota_uso', { p_utente: utente.id, p_secondi: a.p_secondi, p_turno: a.p_turno }); if (r.corpo !== 'ok') return dai(p.endsWith('prenota_uso') ? r.corpo : { esito: r.corpo }, r.stato); }
    if (p.endsWith('prenota_uso')) { stato.uso += a.p_secondi; return dai('ok'); }
    // Esperienza finta: GPT-OSS 120B è nettamente la migliore, così l'ordine è prevedibile.
    const esperienza = ['scrittura', '*'].map((argomento) => ({ argomento, ia: 'GPT-OSS 120B', volte: 60, peso: 60, somma: 58 }));
    if (p.endsWith('inizia_chat')) { stato.uso += a.p_secondi; stato.esiti.push(...a.p_esiti); return dai({ esito: 'ok', classifica: esperienza, consenso: stato.consenso, abilita: /salvia/.test(a.p_testo ?? '') ? [{ id: 'orto', nome: 'Orto', istruzioni: 'Usa le schede.', del: '2026-12-26', voci: [{ titolo: 'Salvia', testo: 'Fiori viola' }] }] : [] }); }
    // Le chiavi per altri programmi: lo stesso modello che `test:sql` confronta con PostgreSQL.
    const api = apiDi(stato, utente.id), nome = p.split('/').at(-1);
    if (['crea_chiave', 'elenca_chiavi', 'annulla_chiave', 'chiave_esiste', 'apri_chiave', 'prenota_modello_chiave', 'prenota_ricerca_chiave', 'chiudi_api', 'fine_turno', 'prepara_eliminazione', 'rinuncia_eliminazione', 'apri_lavoro', 'approvazione_di'].includes(nome)) {
      if (nome === 'approvazione_di') api.messaggi = new Map(stato.messaggi.filter((m) => m.ruolo === 'assistant').map((m) => [m.id, utente.id]));
      if (nome === 'prenota_modello_chiave' && stato.tuttiEsauriti) return dai(null);
      if (nome === 'fine_turno' && a.p_delta && !api.turni.get(a.p_turno)?.finito) stato.uso += a.p_delta;
      if (nome === 'fine_turno') Object.assign(stato.pause, a.p_pause);
      if (nome === 'prepara_eliminazione') { stato.tentativi = (stato.tentativi ?? 0) + 1; if (stato.eliminaLenta) await new Promise((r) => setTimeout(r, stato.eliminaLenta)); }
      if (nome === 'annulla_chiave' && stato.annulloLento) await new Promise((r) => setTimeout(r, stato.annulloLento));
      if (nome === 'apri_chiave') api.permessi.set(utente.id, stato.consenso);
      const r = api.chiama(nome, a); return dai(r.corpo, r.stato);
    }
    if (p.endsWith('elenca_abilita')) return dai([{ id: 'orto', nome: 'Orto', attiva: true, motivo: 'scende da 40 a 2 voci', aggiornata: '2026-12-26T01:00:00Z', controllata: '2026-12-26T02:00:00Z', voci: 40 }]);
    if (p.endsWith('registra_esiti')) { stato.esiti.push(...a.p_esiti); return dai(null, 204); }
    if (p.endsWith('leggi_classifica')) return dai(esperienza);
    if (p.endsWith('prenota_giudizio')) return dai(a.p_candidati[0].id);
    Object.assign(stato.pause, a.p_pause);
    if (p.endsWith('correggi_uso')) { stato.uso += a.p_delta; return dai(null, 204); }
    if (p.endsWith('prenota_scultura')) { const k = a.p_codice, v = stato.sculture[k]; if (v) { if (v.impronta !== a.p_impronta) return dai('diverso'); if (v.stato === 'avviato') return dai('gia'); if (v.fino > Date.now()) return dai('attendi'); v.stato = 'invio'; v.fino = Date.now() + 60_000; v.ripresa = true; v.tentativo = crypto.randomUUID(); return dai(`riprova:${v.tentativo}`); } if (stato.pause[a.p_candidato.id]) return dai('esaurito'); stato.sculture[k] = { impronta: a.p_impronta, stato: 'invio', fino: Date.now() + 60_000, tentativo: crypto.randomUUID() }; stato.uso += a.p_secondi; return dai(`nuovo:${stato.sculture[k].tentativo}`); }
    if (p.endsWith('riprendi_scultura')) { const v = stato.sculture[a.p_codice], si = Boolean(v && v.tentativo === a.p_tentativo && v.stato === 'invio' && v.ripresa && v.fino > Date.now()); if (si) Object.assign(v, { ripresa: false, fino: Date.now() + 60_000 }); return dai(si); }
    if (p.endsWith('segna_scultura')) { const v = stato.sculture[a.p_codice]; if (v?.tentativo !== a.p_tentativo) return dai(null, 204); if (a.p_esito === 'rifiutato') { if (v) { delete stato.sculture[a.p_codice]; stato.uso -= a.p_secondi; } } else if (v) Object.assign(v, { stato: a.p_esito, fino: Date.now() + 1_000 }); return dai(null, 204); }
    if (p.endsWith('leggi_consenso')) return dai(stato.consenso);
    if (p.endsWith('cambia_consenso')) { stato.consenso = { permessi: [...new Set([...(stato.consenso.versione === a.p_versione ? stato.consenso.permessi : a.p_base ?? stato.consenso.permessi), ...a.p_concedi])].filter((x) => !a.p_togli.includes(x)), versione: a.p_versione }; return dai(stato.consenso); }
    if (p.endsWith('prenota_modello')) return dai(a.p_candidati.find((c) => !stato.pause[c.id] && !stato.pause[`fornitore:${c.fornitore}`])?.id ?? null);
    if (p.endsWith('metti_in_pausa') || p.endsWith('salva_ricerca')) return dai(null, 204);
    if (p.endsWith('prenota_ricerca')) { const id = a.p_candidati.find((c) => !stato.pause[c.id])?.id; return dai(id ? { id } : {}); }
  }
  if (p === '/rest/v1/progetti') {
    const lista = stato.progetti ??= [];
    if (req.method === 'GET') return dai(lista);
    if (req.method === 'POST') {
      const progetto = { ...j(), id: crypto.randomUUID(), versione: 1 };
      lista.push(progetto);
      return dai(uno ? progetto : [progetto], 201);
    }
    const progetto = lista.find(x => 'eq.' + x.id === u.searchParams.get('id') && 'eq.' + x.versione === u.searchParams.get('versione'));
    if (!progetto) return dai([]);
    if (req.method === 'PATCH') Object.assign(progetto, j(), { versione: progetto.versione + 1 });
    if (req.method === 'DELETE') lista.splice(lista.indexOf(progetto), 1);
    return dai(uno ? progetto : [progetto]);
  }
  if (p === '/rest/v1/conversazioni') {
    if (req.method === 'GET') return dai([...stato.conversazioni].reverse());
    if (req.method === 'POST') { const c = { id: crypto.randomUUID(), ...j() }; stato.conversazioni.push(c); return dai(uno ? c : [c], 201); }
    if (req.method === 'PATCH') { const id = u.searchParams.get('id').slice(3); Object.assign(stato.conversazioni.find((c) => c.id === id) ?? {}, j()); return dai(null, 204); }
    if (req.method === 'DELETE') { const id = u.searchParams.get('id').slice(3); stato.conversazioni = stato.conversazioni.filter((c) => c.id !== id); return dai(null, 204); }
    return dai(null, 204);
  }
  if (p === '/rest/v1/messaggi') {
    if (req.method === 'POST') { const m = { id: ++contatore, ...j() }; stato.messaggi.push(m); return dai(uno ? { id: m.id } : [m], 201); }
    if (req.method === 'DELETE') { const id = Number(u.searchParams.get('id').slice(3)); stato.messaggi = stato.messaggi.filter((m) => m.id !== id); return dai(null, 204); }
    return dai(stato.messaggi.filter((m) => m.conversazione === u.searchParams.get('conversazione').slice(3)));
  }
  if (p === '/rest/v1/approvazioni') { const con = u.searchParams.get('messaggio').slice(4, -1).split(',').map(Number); return dai([...apiDi(stato, utente.id).approvazioni].filter(([k]) => con.includes(k)).map(([messaggio, v]) => ({ messaggio, repo: v.repo }))); }
  if (p === '/rest/v1/ricordi') {
    const id = Number(u.searchParams.get('id')?.replace(/^\w+\./, ''));
    if (req.method === 'POST') { for (const r of [j()].flat()) stato.ricordi.unshift({ id: ++contatore, ...r }); return dai(null, 201); }
    if (req.method === 'PATCH') { Object.assign(stato.ricordi.find((r) => r.id === id), j()); return dai(null, 204); }
    if (req.method === 'DELETE') { stato.ricordi = u.searchParams.get('id').startsWith('gt.') ? [] : stato.ricordi.filter((r) => r.id !== id); return dai(null, 204); }
    return dai(stato.ricordi);
  }
  if (p === '/rest/v1/profili') return dai({ piano: 'free', piani: { secondi_giorno: 7200 } });
  if (p === '/rest/v1/uso_giornaliero') return dai([{ secondi: stato.uso, ricerche: 4 }]);
  if (p === '/rest/v1/uso_modelli') return dai([]);
  if (p === '/user/repos' && req.method === 'POST') { const r = j(); stato.github.push(['POST', p, r]); stato.create.push({ id: 900000020, full_name: `gianpaolobol/${r.name}`, private: r.private, description: r.description, owner: { login: 'gianpaolobol' }, default_branch: 'main', pushed_at: '2026-12-26T00:00:00Z' }); return dai({ full_name: `gianpaolobol/${r.name}`, html_url: `https://github.com/gianpaolobol/${r.name}` }, 201); }
  if (p === '/graphql') { const { di, nome } = j().variables, r = stato.create.find((x) => x.full_name === `${di}/${nome}`); return dai({ data: { repository: r ? { databaseId: r.id, isPrivate: r.private, description: r.description, owner: r.owner, defaultBranchRef: { target: { oid: 'c'.repeat(40) } } } : null } }); }
  if (p.endsWith('/dispatches')) { stato.github.push(['POST', p, j()]); return dai(null, 204); }
  if (p.endsWith('/workflows/pubblica-app.yml/runs')) return dai({ workflow_runs: stato.github.filter(([, v]) => v.endsWith('/dispatches')).map(([, , c]) => ({ display_title: `Pubblica ${c.inputs.repo} · ${c.inputs.segno}`, status: 'completed', conclusion: 'success', html_url: 'https://github.com/x' })) });
  { const mia = stato.create.find((r) => p === `/repos/${r.full_name}`); if (mia) return dai(mia); }
  if (p.startsWith('/api/whoami') || p.startsWith('/api/spaces/') || p.startsWith('/gradio_api/')) {
    if (req.headers.authorization !== 'Bearer chiave-hf-prova') return dai({}, 401);
    const h = stato.hf, m = /^\/gradio_api\/call\/(\w+)(?:\/(ev-\d+))?$/.exec(p);
    if (p === '/api/whoami-v2') return dai(h.conto);
    if (p === '/api/spaces/prova/officina-3d') return dai({ id: 'prova/officina-3d', private: true, host: 'https://prova-officina-3d.hf.space' });
    if (p === '/api/spaces/prova/officina-3d/runtime') return dai({ stage: h.sonno ? 'SLEEPING' : 'RUNNING', hardware: { current: h.sonno ? null : 'zero-a10g', requested: 'zero-a10g' } });
    if (p === '/gradio_api/info') { h.sonno = false; return dai({}); }
    if (m && req.method === 'POST') {
      const [codice, foto, opzioni] = j().data, id = `ev-${10000000 + ++contatore}`;
      if (m[1] === 'avvia') { h.foto.push(foto.slice(0, 23)); h.lavori[codice] ??= { opzioni, da: Date.now() }; }
      h.eventi[id] = [m[1], codice]; return dai({ event_id: id });
    }
    if (m) {
      const [, codice] = h.eventi[m[2]], l = h.lavori[codice], fatto = l && Date.now() - l.da > h.dura;
      const v = m[1] === 'file' ? { path: `/tmp/officina-x/${codice}.maglia` } : !l ? { stato: 'sconosciuto', secondi: 0 } : l.opzioni.seme === 3 ? { stato: 'quota', messaggio: 'i minuti gratuiti di scheda video di oggi sono finiti' } : fatto ? { stato: 'pronto', rapporto: { dimensioni: [40, 30, 60], volume: 72000, triangoli: 12, pezzi: 1, chiuso: true, tempi_s: { scheda_video: 20 } } } : { stato: 'lavoro', secondi: 1 };
      res.writeHead(200, { 'content-type': 'text/event-stream' }); return res.end(`event: complete\ndata: ${JSON.stringify([v])}\n\n`);
    }
    if (p.startsWith('/gradio_api/file=/tmp/officina-x/')) { res.writeHead(200, { 'content-type': 'application/octet-stream' }); return res.end(Buffer.from(readFileSync('tests/dati/maglia-officina.b64', 'utf8'), 'base64')); }
  }
  if (p === '/user/repos') return dai([...stato.create, { id: 900000007, full_name: 'gianpaolobol/penna-viva', owner: { login: 'gianpaolobol' }, private: true, description: 'App per scrivere libri', pushed_at: '2026-12-20T00:00:00Z' }, { id: 900000008, full_name: 'gianpaolobol/girello', owner: { login: 'gianpaolobol' }, private: false, description: 'Display a palette', pushed_at: '2026-12-19T00:00:00Z' }]);
  // Come GitHub: un ramo nasce una volta sola, e le pull request si ritrovano dal ramo.
  if (p.endsWith('/git/refs') && req.method === 'POST' && stato.rami.includes(j().ref)) return dai({ message: 'Reference already exists' }, 422);
  if (p.endsWith('/pulls') && req.method === 'GET' && u.searchParams.has('head')) return dai(stato.pr.filter((x) => `gianpaolobol:${x.head}` === u.searchParams.get('head')));
  if (p.endsWith('/git/refs') && req.method === 'POST') stato.rami.push(j().ref);
  if (p.startsWith(`/repositories/${stato.idRepo}/`) && p.endsWith('/pulls') && req.method === 'POST') { const x = { number: 12 + stato.pr.length, html_url: `https://github.com/gianpaolobol/penna-viva/pull/${12 + stato.pr.length}`, head: j().head }; stato.pr.push(x); stato.github.push([req.method, p, j()]); return dai(x, 201); }
  if ((p.startsWith('/repos/') || p.startsWith(`/repositories/${stato.idRepo}/`)) && req.method !== 'GET') { stato.github.push([req.method, p, j()]); return dai(p.endsWith('/pulls') ? { number: 12, html_url: 'https://github.com/gianpaolobol/penna-viva/pull/12' } : {}, 201); }
  if (p === '/repos/gianpaolobol/penna-viva') return dai({ id: stato.idRepo, owner: { login: 'gianpaolobol' }, private: true, default_branch: 'main' });
  if (p === `/repositories/${stato.idRepo}/commits`) return dai([{ sha: 'abc', commit: { message: 'ultimo', author: { date: '2026-12-20T00:00:00Z' } } }]);
  if (p.includes('/git/ref/')) return dai({ object: { sha: 'abc' } });
  if (p.includes('/contents/STATO.md') && u.searchParams.has('ref')) return dai({ sha: 'f1', encoding: 'base64', content: Buffer.from('Fase: beta. CONTENUTO-REPO\n').toString('base64') });
  if (p.includes('/git/trees/')) return dai({ tree: [{ path: 'STATO.md', type: 'blob', size: 40 }] });
  if (p.includes('/contents/STATO.md')) { res.writeHead(200); return res.end('Fase: beta. CONTENUTO-REPO'); }
  if (p.endsWith('/commits') || p.endsWith('/pulls') || p === '/search/code') return dai(p === '/search/code' ? { items: [] } : []);
  if (p.endsWith('/audio/transcriptions')) { stato.chiamate.push('whisper'); const m = grezzo.toString('latin1'); stato.trascrizioni.push(Object.fromEntries(['model', 'language', 'prompt'].map((k) => [k, new RegExp(`name="${k}"\\r\\n\\r\\n([^\\r]*)`).exec(m)?.[1]])));
    if (stato.whisperRotto) return dai({}, 500);
    return dai({ text: 'Che tempo fa di solito a dicembre a Bologna?', duration: 3.2 }); }
  if (p === '/search') { stato.ricerche.push(['tavily', j().query]); return dai({ results: [{ title: 'Meteo Modena', url: 'https://meteo.example.it/modena', content: 'Previsioni ' + (j().query.match(/\d{1,2} [a-z]+ \d{4}/i)?.[0] ?? 'domani') + ', nuvoloso, massima 9 gradi' }] }); }
  if (p.includes('/ai/run/')) { stato.disegni.push(p.split('/').at(-1)); return dai({ result: { image: readFileSync('assets/icona.png').toString('base64') } }); }
  if (p.endsWith('/chat/completions')) {
    const c = j();
    if (c.tools) {
      stato.ricerche.push(['groq', c.messages.at(-1).content]);
      if (stato.groqWebEsaurito) return dai({}, 429, { 'retry-after': '600' });
      await new Promise((r) => setTimeout(r, 600));
      return dai({ choices: [{ message: { content: '**Stasera in TV**\n\n- Rai 2, 21:30: *Elf Me*【1†L6-L9】\n- Rai 3, 21:15: *Flow*【1†L12】', executed_tools: [{ type: 'browser.open', name: 'browser.open', search_results: { results: [{ url: 'https://www.guidatv.example.it/stasera' }] } }] } }] });
    }
    if (c.messages[0].content.startsWith('Controlli la risposta')) { stato.riletture.push(c.messages[1].content); const scarsa = c.messages[1].content.includes('Risposta scarsa'); return dai({ choices: [{ message: { content: JSON.stringify({ voto: scarsa ? 2 : 8, difetto: scarsa ? 'generica' : 'nessuno', argomento: 'scrittura' }) } }] }); }
    if (String(c.messages.at(-1).content).startsWith('Quanto dura una bobina')) { stato.chiamate.push(c.model); return dai({ choices: [{ message: { content: c.messages[0].content.includes('troppo generica') ? 'Una bobina da 1 kg dura circa 330 metri.' : 'Risposta scarsa.' } }] }); }
    if (c.messages[0].content.startsWith('Valuti con severità')) { stato.giudizi.push(c.messages[1].content); return dai({ choices: [{ message: { content: '{"voto": 8, "argomento": "scrittura"}' } }] }); }
    stato.chiamate.push(c.model); stato.richiesteAi.push(c);
    await new Promise((r) => setTimeout(r, 900));
    if (stato.tuttiEsauriti) return dai({}, 429, { 'retry-after': '60' });
    if (c.model === 'openai/gpt-oss-120b') return dai({}, 429, { 'retry-after': '90' });
    if (String(c.messages.at(-1).content).startsWith('Modifica') && JSON.stringify(c.messages).includes('CONTENUTO-REPO')) return dai({ choices: [{ message: { content: 'Aggiorno la fase del progetto.\n\n<<<MODIFICA STATO.md\n<<<CERCA\nFase: beta.\n<<<SOSTITUISCI\nFase: pubblicata.\n<<<FINE' } }] });
    if (JSON.stringify(c.messages).includes('massima 9 gradi')) return dai({ choices: [{ message: { content: 'Domani a Modena nuvole, massima 9 gradi.' } }] });
    if (JSON.stringify(c.messages).includes('CONTENUTO-REPO')) return dai({ choices: [{ message: { content: 'Penna Viva è in beta, secondo `STATO.md`.' } }] });
    if (String(c.messages.at(-1).content).startsWith('Da gennaio')) return dai({ choices: [{ message: { content: 'Buon lavoro nella nuova sede.\n\n<<<RICORDA fatto: Da gennaio il laboratorio è in via Emilia' } }] });
    if (String(c.messages.at(-1).content).startsWith('Racconta')) return dai({ choices: [{ message: { content: `INIZIO della storia.\n\n${Array.from({ length: 30 }, (_, i) => `Capitolo ${i + 1}: succede qualcosa che occupa almeno una riga intera sullo schermo.`).join('\n\n')}\n\nFINE della storia.` } }] });
    const ultimo = c.messages.at(-1).content, detto = Array.isArray(ultimo) ? ultimo[0].text : ultimo; if (Array.isArray(ultimo)) stato.viste.push([c.model, ultimo[1].image_url.url.slice(0, 23)]); if (/file allegato/.test(detto)) stato.schede.push(c.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n'));
    const opere = [[/mappa di questo giro/, '<<<MAPPA Giro di prova\nzona: Vergato, Bologna\nmezzo: piedi\nkm: 9\ntappa: Stazione | Partenza\ntappa: Chiesa di Prova\ntappa: Luogo Inesistente\ntappa: Stazione | Arrivo\n<<<FINE'], [/^Disegna la pianta/, '<<<DISEGNO Casa di prova\nunita m\nmuro 0,0 8,0 8,6 0,6 0,0 0.30\nmuro 5,0 5,6 0.10\nporta 5,1.5 0.8 verso 6,1.5\nporta 2.5,0 0.9 verso 2.5,2\nfinestra 0,3 1.4\nfinestra 8,4 1.2\nambiente "Soggiorno" 2.5,3\nambiente "Camera" 6.5,3\nquota 0,0 8,0 -1\n<<<FINE'], [/^Sposta la camera/, '<<<RITOCCO Porte rosse\nseleziona layer=PORTE\ncambia colore rosso\nsostituisci "Camera" "Studio"\n<<<FINE'], [/^Aggiungi/, '<<<RITOCCO Tavolo\nlayer ARREDI verde\nrettangolo 1,4 1.8 0.9\n<<<FINE'], [/^Vettorializza/, '<<<DISEGNO Logo\nricalca larghezza=100 colori=2\n<<<FINE'], [/^Fammi un STL/, '<<<SOLIDO Logo in rilievo\nlinear_extrude(3) immagine_contorno(larghezza=60);\n<<<FINE'], [/^Crea un documento/, '<<<DOCUMENTO Verbale di cantiere\n# Verbale di cantiere\n\nPresenti: [da completare]\n\n| Voce | Importo |\n|---|---|\n| Scavo | € 120,00 |\n<<<FINE'], [/^Prepara un foglio/, '<<<FOGLIO Spese\n# Spese\n| Voce | Importo € |\n|---|---|\n| Pane | 3,50 |\n| Latte | 1,20 |\n| Totale | =SOMMA(B2:B3) |\n<<<FINE'],
      [/^Crea un modello 3D/, '<<<SOLIDO Targhetta\nlargo = 60; // mm\ndifference(){ cube([largo,20,4]); translate([6,10,-1]) cylinder(d=4,h=6); translate([34,10,2.5]) linear_extrude(3) text("Gian", size=9, halign="center", valign="center"); }\n<<<FINE'], [/^Il modello 3D .* Correggilo/, 'Corretto.\n<<<SOLIDO Cubo\ncube(10);\n<<<FINE'], [/^Crea un pezzo sbagliato/, '<<<SOLIDO Cubo\ncubo(10);\n<<<FINE'], [/^Disegna/, '<<<IMMAGINE quadrata Bosco\nA quiet forest\n<<<FINE']];
    // La prima AI inventa un campo: la struttura la scarta e ne chiede un'altra.
    if (/^Accorcia il titolo/.test(detto)) return dai({ choices: [{ message: { content: `Ecco la proposta.\n\n<<<PAGINA Annuncio\n${stato.compilazioni++ ? '[[Titolo]]\nVaso in PLA\n[[Prezzo]]\n12,50' : '[[Sottotitolo]]\nVaso'}\npassi:\n1. Controlla e premi Salva\n<<<FINE` } }] });
    const opera = opere.find(([r]) => r.test(detto)); if (opera) return dai({ choices: [{ message: { content: `Ecco fatto.\n\n${opera[1]}` } }] });
    const voce = c.messages[0].content.includes('ad alta voce');
    return dai({ choices: [{ message: { content: voce ? 'Di solito fa freddo e umido, con nebbia frequente e massime sotto i dieci gradi.'
      : '## Tre passi\n\nPer un **sollecito gentile** conviene:\n\n- ricordare la data della fattura\n- chiedere se manca qualcosa\n- proporre una nuova scadenza\n\n| Quando | Tono |\n|---|---|\n| Primo invio | **Cordiale** |\n| Dopo 15 giorni | Fermo |\n\nVedi la [guida](https://example.com/guida).\n\n```\nOggetto: Fattura 12, un promemoria\n```' } }] });
  }
  dai({ manca: p }, 404);
});
