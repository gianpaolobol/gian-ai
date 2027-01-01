import assert from 'node:assert/strict';

// Provider sintetico sulla seconda scheda. L'app nella prima usa il vero listener Supabase.
export async function isolamento(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
  ctx.setDefaultTimeout(15000);
  const p = await ctx.newPage(), fonte = await ctx.newPage();
  const premi = name => p.getByRole('button', { name, exact: true }).click();
  const campo = p.getByLabel('Messaggio', { exact: true });
  const letture = [], invii = [], download = [], errori = [];
  p.on('download', d => download.push(d.suggestedFilename()));
  p.on('pageerror', e => errori.push(e.message));
  const rilettura = Promise.withResolvers(), rilascio = Promise.withResolvers();
  let esportazione = false;
  const note = id => 'MARCATORE_' + id + '\n\n[Officina · libreria]\n' + JSON.stringify({
    larghezza: '900', altezza: '2000', profondita: '300', spessore: '18', ripiani: '4', prezzo: '40', fonte: 'Listino di prova',
  });
  const sospesa = Promise.withResolvers(), partita = Promise.withResolvers();
  await fonte.route(url + '/simulatore', r => r.fulfill({ contentType: 'text/html', body: '<title>Provider di prova</title>' }));
  await fonte.goto(url + '/simulatore');
  const passa = id => fonte.evaluate(id => {
    const nome = 'sb-localhost-auth-token';
    localStorage.setItem('gian-ai.preferenze', JSON.stringify({ benvenuto: true }));
    const session = id ? { user: { id, email: id + '@example.test', app_metadata: {}, user_metadata: {} },
      access_token: 'prova-' + id, expires_at: 4102444800, refresh_token: 'simulato' } : null;
    if (session) localStorage.setItem(nome, JSON.stringify(session)); else localStorage.removeItem(nome);
    const canale = new BroadcastChannel(nome);
    canale.postMessage({ event: id ? 'SIGNED_IN' : 'SIGNED_OUT', session });
    canale.close();
  }, id);
  await p.route(/\/(api|rest\/v1|auth\/v1)\//, async r => {
    const req = r.request(), via = new URL(req.url()).pathname, persona = req.headers().authorization?.slice(-1);
    const rispondi = json => r.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
    if (req.method() === 'OPTIONS') return r.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (req.postData()) invii.push([persona, via, req.postData()]);
    if (via === '/api/account') return rispondi({ permessi: persona === 'B' ? ['web'] : [], modelli: [] });
    if (via === '/api/chat') {
      partita.resolve();
      await sospesa.promise;
      return rispondi({ testo: 'TARDIVA_A', modello: 'prova' }).catch(() => {});
    }
    if (via === '/rest/v1/progetti') {
      letture.push(persona);
      if (esportazione) {
        esportazione = false;
        rilettura.resolve();
        await rilascio.promise;
      }
      return rispondi([{ id: '1', nome: 'Scheda ' + persona, note: note(persona), versione: 1 }]).catch(() => {});
    }
    if (via.startsWith('/rest/')) return rispondi(req.method() === 'GET' ? [] : { id: 1 });
    return rispondi({});
  });
  const apri = async id => {
    await p.getByLabel('Apri cronologia').click();
    await premi('Progetti');
    await premi('Scheda ' + id + ' · v1');
    assert.equal(await p.getByLabel('Obiettivi, fonti e decisioni').inputValue(), note(id));
  };
  const pulita = async () => {
    await campo.waitFor();
    assert.equal(await campo.inputValue(), '');
    assert.doesNotMatch(await p.locator('body').innerText(), /Scheda A|MARCATORE_A|TARDIVA_A|BOZZA_A/);
    assert.equal(await p.getByText('Allega versione 1').count(), 0);
  };
  try {
    await passa('A'); await p.goto(url + '/chat');
    await campo.fill('BOZZA_A'); await apri('A');
    await premi('Officina · libreria su misura');
    await premi('Conferma misure e preventivo');
    esportazione = true;
    await premi('Esporta ZIP v1');
    await Promise.race([rilettura.promise, p.waitForTimeout(7000).then(() => { throw Error('Rilettura mancante'); })]);
    await passa('B');
    await p.getByLabel('Nome del progetto').waitFor({ state: 'detached' });
    rilascio.resolve();
    await pulita(); await apri('B');
    await passa('A'); await p.getByLabel('Nome del progetto').waitFor({ state: 'detached' });
    await apri('A'); await premi('Allega versione 1'); await campo.fill('BOZZA_A');
    await passa(null); await p.getByText('Accedi a Gian AI').waitFor();
    await passa('B'); await pulita();
    // [Codex] Uscita immediata al rientro. Il cambio delle rotte protette
    // può lasciare la radice vuota anche dopo aver ricevuto il nuovo accesso.
    for (let i = 0; i < 4; i++) {
      await passa(null);
      await p.getByText('Accedi a Gian AI').waitFor();
      await passa('B');
      await pulita();
      assert.equal(new URL(p.url()).pathname, '/chat');
    }
    // [Codex] Il link viene riconosciuto senza chiamate mentre si scrive.
    const ponte = [], link = 'https://youtu.be/abcdefghijk?si=riservato';
    await p.route('http://127.0.0.1:47832/sottotitoli', async r => {
      const headers = { 'access-control-allow-origin': url, 'access-control-allow-private-network':'true',
        'access-control-allow-methods':'POST', 'access-control-allow-headers':'content-type' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status:204, headers });
      ponte.push(r.request().postData());
      const body = 'WEBVTT\n\n00:01.100 --> 00:04.000\nVIDEO_PRIVATO_B\n';
      return r.fulfill({ body, headers: { ...headers, 'content-type':'text/vtt', 'content-length': String(Buffer.byteLength(body)) } });
    });
    await campo.fill('Riassumi ' + link);
    await p.getByRole('button', { name:'Leggi video' }).waitFor();
    assert.deepEqual(ponte, []);
    await premi('Leggi video');
    assert.match(await p.getByLabel('Estratto da condividere').inputValue(), /\[0:01\.100\] VIDEO_PRIVATO_B/);
    assert.deepEqual(ponte, ['https://www.youtube.com/watch?v=abcdefghijk']);
    assert.equal(await campo.inputValue(), 'Riassumi');
    assert(!invii.some(([, , dati]) => /riservato|VIDEO_PRIVATO_B|Riassumi/.test(dati)));
    await premi('Togli il file');
    await campo.fill('');
    const [selezione] = await Promise.all([p.waitForEvent('filechooser'), premi('Allega un file')]);
    await selezione.setFiles({ name: 'video.vtt', mimeType: 'text/vtt', buffer: Buffer.from('WEBVTT\n\n00:34.120 --> 00:34.600\nVIDEO_PRIVATO_B\n') });
    const anteprima = p.getByLabel('Estratto da condividere');
    assert.match(await anteprima.inputValue(), /\[0:34\.120\] VIDEO_PRIVATO_B/);
    await Promise.all([p.waitForResponse(r => r.url().endsWith('/api/account') && r.request().headers().authorization === 'Bearer prova-A'), passa('A')]);
    await anteprima.waitFor({ state: 'detached' });
    await campo.fill(link);
    await p.getByRole('button', { name:'Solo testo' }).waitFor();
    assert.equal(await p.getByRole('button', { name:'Leggi video' }).count(), 0);
    await premi('Solo testo');
    assert.equal(ponte.length, 1);
    await campo.fill('');
    await apri('A'); await premi('Allega versione 1'); await campo.fill('BOZZA_A'); await premi('Invia');
    await Promise.race([partita.promise, p.waitForTimeout(7000).then(() => { throw Error('Richiesta mancante'); })]);
    await passa('B'); await p.getByText('BOZZA_A').first().waitFor({ state: 'hidden' });
    sospesa.resolve(); await pulita(); await apri('B');
    assert.deepEqual(letture, ['A','A','B','A','A','B']);
    assert(invii.some(([id, via, dati]) => id === 'A' && via === '/api/chat' && dati.includes('MARCATORE_A')));
    assert(!invii.some(([id, via, dati]) => id === 'B' && (via.startsWith('/rest/') || via === '/api/chat' || /MARCATORE_A|BOZZA_A/.test(dati))));
    assert(!invii.some(([, , dati]) => /TARDIVA_A|VIDEO_PRIVATO_B/.test(dati)));
    assert.deepEqual(download, []); assert.deepEqual(errori, []);
  } finally { rilascio.resolve(); sospesa.resolve(); await ctx.close(); }
}
