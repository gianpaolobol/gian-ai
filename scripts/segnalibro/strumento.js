/*
 * Gira dentro la pagina aperta in Safari o Chrome, solo quando l'utente tocca il segnalibro.
 * Legge i campi visibili e li compila con ciò che l'utente ha approvato in Gian AI.
 * Non usa la rete, non salva nulla, non preme tasti del sito e non tocca password, codici, carte e consensi.
 * Niente innerHTML né stili in testo: così funziona anche dove il sito li vieta.
 * Dopo una modifica: npm run segnalibro
 */
(() => {
  const SEGNO = '<<<GIANAI1 ', ID = 'gian-ai-strumento', MAX_CAMPI = 60, MAX_SCHEDA = 5500;
  const prima = document.getElementById(ID); if (prima) prima.remove();
  const VIETATO = /pass(word|wd|code|phrase)|parola d.ordine|\b(cvv|cvc|csc|otp|pin|iban|bic|swift|captcha|spid|token|2fa|mfa)\b|codice (di sicurezza|di verifica|segreto|otp|monouso)|verification code|security code|one.?time|card.?number|numero (della )?carta|carta di (credito|debito)|credit.?card|debit.?card|scadenza (della )?carta|api.?key|secret|chiave (segreta|privata|api)/i;
  const CONSENSO = /accett|consens|acconsent|termini|condizioni|privacy|autorizz|dichiar|newsletter|marketing|\b(agree|accept|consent|terms|authori[sz]e|subscribe)\b/i;
  const uno = (t) => String(t == null ? '' : t).replace(/[\s\u00a0\u200b]+/g, ' ').trim();
  const nome = (t) => uno(uno(t).replace(/[[\]<>{}]/g, ' ').replace(/\b\d+\s*\/\s*\d+\b/g, ' ').replace(/[\s*:]+$/, '')).slice(0, 80).trim();
  const uguale = (t) => uno(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const finestra = (e) => e.ownerDocument.defaultView;
  const attesa = (ms) => new Promise((ok) => setTimeout(ok, ms));

  function radici() {
    const r = [document]; let chiusi = 0;
    for (let i = 0; i < r.length && r.length < 200; i++) for (const e of r[i].querySelectorAll('*')) {
      if (e.id === ID) continue;
      if (e.shadowRoot) r.push(e.shadowRoot);
      if (e.tagName === 'IFRAME' && e.getClientRects().length && e.offsetWidth > 60 && e.offsetHeight > 30) { let d = null; try { d = e.contentDocument; } catch (_) { /* altro sito */ } if (d && d.body) r.push(d); else chiusi++; }
    }
    return { r, chiusi };
  }
  function visibile(e) {
    if (!e.getClientRects().length || e.closest('[aria-hidden="true"],[inert]')) return false;
    const b = e.getBoundingClientRect(), w = finestra(e), s = w.getComputedStyle(e);
    if (s.visibility !== 'visible' || b.right + w.scrollX < 1 || b.bottom + w.scrollY < 1) return false;
    if (e.type === 'checkbox' || e.type === 'radio') { const l = e.labels && e.labels[0]; return b.width > 1 || Boolean(l && l.getClientRects().length); }
    if (b.width < 8 || b.height < 8) return false;
    for (let x = e; x && x.nodeType === 1; x = x.parentElement) if (Number(w.getComputedStyle(x).opacity) < 0.05) return false;
    return true;
  }
  const testoDi = (e, senza) => { const c = e.cloneNode(true); for (const x of c.querySelectorAll('input,select,textarea,button,script,style,[contenteditable]')) x.remove(); return uno(c.textContent) || (senza ? '' : uno(e.textContent)); };
  function etichetta(e, gruppo) {
    const radice = e.getRootNode(), da = e.getAttribute('aria-labelledby');
    if (gruppo) { const g = e.closest('fieldset,[role=radiogroup]'), l = g && g.querySelector('legend'); if (l) return nome(l.textContent); if (g) { const x = g.getAttribute('aria-label') || (g.getAttribute('aria-labelledby') || '').split(/\s+/).map((i) => { const y = i && radice.getElementById && radice.getElementById(i); return y ? y.textContent : ''; }).join(' '); if (nome(x)) return nome(x); } return nome(e.name); }
    if (da) { const t = nome(da.split(/\s+/).map((i) => { const x = radice.getElementById && radice.getElementById(i); return x ? testoDi(x) : ''; }).join(' ')); if (t) return t; }
    const aria = nome(e.getAttribute('aria-label')); if (aria) return aria;
    if (e.labels) for (const l of e.labels) { const t = nome(testoDi(l, true)); if (t) return t; }
    const cella = e.closest('td'); if (cella) { const t = cella.parentElement.querySelector('th'); if (t && nome(testoDi(t, true))) return nome(testoDi(t, true)); }
    // Il testo subito prima del campo, senza scavalcare un altro campo.
    for (let x = e, i = 0; x && i < 3; x = x.parentElement, i++) {
      let p = x.previousSibling;
      while (p) { if (p.nodeType === 1 && (p.matches('input,select,textarea,[contenteditable]') || p.querySelector('input,select,textarea,[contenteditable]'))) break; const t = p.nodeType === 3 || (p.nodeType === 1 && !/^(SCRIPT|STYLE|BUTTON)$/.test(p.tagName)) ? nome(p.textContent) : ''; if (t && uno(p.textContent).length <= 80) return t; if (t) break; p = p.previousSibling; }
      if (p) break;
    }
    return nome(e.getAttribute('placeholder') || e.getAttribute('data-placeholder') || e.title || e.name || e.id) || 'Campo';
  }
  const scritto = (e) => e.isContentEditable && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName);
  const righe = (e) => (e.innerText || '').replace(/\r/g, '').replace(/\u00a0/g, ' ').replace(/\u200b/g, '').replace(/\n+$/, '');
  /** I campi che si possono compilare, con nomi tutti diversi. */
  function campi() {
    const { r, chiusi } = radici(), tutti = [], gruppi = new Map(); let riservati = 0;
    for (const radice of r) for (const e of radice.querySelectorAll('input,textarea,select,[contenteditable],[role=textbox]')) {
      const t = (e.type || '').toLowerCase();
      if (/^(hidden|submit|button|image|reset|file|range|color)$/.test(t) && e.tagName === 'INPUT') continue;
      if (!/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) && (!scritto(e) || (e.parentElement && e.parentElement.isContentEditable))) continue;
      if (e.disabled || e.readOnly || e.getAttribute('aria-disabled') === 'true' || e.getAttribute('aria-readonly') === 'true' || e.matches(':disabled') || !visibile(e)) continue;
      const n = etichetta(e, t === 'radio'), auto = e.getAttribute('autocomplete') || '';
      if (t === 'password' || /\bcc-|one-time-code|password/.test(auto) || VIETATO.test([n, (e.name || '').replace(/[_-]+/g, ' '), (e.id || '').replace(/[_-]+/g, ' '), e.getAttribute('placeholder') || ''].join(' | '))) { riservati++; continue; }
      if (t === 'checkbox' && CONSENSO.test(`${n} ${e.name} ${e.labels && e.labels[0] ? e.labels[0].textContent : ''}`)) { riservati++; continue; }
      if (t === 'radio') {
        const k = [r.indexOf(radice), e.form ? [...e.ownerDocument.forms].indexOf(e.form) : -1, e.name || n].join('|'), g = gruppi.get(k);
        if (g && e.name) { g.e.push(e); continue; }
        const c = { n, tipo: 'scelta', e: [e] }; gruppi.set(k, c); tutti.push(c); continue;
      }
      tutti.push({ n, e, tipo: t === 'checkbox' ? 'casella' : e.tagName === 'SELECT' ? (e.multiple ? 'scelte' : 'scelta') : scritto(e) ? 'testo lungo' : e.tagName === 'TEXTAREA' ? 'testo lungo' : { number: 'numero', date: 'data', time: 'ora', 'datetime-local': 'data e ora', month: 'mese', week: 'settimana', email: 'email', tel: 'telefono', url: 'indirizzo web' }[t] || 'testo' });
    }
    const visti = {}; for (const c of tutti) { const k = uguale(c.n), q = (visti[k] = (visti[k] || 0) + 1); c.base = k; if (q > 1) c.n = `${c.n} (${q})`; }
    for (const c of tutti) c.doppio = visti[c.base] > 1;
    return { campi: tutti, riservati, chiusi };
  }
  const nomeRadio = (x) => uno(x.labels && x.labels[0] ? testoDi(x.labels[0], true) : x.getAttribute('aria-label')) || x.value;
  function valore(c) {
    if (Array.isArray(c.e)) { const x = c.e.find((y) => y.checked); return x ? nomeRadio(x) : ''; }
    if (c.tipo === 'casella') return c.e.checked ? 'sì' : 'no';
    if (c.e.tagName === 'SELECT') return [...c.e.selectedOptions].map((o) => uno(o.textContent)).join(' | ');
    return scritto(c.e) ? righe(c.e) : c.e.value;
  }
  const scelte = (c) => (Array.isArray(c.e) ? c.e.filter((x) => !x.disabled).map(nomeRadio) : c.e.tagName === 'SELECT' ? [...c.e.options].filter((o) => !o.disabled).map((o) => uno(o.textContent)).filter(Boolean) : null);

  function indirizzo() {
    const u = new URL(location.href); for (const k of [...u.searchParams.keys()]) if (/tok|key|sess|sid|sig|code|auth|pass|secret|hash|jwt|state|nonce|mail/i.test(k) || (u.searchParams.get(k) || '').length > 40) u.searchParams.delete(k);
    return u.origin + u.pathname + u.search + (/^#!?\//.test(u.hash) ? u.hash.split('?')[0] : '');
  }
  function leggi() {
    const { campi: tutti, riservati, chiusi } = campi(), righeCampi = []; let conto = 0;
    for (const c of tutti.slice(0, MAX_CAMPI)) {
      const v = valore(c), s = scelte(c), d = { tipo: c.tipo };
      if (v && v !== 'no') d.ora = v.length > 600 ? `${v.slice(0, 600)}…` : v;
      if (v.length > 600) d.tagliato = true;
      if (s) { d.scelte = s.slice(0, 40).map((x) => x.slice(0, 60)); if (s.length > 40) d.altre = s.length - 40; }
      const m = !Array.isArray(c.e) && c.e.maxLength > 0 ? c.e.maxLength : 0; if (m) d.max = m;
      if ((Array.isArray(c.e) ? c.e[0] : c.e).required) d.obbligatorio = true;
      const riga = `[[${c.n}]] ${JSON.stringify(d)}`; if (conto + riga.length > MAX_SCHEDA - 900) break; conto += riga.length + 1; righeCampi.push(riga);
    }
    const principale = document.querySelector('main,[role=main],article') || document.body, testo = (principale.innerText || '').split('\n').map(uno).filter(Boolean).join('\n').replace(/\[\[|\]\]/g, ' ');
    const scheda = [`Pagina: ${nome(document.title) || location.hostname}`, `Indirizzo: ${indirizzo()}`, `Campi: ${righeCampi.length} di ${tutti.length}`, ...righeCampi, riservati ? `Campi lasciati all'utente (password, codici, pagamenti, consensi): ${riservati}` : '', chiusi ? `Riquadri di altri siti che non si leggono: ${chiusi}` : '', 'Testo della pagina:'].filter(Boolean).join('\n');
    const completa = `${scheda}\n${testo.slice(0, Math.max(300, MAX_SCHEDA - scheda.length))}`.replace(/<<</g, '‹‹‹');
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    return { testo: `<<<ALLEGATO ${id} pagina ${nome(document.title) || location.hostname}\n${completa}\n<<<FINE ALLEGATO`, campi: tutti.length, scritti: righeCampi.length };
  }

  const eventi = (e, quali) => { const W = finestra(e); for (const q of quali) e.dispatchEvent(q === 'input' && W.InputEvent ? new W.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText' }) : new W.Event(q, { bubbles: true, composed: true })); };
  const metti = (e, v) => { const W = finestra(e), P = e.tagName === 'TEXTAREA' ? W.HTMLTextAreaElement : e.tagName === 'SELECT' ? W.HTMLSelectElement : W.HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(e, v); };
  const trova = (voci, v) => { const k = uguale(v), esatte = voci.filter((x) => uguale(x.t) === k || uguale(x.v) === k); if (esatte.length) return esatte[0]; const vicine = k.length > 2 ? voci.filter((x) => uguale(x.t).includes(k)) : []; return vicine.length === 1 ? vicine[0] : null; };
  const due = (x) => String(x).padStart(2, '0');
  function formato(tipo, v) {
    const t = v.trim(); if (!t) return '';
    if (tipo === 'number') { const s = t.replace(/[€$£%\s']/g, ''); const p = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : /^-?\d{1,3}(,\d{3})+\.\d+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.'); return /^-?\d*\.?\d+$/.test(p) ? p : null; }
    const g = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T,]+(?:ore )?(\d{1,2})[:.](\d{2}))?$/.exec(t), i = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(t);
    const d = g ? [g[3], due(g[2]), due(g[1]), g[4], g[5]] : i ? [i[1], i[2], i[3], i[4], i[5]] : null;
    if (d) { const x = new Date(Date.UTC(+d[0], +d[1] - 1, +d[2])); if (x.getUTCMonth() + 1 !== +d[1] || x.getUTCDate() !== +d[2]) return null; }
    if (tipo === 'date') return d ? `${d[0]}-${d[1]}-${d[2]}` : null;
    if (tipo === 'datetime-local') return d && d[3] != null ? `${d[0]}-${d[1]}-${d[2]}T${due(d[3])}:${d[4]}` : null;
    if (tipo === 'time') { const o = /^(\d{1,2})[:.](\d{2})$/.exec(t); return o && +o[1] < 24 && +o[2] < 60 ? `${due(o[1])}:${o[2]}` : null; }
    if (tipo === 'month') { const m = /^(\d{4})-(\d{2})$/.exec(t) || (/^(\d{1,2})\/(\d{4})$/.exec(t) || []).slice().reverse(); return m[0] && /^\d{4}-\d{2}$/.test(t) ? t : m.length ? `${m[0]}-${due(m[1])}` : null; }
    return v;
  }
  const siNo = (v) => { const k = uguale(v); return /^(si|x|true|vero|1|on|yes|attiva|attivo|spunta)$/.test(k) ? true : /^(no|false|falso|0|off|disattiva|disattivo)$/.test(k) ? false : null; };
  const vociDi = (c) => (Array.isArray(c.e) ? c.e.filter((y) => !y.disabled).map((y) => ({ t: nomeRadio(y), v: y.value, y, si: y.checked })) : [...c.e.options].filter((o) => !o.disabled).map((o) => ({ t: uno(o.textContent), v: o.value, o, si: o.selected })));
  const volute = (c, v) => { const x = (c.e.multiple ? v.split(/\s*[|\n]\s*/).filter(Boolean) : [v]).map((y) => trova(vociDi(c), y)); return x.length && x.every(Boolean) ? x : null; };
  /** Scrive un campo. Restituisce il motivo se non è possibile, altrimenti nulla. */
  function scrivi(c, v) {
    const e = c.e;
    if (Array.isArray(e)) { const x = volute(c, v); if (!x) return 'questa scelta non c’è'; if (!x[0].si) x[0].y.click(); return ''; }
    if (c.tipo === 'casella') { const si = siNo(v); if (si === null) return 'serve sì o no'; if (e.checked !== si) e.click(); return ''; }
    if (e.tagName === 'SELECT') {
      const x = volute(c, v); if (!x) return 'questa scelta non c’è';
      if (e.multiple) for (const o of e.options) o.selected = x.some((y) => y.o === o); else metti(e, x[0].o.value), (e.selectedIndex = x[0].o.index);
      eventi(e, ['input', 'change']); return '';
    }
    if (scritto(e)) {
      if (e.querySelector('img,video,table,a[href],ul,ol,h1,h2,h3,h4,b,strong,i,em,u,code,blockquote')) return 'contiene formattazione: incollalo a mano per non perderla';
      const d = e.ownerDocument, s = finestra(e).getSelection(), g = d.createRange(); e.focus(); g.selectNodeContents(e); s.removeAllRanges(); s.addRange(g);
      if (!d.execCommand(v ? 'insertText' : 'delete', false, v)) return 'il sito non accetta il testo';
      e.blur(); return '';
    }
    const w = formato(e.type, v); if (w === null) return `«${v.slice(0, 30)}» non va bene per questo campo`;
    if (e.maxLength > 0 && w.length > e.maxLength) return `troppo lungo: ${w.length} caratteri su ${e.maxLength}`;
    if (e.tagName === 'INPUT' && /\n/.test(w)) return 'qui sta una riga sola';
    e.focus(); metti(e, w); eventi(e, ['input', 'change']); e.blur(); return '';
  }
  /** Lo stato esatto del campo, senza passare dalle parole mostrate: serve per annullare. */
  const stato0 = (c) => (Array.isArray(c.e) ? c.e.findIndex((x) => x.checked) : c.tipo === 'casella' ? c.e.checked : c.e.tagName === 'SELECT' ? [...c.e.options].map((o) => o.selected) : scritto(c.e) ? righe(c.e) : c.e.value);
  function rimetti(c, q) {
    const e = c.e;
    if (Array.isArray(e)) { if (q >= 0) { if (!e[q].checked) e[q].click(); } else for (const x of e) if (x.checked) { x.checked = false; eventi(x, ['input', 'change']); } }
    else if (c.tipo === 'casella') { if (e.checked !== q) e.click(); }
    else if (e.tagName === 'SELECT') { [...e.options].forEach((o, i) => { if (o.selected !== q[i]) o.selected = Boolean(q[i]); }); eventi(e, ['input', 'change']); }
    else if (scritto(e)) scrivi(c, q);
    else { e.focus(); metti(e, q); eventi(e, ['input', 'change']); e.blur(); }
    return JSON.stringify(stato0(c)) === JSON.stringify(q);
  }
  const stesso = (a, b) => uguale(a) === uguale(b), nudo = (t) => uguale(t).replace(/[^\p{L}\p{N}]/gu, '');
  function riuscito(c, v) {
    const ora = valore(c);
    if (c.tipo === 'casella') return siNo(v) === (ora === 'sì') ? 'ok' : '';
    if (Array.isArray(c.e) || c.e.tagName === 'SELECT') { const x = volute(c, v), a = vociDi(c).filter((y) => y.si); return x && a.length === x.length && x.every((y) => a.some((z) => (z.y || z.o) === (y.y || y.o))) ? 'ok' : ''; }
    const w = scritto(c.e) ? v : formato(c.e.type, v);
    if (w === null) return '';
    return stesso(ora, w) || (c.e.type === 'number' && Number(ora) === Number(w)) ? 'ok' : nudo(ora) && (nudo(ora) === nudo(w) || nudo(ora).endsWith(nudo(w))) ? ora : '';
  }

  /** Durante la compilazione nessun modulo può partire, nemmeno se è il sito a inviarlo da solo. */
  function fermo() {
    const doc = radici().r.filter((r) => r.nodeType === 9), blocchi = doc.map((d) => {
      const W = d.defaultView, P = W.HTMLFormElement.prototype, submit = P.submit, request = P.requestSubmit, stop = (ev) => { ev.preventDefault(); ev.stopImmediatePropagation(); fermati++; };
      W.addEventListener('submit', stop, true); P.submit = function () { fermati++; }; P.requestSubmit = function () { fermati++; };
      return () => { W.removeEventListener('submit', stop, true); P.submit = submit; if (request) P.requestSubmit = request; else delete P.requestSubmit; };
    }); let fermati = 0;
    return () => { for (const b of blocchi) b(); return fermati; };
  }
  function pacchetto(t) {
    const i = String(t).lastIndexOf(SEGNO); if (i < 0) return null;
    try { const p = JSON.parse(String(t).slice(i + SEGNO.length).trim().split('\n')[0]); return p && Array.isArray(p.c) && p.c.length && p.c.length <= 100 && p.c.every((x) => typeof x.e === 'string' && typeof x.v === 'string') ? p : null; } catch (_) { return null; }
  }
  /** Rilegge i campi solo se la pagina è cambiata: sulle pagine enormi conta. */
  function osserva() {
    let lista = null; const o = new MutationObserver(() => { lista = null; });
    for (const r of radici().r) o.observe(r, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'readonly', 'hidden', 'style', 'class', 'aria-hidden', 'aria-label', 'type'] });
    return { campi: () => { if (o.takeRecords().length) lista = null; return (lista = lista || campi().campi); }, ricomincia: () => { lista = null; }, fine: () => o.disconnect() };
  }
  async function compila(p) {
    const esiti = [], fatte = [], libera = fermo(), pagina = osserva(); let fermati = 0;
    try {
      for (const voce of p.c) {
        if (window.__gianaiEstensione && window.__gianaiFerma) { esiti.push({ n: nome(voce.e), ko: 'fermato da te' }); continue; }
        const chi = nome(voce.e); let c = null, lista = [];
        // Un campo può comparire solo dopo averne compilato un altro.
        for (let i = 0; i < 6 && !c; i++) { if (i) { await attesa(150); pagina.ricomincia(); } lista = pagina.campi(); c = lista.find((x) => uguale(x.n) === uguale(chi)) || null; if (!c) { const v = lista.filter((x) => !x.doppio && uguale(x.n).includes(uguale(chi)) && uguale(chi).length > 3); if (v.length === 1 && !p.letta) c = v[0]; } if (!c && (VIETATO.test(chi) || CONSENSO.test(chi))) break; }
        if (!c) { esiti.push({ n: chi, ko: VIETATO.test(chi) || CONSENSO.test(chi) ? 'questo lo compili tu' : 'non lo trovo in questa pagina' }); continue; }
        const prima = valore(c), q = stato0(c);
        if (typeof voce.p === 'string' && c.doppio && !stesso(prima.slice(0, 600), voce.p.replace(/…$/, ''))) { esiti.push({ n: c.n, ko: 'la pagina è cambiata: rileggila' }); continue; }
        if (riuscito(c, voce.v) === 'ok') { esiti.push({ n: c.n, ok: 'già così' }); continue; }
        let motivo = ''; try { motivo = scrivi(c, voce.v); } catch (_) { motivo = 'il sito non accetta il testo'; }
        if (motivo) { esiti.push({ n: c.n, ko: motivo }); continue; }
        await attesa(60); const dopo = pagina.campi().find((x) => x.n === c.n) || c, r = riuscito(dopo, voce.v); fatte.push({ c: dopo, n: c.n, q });
        esiti.push(r === 'ok' ? { n: c.n, ok: 'compilato' } : r ? { n: c.n, ok: `compilato, il sito lo mostra così: ${r.slice(0, 60)}` } : { n: c.n, ko: `il sito l’ha cambiato in «${valore(dopo).slice(0, 40)}»` });
      }
    } finally { pagina.fine(); await attesa(120); fermati = libera(); }
    const annulla = async () => { const l = fermo(); let falliti = 0; for (const f of [...fatte].reverse()) { const c = campi().campi.find((x) => x.n === f.n) || f.c; try { if (!rimetti(c, f.q)) falliti++; } catch (_) { falliti++; } await attesa(30); } l(); return falliti; };
    return { esiti, fermati, annulla: fatte.length ? annulla : null };
  }

  // Dall'estensione il riquadro è il suo pannello: qui restano solo lettura e compilazione.
  if (window.__gianaiEstensione) { window.__gianai = { leggi, compila, pacchetto }; return; }

  /* Il riquadro. Sta in un'ombra chiusa: la pagina non può leggerlo né premerne i tasti. */
  const ospite = document.createElement('div'); ospite.id = ID; const ombra = ospite.attachShadow({ mode: 'closed' });
  const stile = (e, s) => { for (const k in s) e.style.setProperty(k, s[k]); return e; };
  const el = (t, testo, s) => { const e = document.createElement(t); if (testo) e.textContent = testo; return stile(e, s || {}); };
  stile(ospite, { all: 'initial', position: 'fixed', left: '0', right: '0', bottom: '0', 'z-index': '2147483647' });
  const F = '16px/1.45 -apple-system,system-ui,sans-serif';
  const scatola = el('div', '', { font: F, color: '#fff', background: '#0b0a0d', 'border-top': '1px solid #82EAFF', 'border-radius': '20px 20px 0 0', padding: '16px 16px calc(16px + env(safe-area-inset-bottom))', 'max-height': '60vh', overflow: 'auto', 'box-sizing': 'border-box', 'max-width': '560px', margin: '0 auto', 'text-align': 'left' });
  scatola.setAttribute('role', 'dialog'); scatola.setAttribute('aria-label', 'Gian AI');
  const testa = el('div', '', { display: 'flex', 'justify-content': 'space-between', 'align-items': 'center' }); const stato = el('div', '', { margin: '10px 0', 'white-space': 'pre-wrap' }); stato.setAttribute('role', 'status');
  const tasto = (t, fn, pieno) => { const b = el('button', t, { display: 'block', width: '100%', 'min-height': '48px', margin: '8px 0 0', padding: '0 16px', 'border-radius': '24px', border: pieno ? '0' : '1px solid #4a4450', background: pieno ? '#FF2FB9' : 'transparent', color: pieno ? '#000' : '#fff', font: `600 ${F}`, cursor: 'pointer' }); b.type = 'button'; b.addEventListener('click', (ev) => { ev.stopPropagation(); if (ev.isTrusted || window.__gianaiProva) fn(); }); return b; };
  const chiudi = tasto('Chiudi', () => ospite.remove()); stile(chiudi, { width: 'auto', margin: '0', 'min-height': '40px' }); testa.append(el('strong', 'Gian AI', { font: `600 18px/1.3 -apple-system,system-ui,sans-serif` }), chiudi);
  const corpo = el('div'); scatola.append(testa, stato, corpo); ombra.append(scatola); (document.body || document.documentElement).append(ospite);
  // I tasti premuti nel riquadro non devono arrivare alle scorciatoie del sito.
  for (const q of ['keydown', 'keyup', 'keypress', 'paste', 'input']) scatola.addEventListener(q, (ev) => ev.stopPropagation());
  const casella = (t) => { const a = el('textarea', '', { width: '100%', height: '64px', 'box-sizing': 'border-box', background: '#17141b', color: '#fff', border: '1px solid #4a4450', 'border-radius': '12px', padding: '10px', font: F, 'margin-top': '8px' }); a.setAttribute('aria-label', t); a.placeholder = t; return a; };
  let occupato = false;
  async function esegui(t) {
    if (occupato) return; const p = pacchetto(t); if (!p) { stato.textContent = 'Negli appunti non c’è una compilazione di Gian AI. In Gian AI tocca «Copia per compilare», poi torna qui.'; return; }
    let host = ''; try { host = new URL(p.u).host.replace(/^www\./, ''); } catch (_) { /* senza indirizzo */ }
    if (host && host !== location.host.replace(/^www\./, '')) { stato.textContent = `Questa compilazione è per ${host}, ma qui sei su ${location.host}. Apri la pagina giusta.`; return; }
    occupato = true; corpo.replaceChildren(); stato.textContent = 'Compilo…'; const r = await compila(p); occupato = false; const ok = r.esiti.filter((x) => x.ok).length;
    stato.textContent = `${ok} campi su ${r.esiti.length} a posto. Non ho salvato né inviato nulla: controlla e premi tu il tasto del sito.${r.fermati ? ' Il sito ha provato a inviare da solo: l’ho fermato.' : ''}`;
    for (const x of r.esiti) corpo.append(el('div', `${x.ok ? '✓' : '✕'} ${x.n}: ${x.ok || x.ko}`, { color: x.ok ? '#82EAFF' : '#ff9b9b', margin: '6px 0' }));
    if (r.annulla) { const b = tasto('Annulla le modifiche', async () => { if (occupato) return; occupato = true; const f = await r.annulla(); occupato = false; stato.textContent = f ? `Rimesso com’era, tranne ${f} campi: controllali.` : 'Ho rimesso tutto com’era.'; corpo.replaceChildren(); }); corpo.append(b); }
    corpo.append(tasto('Continua', inizio));
  }
  async function copia() {
    let l; try { l = leggi(); } catch (_) { stato.textContent = 'Non riesco a leggere questa pagina.'; return; }
    const fatto = `Copiata: ${l.scritti} campi${l.campi > l.scritti ? ` su ${l.campi}` : ''}. Torna in Gian AI, incolla nella chat e scrivi cosa vuoi fare.`;
    try { await navigator.clipboard.writeText(l.testo); stato.textContent = fatto; } catch (_) {
      const a = casella('Testo da copiare'); a.value = l.testo; a.readOnly = true; corpo.append(a); a.focus(); a.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (_) { /* a mano */ }
      if (ok) { a.remove(); stato.textContent = fatto; } else stato.textContent = 'Il sito non permette la copia automatica: tieni premuto sul testo qui sotto e scegli Copia.';
    }
  }
  async function incolla() {
    try { await esegui(await navigator.clipboard.readText()); } catch (_) { if (!corpo.querySelector('textarea')) { const a = casella('Incolla qui'); a.addEventListener('input', () => { if (a.value.includes(SEGNO)) esegui(a.value); }); corpo.append(a); a.focus(); } stato.textContent = 'Tieni premuto qui sotto e scegli Incolla.'; }
  }
  function inizio() { const q = campi(); stato.textContent = q.campi.length ? `In questa pagina posso compilare ${q.campi.length} campi.` : 'Qui non vedo campi da compilare. Posso comunque leggere la pagina.'; corpo.replaceChildren(tasto('Incolla e compila', incolla, true), tasto('Copia la pagina per Gian AI', copia)); }
  if (window.__gianaiProva) window.__gianai = { leggi, compila, pacchetto, esegui, campi, valore, stato: () => stato.textContent, ombra };
  inizio();
})();
