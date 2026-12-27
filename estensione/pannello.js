/*
 * Il pannello mostra Gian AI, la stessa del sito e con lo stesso accesso, e fa da ponte con la pagina aperta.
 * Fa solo due cose, chieste da Gian AI: leggere la pagina e scriverci ciò che l'utente ha approvato. Non conserva nulla, non ha chiavi
 * e non parla con altri: il testo della pagina va solo a Gian AI. Non preme mai i tasti del sito.
 */
const APP = 'https://gian-ai.expo.app';
const $ = (id) => document.getElementById(id), app = $('app'), dove = $('dove'), esito = $('esito'), vede = $('vede');
const el = (tipo, testo, classe) => { const e = document.createElement(tipo); e.textContent = testo; if (classe) e.className = classe; return e; };
const tasto = (testo, fa, pieno) => { const b = el('button', testo, pieno ? 'pieno' : ''); b.type = 'button'; b.addEventListener('click', fa); return b; };
const mostra = (...x) => { esito.replaceChildren(...x); esito.hidden = !x.length; };
const TOCCA = 'Clicca l’icona di Gian AI in alto a destra in Chrome: così vedo questa pagina.';
let occupato = false, compilata = null, detta = null;

/** La scheda davanti e se si può leggere. Senza permesso Chrome non dice nemmeno l'indirizzo. */
async function scheda() {
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!t?.id) return { no: 'niente' };
  if (!t.url) return { no: 'permesso' };
  let u; try { u = new URL(t.url); } catch { return { no: 'niente' }; }
  if (!/^https?:$/.test(u.protocol) || u.origin === APP || /^(chromewebstore\.google\.com|chrome\.google\.com)$/.test(u.host)) return { no: 'niente' };
  // L'indirizzo si può vedere ancora per un attimo dopo aver perso il permesso: decide una prova vera.
  try { await chrome.scripting.executeScript({ target: { tabId: t.id }, func: () => true }); } catch { return { no: 'permesso' }; }
  return { id: t.id, host: u.host, origine: u.origin };
}
const dentro = async (id, func, args = [], world = 'ISOLATED') => (await chrome.scripting.executeScript({ target: { tabId: id }, func, args, world }))[0]?.result;
/** Lo strumento vive in un mondo separato: il sito non lo vede e non può cambiarlo. */
const prepara = async (id) => { await dentro(id, () => { window.__gianaiEstensione = true; }); await chrome.scripting.executeScript({ target: { tabId: id }, files: ['strumento.js'] }); };

let giro = 0;
async function aggiorna() {
  const mio = ++giro, s = await scheda().catch(() => ({ no: 'niente' })), sempre = s.origine && !s.no ? await chrome.permissions.contains({ origins: [`${s.origine}/*`] }).catch(() => true) : true;
  if (mio !== giro) return;
  vede.disabled = s.no === 'niente';
  dove.textContent = s.no === 'niente' ? 'Qui non c’è una pagina da leggere.' : s.no ? TOCCA : s.host;
  dove.className = s.no === 'permesso' ? 'si' : '';
  $('sempre')?.remove();
  // Il permesso stabile si chiede sito per sito, e lo chiede Chrome.
  if (!s.no && !sempre && s.origine.startsWith('https:')) { const b = tasto('Consenti sempre qui', async () => { await chrome.permissions.request({ origins: [`${s.origine}/*`] }).catch(() => false); aggiorna(); }); b.id = 'sempre'; $('riga').after(b); }
}

async function leggi() {
  if (!vede.checked) return { niente: true };
  const s = await scheda();
  if (s.no === 'niente') return { niente: true };
  if (s.no) { aggiorna(); return { ferma: 'Non vedo la pagina: clicca l’icona di Gian AI in alto in Chrome, poi invia di nuovo. Per scrivere senza la pagina togli la spunta a «Usa questa pagina».' }; }
  try { await prepara(s.id); const r = await dentro(s.id, () => window.__gianai.leggi()); if (r?.testo) return { testo: r.testo }; } catch { /* pagina protetta o appena cambiata */ }
  return { ferma: 'Non riesco a leggere questa pagina. Ricaricala e riprova, oppure togli la spunta a «Usa questa pagina».' };
}

/** Il blocco dell'invio deve stare nel mondo del sito, altrimenti il suo codice potrebbe ancora mandare il modulo. Si toglie da solo dopo un minuto. */
const blocca = () => {
  const K = Symbol.for('gianai.fermo'); if (window[K]) window[K]();
  const P = HTMLFormElement.prototype, a = P.submit, b = P.requestSubmit; let n = 0;
  P.submit = function () { n++; }; P.requestSubmit = function () { n++; };
  const t = setTimeout(() => window[K]?.(), 60_000);
  window[K] = () => { P.submit = a; P.requestSubmit = b; clearTimeout(t); delete window[K]; return n; };
};
const sblocca = () => window[Symbol.for('gianai.fermo')]?.() ?? 0;

