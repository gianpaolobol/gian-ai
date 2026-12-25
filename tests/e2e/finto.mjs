// Supabase e fornitori AI finti, solo per le prove. Nessuna chiamata esce dal computer.
import { createServer } from 'node:http';

const utente = { id: '00000000-0000-0000-0000-00000000000a', aud: 'authenticated', role: 'authenticated', email: 'prova@esempio.it', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: utente.id, exp: 4102444800, role: 'authenticated' })}.firma`;
let contatore = 0;
export const stato = { conversazioni: [], messaggi: [], uso: 0, chiamate: [], pause: {}, tuttiEsauriti: false, eliminato: false, github: [], ricordi: [], richiesteAi: [] };

export const server = createServer(async (req, res) => {
  const parti = []; for await (const p of req) parti.push(p);
  const grezzo = Buffer.concat(parti);
  const u = new URL(req.url, 'http://x');
  const j = () => { try { return JSON.parse(grezzo.toString()); } catch { return null; } };
  const dai = (corpo, codice = 200, testate = {}) => {
    res.writeHead(codice, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', ...testate });
    res.end(codice === 204 || codice === 201 && corpo === null ? '' : JSON.stringify(corpo));
  };
  if (req.method === 'OPTIONS') return dai({});
  const p = u.pathname, uno = String(req.headers.accept).includes('vnd.pgrst.object');
  if (p === '/auth/v1/otp') return dai({});
  if (p === '/auth/v1/verify') return j().token === '123456'
    ? dai({ access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: utente })
    : dai({ code: 403, error_code: 'otp_expired', msg: 'x' }, 403, { 'x-supabase-api-version': '2024-01-01' });
  if (p === '/auth/v1/user') return req.headers.authorization === `Bearer ${token}` ? dai(utente) : dai({}, 401);
  if (p === '/auth/v1/logout') return dai(null, 204);
  if (p.startsWith('/auth/v1/admin/users/')) { stato.eliminato = req.headers.apikey === 'sb_secret_prova'; return dai({}); }
  if (p.startsWith('/rest/v1/rpc/')) {
    if (req.headers.apikey !== 'sb_secret_prova') return dai({}, 403);
    const a = j();
    if (p.endsWith('prenota_uso')) { stato.uso += a.p_secondi; return dai('ok'); }
    Object.assign(stato.pause, a.p_pause);
    if (p.endsWith('correggi_uso')) { stato.uso += a.p_delta; return dai(null, 204); }
    if (p.endsWith('prenota_modello')) return dai(a.p_candidati.find((c) => !stato.pause[c.id] && !stato.pause[`fornitore:${c.fornitore}`])?.id ?? null);
    if (p.endsWith('metti_in_pausa')) return dai(null, 204);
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
  if (p === '/rest/v1/ricordi') {
    const id = Number(u.searchParams.get('id')?.replace(/^\w+\./, ''));
    if (req.method === 'POST') { for (const r of [j()].flat()) stato.ricordi.unshift({ id: ++contatore, ...r }); return dai(null, 201); }
    if (req.method === 'PATCH') { Object.assign(stato.ricordi.find((r) => r.id === id), j()); return dai(null, 204); }
    if (req.method === 'DELETE') { stato.ricordi = u.searchParams.get('id').startsWith('gt.') ? [] : stato.ricordi.filter((r) => r.id !== id); return dai(null, 204); }
    return dai(stato.ricordi);
  }
  if (p === '/rest/v1/profili') return dai({ piano: 'free', piani: { secondi_giorno: 7200 } });
  if (p === '/rest/v1/uso_giornaliero') return dai([{ secondi: stato.uso }]);
  if (p === '/rest/v1/uso_modelli') return dai([]);
  if (p === '/user/repos') return dai([{ id: 900000007, full_name: 'prova/penna-viva', private: true, description: 'App per scrivere libri', pushed_at: '2026-12-20T00:00:00Z' }, { id: 900000008, full_name: 'prova/girello', private: false, description: 'Display a palette', pushed_at: '2026-12-19T00:00:00Z' }]);
  if (p.startsWith('/repos/') && req.method !== 'GET') { stato.github.push([req.method, p, j()]); return dai(p.endsWith('/pulls') ? { number: 12, html_url: 'https://github.com/prova/penna-viva/pull/12' } : {}, 201); }
  if (p === '/repos/prova/penna-viva') return dai({ id: 900000007, private: true, default_branch: 'main' });
  if (p.includes('/git/ref/')) return dai({ object: { sha: 'abc' } });
  if (p.includes('/contents/STATO.md') && u.searchParams.has('ref')) return dai({ sha: 'f1', encoding: 'base64', content: Buffer.from('Fase: beta. CONTENUTO-REPO\n').toString('base64') });
  if (p.includes('/git/trees/')) return dai({ tree: [{ path: 'STATO.md', type: 'blob', size: 40 }] });
  if (p.includes('/contents/STATO.md')) { res.writeHead(200); return res.end('Fase: beta. CONTENUTO-REPO'); }
  if (p.endsWith('/commits') || p.endsWith('/pulls') || p === '/search/code') return dai(p === '/search/code' ? { items: [] } : []);
  if (p.endsWith('/audio/transcriptions')) { stato.chiamate.push('whisper'); return dai({ text: 'Che tempo fa di solito a dicembre a Bologna?', duration: 3.2 }); }
  if (p.endsWith('/chat/completions')) {
    const c = j(); stato.chiamate.push(c.model); stato.richiesteAi.push(c);
    await new Promise((r) => setTimeout(r, 900));
    if (stato.tuttiEsauriti) return dai({}, 429, { 'retry-after': '60' });
    if (c.model === 'openai/gpt-oss-120b') return dai({}, 429, { 'retry-after': '90' });
    if (c.messages.at(-1).content.startsWith('Modifica') && JSON.stringify(c.messages).includes('CONTENUTO-REPO')) return dai({ choices: [{ message: { content: 'Aggiorno la fase del progetto.\n\n<<<MODIFICA STATO.md\n<<<CERCA\nFase: beta.\n<<<SOSTITUISCI\nFase: pubblicata.\n<<<FINE' } }] });
    if (JSON.stringify(c.messages).includes('CONTENUTO-REPO')) return dai({ choices: [{ message: { content: 'Penna Viva è in beta, secondo `STATO.md`.' } }] });
    if (c.messages.at(-1).content.startsWith('Da gennaio')) return dai({ choices: [{ message: { content: 'Buon lavoro nella nuova sede.\n\n<<<RICORDA fatto: Da gennaio il laboratorio è in via Emilia' } }] });
    const voce = c.messages[0].content.includes('ad alta voce');
    return dai({ choices: [{ message: { content: voce ? 'Di solito fa freddo e umido, con nebbia frequente e massime sotto i dieci gradi.'
      : '## Tre passi\n\nPer un **sollecito gentile** conviene:\n\n- ricordare la data della fattura\n- chiedere se manca qualcosa\n- proporre una nuova scadenza\n\n| Quando | Tono |\n|---|---|\n| Primo invio | **Cordiale** |\n| Dopo 15 giorni | Fermo |\n\nVedi la [guida](https://example.com/guida).\n\n```\nOggetto: Fattura 12, un promemoria\n```' } }] });
  }
  dai({ manca: p }, 404);
});