async function compila(pacchetto) {
  if (occupato) return { ferma: 'Sto già compilando.' };
  const s = await scheda();
  if (s.no) { aggiorna(); return { ferma: s.no === 'permesso' ? 'Non vedo la pagina: clicca l’icona di Gian AI in alto in Chrome, poi riprova.' : 'Apri la pagina da compilare in questa finestra, poi riprova.' }; }
  occupato = true; compilata = null; detta = s.id;
  mostra(el('p', `Compilo ${s.host}…`), tasto('Stop', () => dentro(s.id, () => { window.__gianaiFerma = true; }).catch(() => {}), true));
  try {
    await prepara(s.id); await dentro(s.id, blocca, [], 'MAIN');
    let r, fermati = 0;
    try {
      r = await dentro(s.id, async (t) => {
        const g = window.__gianai, p = g.pacchetto(t); if (!p) return { no: 'La proposta non si legge. Falla rifare.' };
        let host = ''; try { host = new URL(p.u).host.replace(/^www\./, ''); } catch { /* proposta senza indirizzo */ }
        if (host && host !== location.host.replace(/^www\./, '')) return { no: `Questa proposta è per ${host}, ma la pagina aperta è di ${location.host}. Apri quella giusta e riprova.` };
        window.__gianaiFerma = false; const x = await g.compila(p); window.__gianaiAnnulla = x.annulla;
        return { esiti: x.esiti, fermati: x.fermati, annulla: Boolean(x.annulla) };
      }, [pacchetto]);
    } finally { fermati = (await dentro(s.id, sblocca, [], 'MAIN').catch(() => 0)) ?? 0; }
    if (!r) throw new Error();
    if (r.no) { mostra(el('p', r.no, 'no'), tasto('Chiudi', () => mostra())); return { ferma: r.no }; }
    const ok = r.esiti.filter((x) => x.ok).length, frase = `${ok} campi su ${r.esiti.length} a posto. Non ho salvato né inviato nulla: controlla e premi tu il tasto del sito.${r.fermati + fermati ? ' Il sito ha provato a inviare da solo: l’ho fermato.' : ''}`;
    compilata = s.id;
    mostra(el('p', frase), ...r.esiti.map((x) => el('p', `${x.ok ? '✓' : '✕'} ${x.n}: ${x.ok || x.ko}`, x.ok ? 'si' : 'no')), ...(r.annulla ? [tasto('Annulla le modifiche', annulla)] : []), tasto('Chiudi', () => mostra()));
    return { fatto: frase, ok, tutti: r.esiti.length };
  } catch {
    const t = 'La pagina è cambiata o si è chiusa mentre compilavo: controlla i campi prima di inviare.';
    mostra(el('p', t, 'no'), tasto('Chiudi', () => mostra())); return { ferma: t };
  } finally { occupato = false; }
}
async function annulla() {
  if (occupato || compilata === null) return; occupato = true; const id = compilata; compilata = null; let n = null;
  try { await dentro(id, blocca, [], 'MAIN'); try { n = await dentro(id, () => window.__gianaiAnnulla ? window.__gianaiAnnulla() : null); } finally { await dentro(id, sblocca, [], 'MAIN').catch(() => {}); } } catch { /* scheda chiusa */ }
  occupato = false;
  mostra(el('p', n === null ? 'Non posso più annullare: la pagina è cambiata. Controlla i campi.' : n ? `Rimesso com’era, tranne ${n} campi: controllali.` : 'Ho rimesso tutto com’era.', n ? 'no' : ''), tasto('Chiudi', () => mostra()));
}

// Solo Gian AI può chiedere qualcosa, e solo dal suo riquadro.
addEventListener('message', async (ev) => {
  if (ev.origin !== APP || ev.source !== app.contentWindow || ev.data?.gianai !== 1 || typeof ev.data.id !== 'string') return;
  const { id, fa, dati } = ev.data; let r = null;
  if (fa === 'leggi') r = await leggi().catch(() => ({ ferma: 'Non riesco a leggere questa pagina.' }));
  else if (fa === 'compila' && typeof dati === 'string' && dati.length < 60_000) r = await compila(dati);
  if (r) app.contentWindow.postMessage({ gianai: 1, id, r }, APP);
});
chrome.runtime.onMessage.addListener((m) => { if (m?.gianai === 'icona') setTimeout(aggiorna, 50); });
chrome.tabs.onActivated.addListener(aggiorna);
chrome.tabs.onUpdated.addListener((id, x, t) => {
  // L'esito parla della pagina di prima: cambiata quella, non serve più e non si può più annullare.
  if (id === detta && x.status === 'loading' && !occupato) { detta = compilata = null; mostra(); }
  if (t.active && x.status) aggiorna();
});
chrome.permissions.onAdded.addListener(aggiorna); chrome.permissions.onRemoved.addListener(aggiorna);
app.src = `${APP}/chat`; aggiorna();
