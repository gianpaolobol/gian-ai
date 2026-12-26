"use strict";
var M = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // prova/entrata.ts
  var entrata_exports = {};
  __export(entrata_exports, {
    calcolaPercorso: () => calcolaPercorso,
    centroDi: () => centroDi,
    immagine: () => immagine,
    trovaLuogo: () => trovaLuogo
  });

  // src/mappe/formato.ts
  function coordinate(testo) {
    const m = /^\s*(-?\d{1,2}[.,]\d{3,})\s*[,;/ ]\s*(-?\d{1,3}[.,]\d{3,})\s*$/.exec(testo);
    if (!m) return null;
    const [lat, lon] = [m[1], m[2]].map((x) => Number(x.replace(",", ".")));
    return Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? [lat, lon] : null;
  }
  function distanza(a, b) {
    const r = Math.PI / 180;
    const h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2;
    return 12742e3 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  // src/lib/segreti.ts
  var SEGRETI = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)|\b(gh[pousr]_\w{20,}|github_pat_\w{20,}|sk-[\w-]{20,}|gsk_\w{20,}|sb_secret_[\w-]{10,}|AIza[\w-]{30,}|AKIA[A-Z0-9]{16}|xox[abpr]-[\w-]{10,}|hf_\w{20,}|tvly-[\w-]{16,}|npm_\w{30,}|glpat-[\w-]{16,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]+)/g;
  var DETTI = /\b(password|passwd|passphrase|pwd|pin|codice segreto)\b(["'’]?\s*(?:è|e'|:|=)\s*)(["'«“]?)([^\s"'’»”()<>{}[\],;]{4,})(\(|\[)?/gi;
  var PAROLE = /^(string|text|varchar|char|null|undefined|true|false|none|required|optional|password|passwd|import\w*|sbagliat\w|corrett\w|errat\w|scadut\w|giust\w|debol\w|fort\w|sicur\w|insicur\w|tropp\w|stat\w|sempre|ancora|obbligatori\w|necessari\w|richiest\w|quell\w|quest\w|come|dove|quando|perch[eé]|cosa|salvat\w|cambiat\w|dimenticat\w|smarrit\w|pers\w|vuot\w|minim\w|massim\w|almeno|lung\w|cort\w|divers\w|ugual\w|protett\w|cifrat\w|nascost\w|personal\w|priva\w+|segret\w|temporane\w|valid\w|non|una?|deve|dimmi|puoi|serve|composta|formata|unica|pubblic\w)[.!?:…]*$/i;
  var senzaSegreti = (t) => t.replace(SEGRETI, "[segreto nascosto]").replace(DETTI, (tutto, nome, segno, apre, valore, chiama) => {
    const cifra = /\d/.test(valore);
    if (!cifra && (nome.toLowerCase() === "pin" || PAROLE.test(valore) || !apre && (chiama || /^(process|env|this|config|req|body|user|data|form|z|t)\.\w/.test(valore)))) return tutto;
    return `${nome}${segno}${apre}[segreto nascosto]${chiama ?? ""}`;
  });

  // src/mappe/servizi.ts
  var PHOTON = "https://photon.komoot.io/api/";
  var NOMINATIM = "https://nominatim.openstreetmap.org/search";
  var PERCORSI = "https://routing.openstreetmap.de";
  var ALTEZZE = "https://valhalla1.openstreetmap.de/height";
  var PAUSA = 1100;
  var libero = /* @__PURE__ */ new Map();
  async function turno(servizio) {
    const quando = Math.max(Date.now(), libero.get(servizio) ?? 0);
    libero.set(servizio, quando + PAUSA);
    const attesa = quando - Date.now();
    if (attesa > 0) await new Promise((ok) => setTimeout(ok, attesa));
  }
  var ErroreMappa = class extends Error {
  };
  async function chiedi(indirizzo, init = {}) {
    await turno(new URL(indirizzo).host);
    try {
      const r = await fetch(indirizzo, { ...init, signal: AbortSignal.timeout(15e3) });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  }
  var parole = (testo) => encodeURIComponent(senzaSegreti(testo).slice(0, 200));

  // src/mappe/luoghi.ts
  var RAGGIO = 6e4;
  var SOGLIA = 0.6;
  var NUMERI = new Map([
    ["primo", "i"],
    ["due", "ii"],
    ["tre", "iii"],
    ["quattro", "iv"],
    ["cinque", "v"],
    ["sei", "vi"],
    ["otto", "viii"],
    ["dieci", "x"],
    ["undici", "xi"],
    ["quindici", "xv"],
    ["venti", "xx"],
    ["ventuno", "xxi"],
    ["ventiquattro", "xxiv"],
    ["venticinque", "xxv"]
  ].flatMap(([parola, romano], i) => {
    const n = String([1, 2, 3, 4, 5, 6, 8, 10, 11, 15, 20, 21, 24, 25][i]);
    return [[parola, n], ...romano.length > 1 ? [[romano, n]] : []];
  }));
  var piatto = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’'°]/g, " ").replace(/[^a-z0-9]+/g, " ").trim().split(" ").map((p) => NUMERI.get(p) ?? p).join(" ");
  var GENERICHE = new Set("via viale vicolo strada piazza piazzale piazzetta largo corso parco giardini localita loc borgo frazione chiesa parrocchia santuario monte cima passo lago rifugio stazione di del della dello dei delle degli da a al alla in e il la lo le i gli l d san santa sant santo s calle plaza avenida playa street road square church the of rue place de las los el y les".split(" "));
  function simili(a, b) {
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (a[i] === b[i] && i < a.length) i++;
    const [x, y] = [a.slice(i), b.slice(i)];
    return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1);
  }
  function somiglianza(cercato, trovato) {
    const presenti = piatto(trovato).split(" ");
    const tutte = piatto(cercato).split(" ").filter(Boolean);
    const proprie = tutte.filter((p) => !GENERICHE.has(p));
    const conta = proprie.length ? proprie : tutte;
    if (!conta.length || !conta[0]) return 0;
    return conta.filter((p) => presenti.some((q) => simili(p, q))).length / conta.length;
  }
  var GENERI = [
    [/^(via|viale|vicolo|strada|piazza|piazzale|piazzetta|largo|corso|calle|plaza|avenida)\b/i, /^highway/],
    [/^(chiesa|parrocchia|santuario|pieve|basilica|cattedrale)\b/i, /place_of_worship|church|chapel/],
    [/^(rifugio|bivacco)\b/i, /alpine_hut|wilderness_hut/],
    [/^stazione\b/i, /^railway/]
  ];
  var stessoGenere = (cercato, genere) => GENERI.some(([nome, osm]) => nome.test(cercato) && osm.test(genere));
  var daPhoton = (corpo) => (Array.isArray(corpo?.features) ? corpo.features : []).flatMap((f) => {
    const [lon, lat] = f?.geometry?.coordinates ?? [], p = f?.properties ?? {};
    if (typeof lat !== "number" || typeof lon !== "number") return [];
    const nome = p.name || [p.street, p.housenumber].filter(Boolean).join(" ");
    return [{ punto: [lat, lon], nome: [nome, p.district, p.city].filter((x, i, a) => x && a.indexOf(x) === i).join(", "), proprio: [p.name, p.street].filter(Boolean).join(" "), testo: [p.name, p.street, p.housenumber, p.locality, p.district, p.city, p.county].join(" "), genere: `${p.osm_key} ${p.osm_value}` }];
  });
  var daNominatim = (corpo) => (Array.isArray(corpo) ? corpo : []).flatMap((x) => {
    const punto = [Number(x?.lat), Number(x?.lon)];
    return punto.every(Number.isFinite) ? [{ punto, nome: String(x.display_name ?? "").split(", ").slice(0, 3).join(", "), proprio: String(x.display_name ?? "").split(", ").slice(0, 2).join(" "), testo: String(x.display_name ?? ""), genere: `${x.category} ${x.type}` }] : [];
  });
  function voto(cercato, c) {
    const [nome, ...dove] = cercato.split(",");
    const dritto = somiglianza(nome, c.proprio), nomeTrovato = c.nome.split(", ")[0];
    if (dritto < SOGLIA) return 0;
    const resto = dove.join(" ").trim() ? 0.3 * somiglianza(dove.join(" "), c.testo) : 0;
    return dritto + 0.6 * somiglianza(nomeTrovato, nome) + (stessoGenere(cercato, c.genere) ? 0.3 : 0) + (/^(place|natural|boundary|tourism)/.test(c.genere) ? 0.15 : 0) + resto;
  }
  function scegli(cercato, candidati, zona, vicino) {
    const da = vicino ?? zona?.punto ?? null;
    const buoni = candidati.map((c) => ({ c, v: voto(cercato, c), metri: da ? distanza(da, c.punto) : 0 })).filter((x) => x.v > 0 && (!zona || distanza(zona.punto, x.c.punto) <= zona.raggio));
    if (!buoni.length) return null;
    buoni.sort((a, b) => Math.abs(b.v - a.v) > 0.05 ? b.v - a.v : a.metri - b.metri);
    return { t: { punto: buoni[0].c.punto, nome: buoni[0].c.nome }, sicuro: buoni[0].v >= 1.5 };
  }
  var memoria = /* @__PURE__ */ new Map();
  var zone = /* @__PURE__ */ new Map();
  async function centroDi(zona) {
    if (!zona) return null;
    const gia = zone.get(zona);
    if (gia) return gia;
    const parti = zona.split(",").map((x) => x.trim()).filter(Boolean);
    for (let i = 0; i < Math.min(2, parti.length); i++) {
      const r = await chiedi(`${NOMINATIM}?q=${parole(parti.slice(i).join(", "))}&format=jsonv2&limit=1&accept-language=it`), x = Array.isArray(r) ? r[0] : null;
      const [sud, nord, ovest, est] = Array.isArray(x?.boundingbox) ? x.boundingbox.map(Number) : [], punto = [Number(x?.lat), Number(x?.lon)];
      if (!x || !punto.every(Number.isFinite)) continue;
      const z = { punto, raggio: Math.max(RAGGIO, Number.isFinite(sud + nord + ovest + est) ? distanza([sud, ovest], [nord, est]) * 0.6 : 0) };
      zone.set(zona, z);
      return z;
    }
    return null;
  }
  async function trovaLuogo(luogo, zona, centro, vicino) {
    const punto = coordinate(luogo);
    if (punto) return { punto, nome: luogo };
    const chiave = `${piatto(luogo)}|${piatto(zona)}`;
    if (memoria.has(chiave)) return memoria.get(chiave);
    const c = centro?.punto, stretta = c && centro.raggio <= RAGGIO;
    const attorno = c ? `&lat=${c[0].toFixed(4)}&lon=${c[1].toFixed(4)}${stretta ? `&bbox=${[c[1] - 0.6, c[0] - 0.45, c[1] + 0.6, c[0] + 0.45].map((x) => x.toFixed(4)).join(",")}` : ""}` : "";
    const primo = await chiedi(`${PHOTON}?q=${parole(luogo)}${attorno}&lang=default&limit=10`), da = daPhoton(primo);
    let esito = scegli(luogo, da, centro, vicino), secondo = null;
    if (!esito?.sicuro) {
      secondo = await chiedi(`${NOMINATIM}?q=${parole(zona && !luogo.includes(",") ? `${luogo}, ${zona}` : luogo)}&format=jsonv2&limit=5&accept-language=it`);
      esito = scegli(luogo, [...da, ...daNominatim(secondo)], centro, vicino);
    }
    if (primo === null && secondo === null) throw new ErroreMappa("La ricerca dei luoghi ora non risponde. Riprova fra poco.");
    memoria.set(chiave, esito?.t ?? null);
    return esito?.t ?? null;
  }

  // src/mappe/percorso.ts
  function decodifica(testo, cifre = 5) {
    const punti = [], f = 10 ** cifre;
    let i = 0, lat = 0, lon = 0;
    const numero = () => {
      let v = 0, s = 0, b;
      do {
        b = testo.charCodeAt(i++) - 63;
        v |= (b & 31) << s;
        s += 5;
      } while (b >= 32 && i < testo.length);
      return v & 1 ? ~(v >> 1) : v >> 1;
    };
    while (i < testo.length) {
      lat += numero();
      lon += numero();
      punti.push([lat / f, lon / f]);
    }
    return punti;
  }
  function dislivello(quote) {
    let salita = 0, discesa = 0, base = quote[0] ?? 0;
    for (const q of quote) {
      if (Math.abs(q - base) < 5) continue;
      if (q > base) salita += q - base;
      else discesa += base - q;
      base = q;
    }
    return { salita: Math.round(salita), discesa: Math.round(discesa) };
  }
  var PROFILI = { piedi: "routed-foot/route/v1/foot", bici: "routed-bike/route/v1/bike", auto: "routed-car/route/v1/driving" };
  async function altezze(linea) {
    const passo = Math.max(1, Math.ceil(linea.length / 400));
    const shape = linea.filter((_, i) => i % passo === 0 || i === linea.length - 1).map(([lat, lon]) => ({ lat, lon }));
    const r = await chiedi(ALTEZZE, { method: "POST", body: JSON.stringify({ shape }) });
    const quote = Array.isArray(r?.height) ? r.height.filter((x) => typeof x === "number") : [];
    return quote.length === shape.length ? quote : null;
  }
  async function calcolaPercorso(punti, mezzo) {
    if (mezzo === "nessuno" || punti.length < 2) return null;
    const tappe = punti.map(([lat, lon]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join(";");
    const r = await chiedi(`${PERCORSI}/${PROFILI[mezzo]}/${tappe}?overview=full&geometries=polyline&steps=false`);
    const via = r?.routes?.[0];
    if (r?.code !== "Ok" || typeof via?.geometry !== "string") throw new ErroreMappa(r ? "Non c\u2019\xE8 una strada che unisce queste tappe." : "Il calcolo del percorso ora non risponde. Riprova fra poco.");
    const linea = decodifica(via.geometry);
    const quote = mezzo === "auto" ? null : await altezze(linea);
    return { linea, tratti: via.legs.map((l) => l.distance), metri: via.distance, secondi: via.duration, ...quote ? dislivello(quote) : { salita: null, discesa: null } };
  }

  // src/mappe/fondi.ts
  var OSM = '\xA9 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  var CORREGGI = '<a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">correggi la mappa</a>';
  var LATO = 20037508342789244e-9;
  var wms = (base, strato) => (z, x, y) => {
    const s = 2 * LATO / 2 ** z;
    return `${base}SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=${strato}&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg&BBOX=${x * s - LATO},${LATO - (y + 1) * s},${(x + 1) * s - LATO},${LATO - y * s}`;
  };
  var STRADE = { nome: "OpenStreetMap", url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, massimo: 19, firma: `${OSM} \xB7 ${CORREGGI}` };
  var SENTIERI = { nome: "OpenTopoMap", url: (z, x, y) => `https://tile.opentopomap.org/${z}/${x}/${y}.png`, massimo: 17, firma: `${OSM}, SRTM \xB7 <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (CC BY-SA)` };
  var MONDO = { nome: "Sentinel-2", url: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`, massimo: 14, firma: '<a href="https://cloudless.eox.at" target="_blank" rel="noopener">EOxCloudless</a> di EOX (dati Copernicus Sentinel 2016 e 2017)' };
  var AEREE = [
    {
      nome: "Emilia-Romagna 2023",
      minimo: 14,
      massimo: 20,
      url: wms("https://servizigis.regione.emilia-romagna.it/wms/agea2023_rgb?", "Agea2023_RGB"),
      firma: "Ortofoto AGEA 2023, Regione Emilia-Romagna",
      dove: [[45.02, 9.45], [45.08, 9.75], [44.96, 10.4], [44.95, 11.2], [44.92, 12.25], [44.2, 12.4], [43.98, 12.7], [43.9, 12.35], [43.85, 12], [44.12, 11.7], [44.17, 11.2], [44.12, 10.85], [44.25, 10.6], [44.45, 10], [44.5, 9.6], [44.75, 9.35]]
    },
    { nome: "Italia 2012", minimo: 14, massimo: 19, url: wms("https://wms.pcn.minambiente.it/ogc?map=/ms_ogc/WMS_v1.3/raster/ortofoto_colore_12.map&", "OI.ORTOIMMAGINI.2012.32"), firma: "Ortofoto AGEA 2012, Geoportale Nazionale", dove: [[47.1, 6.6], [47.1, 12], [38.7, 12], [38.7, 7.9], [43.7, 7.3]] },
    { nome: "Italia 2012", minimo: 14, massimo: 19, url: wms("https://wms.pcn.minambiente.it/ogc?map=/ms_ogc/WMS_v1.3/raster/ortofoto_colore_12.map&", "OI.ORTOIMMAGINI.2012.33"), firma: "Ortofoto AGEA 2012, Geoportale Nazionale", dove: [[46.7, 12], [46.5, 13.7], [42.3, 14.6], [42, 16.3], [40, 18.6], [36.5, 15.3], [35.4, 12.5], [38, 12]] },
    { nome: "Canarie", minimo: 13, massimo: 19, url: spagna, firma: '<a href="https://www.scne.es" target="_blank" rel="noopener">PNOA, scne.es</a> (CC BY 4.0)', dove: [[29.5, -18.3], [29.5, -13.3], [27.5, -13.3], [27.5, -18.3]] },
    { nome: "Spagna", minimo: 13, massimo: 19, url: spagna, firma: '<a href="https://www.scne.es" target="_blank" rel="noopener">PNOA, scne.es</a> (CC BY 4.0)', dove: [[43.8, -9.4], [43.4, -1.8], [42.7, 0.7], [42.5, 3.3], [40.2, 4.5], [38.6, 1.2], [36.6, -2], [36, -5.6], [37.2, -7.4], [39, -7], [41.8, -6.6], [41.9, -8.9]] }
  ];
  function spagna(z, x, y) {
    return `https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&tilematrix=${z}&tilerow=${y}&tilecol=${x}&format=image/jpeg`;
  }
  function dentro([lat, lon], giro) {
    let si = false;
    for (let i = 0, j = giro.length - 1; i < giro.length; j = i++) {
      const [a, b] = giro[i], [c, d] = giro[j];
      if (a > lat !== c > lat && lon < (d - b) * (lat - a) / (c - a) + b) si = !si;
    }
    return si;
  }
  var aereaDi = (p) => AEREE.find((z) => dentro(p, z.dove)) ?? null;
  var fondoDi = (v) => v === "mappa" ? STRADE : v === "sentieri" ? SENTIERI : MONDO;

  // src/mappe/immagine.ts
  var LATO2 = 1200;
  var BORDO = 90;
  var TESSERA = 256;
  var proietta = ([lat, lon], z) => {
    const n = TESSERA * 2 ** z, r = lat * Math.PI / 180;
    return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n];
  };
  var carica = (url) => new Promise((ok) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = url;
  });
  var soloTesto = (html) => html.replace(/<[^>]+>/g, "").replace(" \xB7 correggi la mappa", "");
  function inquadra(punti, vista) {
    const medio = [(Math.min(...punti.map((p) => p[0])) + Math.max(...punti.map((p) => p[0]))) / 2, (Math.min(...punti.map((p) => p[1])) + Math.max(...punti.map((p) => p[1]))) / 2];
    const base = fondoDi(vista), aerea = vista === "satellite" ? aereaDi(medio) : null;
    let z = Math.min(17, aerea?.massimo ?? base.massimo);
    const misura = () => {
      const q = punti.map((p) => proietta(p, z)), xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
      return { largo: Math.max(...xs) - Math.min(...xs), alto: Math.max(...ys) - Math.min(...ys), centro: [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2] };
    };
    while (z > 1 && Math.max(misura().largo, misura().alto) > LATO2 - 2 * BORDO) z--;
    return { z, centro: misura().centro, fondo: aerea && z >= (aerea.minimo ?? 0) ? aerea : base };
  }
  async function immagine(tappe, linea, vista) {
    const { z, centro, fondo } = inquadra(linea.length ? [...linea, ...tappe] : tappe, vista);
    const tela = document.createElement("canvas");
    tela.width = tela.height = LATO2;
    const g = tela.getContext("2d");
    g.fillStyle = "#dcdcdc";
    g.fillRect(0, 0, LATO2, LATO2);
    const x0 = centro[0] - LATO2 / 2, y0 = centro[1] - LATO2 / 2, n = 2 ** z, lavori = [];
    for (let x = Math.floor(x0 / TESSERA); x * TESSERA < x0 + LATO2; x++) for (let y = Math.max(0, Math.floor(y0 / TESSERA)); y * TESSERA < y0 + LATO2 && y < n; y++) {
      lavori.push(async () => {
        const i = await carica(fondo.url(z, (x % n + n) % n, y));
        if (i) g.drawImage(i, Math.round(x * TESSERA - x0), Math.round(y * TESSERA - y0));
        return Boolean(i);
      });
    }
    const esiti = [];
    while (lavori.length) esiti.push(...await Promise.all(lavori.splice(0, 4).map((f) => f())));
    if (!esiti.some(Boolean)) throw new Error("Lo sfondo della mappa ora non si carica. Riprova.");
    const qui = (p) => {
      const [x, y] = proietta(p, z);
      return [x - x0, y - y0];
    };
    if (linea.length) {
      g.lineJoin = g.lineCap = "round";
      for (const [colore, spesso] of [["#ffffff", 11], ["#E0109F", 6]]) {
        g.beginPath();
        linea.forEach((p, i) => i ? g.lineTo(...qui(p)) : g.moveTo(...qui(p)));
        g.strokeStyle = colore;
        g.lineWidth = spesso;
        g.stroke();
      }
    }
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "bold 24px sans-serif";
    for (let i = tappe.length - 1; i >= 0; i--) {
      const [x, y] = qui(tappe[i]);
      g.beginPath();
      g.arc(x, y, 20, 0, 7);
      g.fillStyle = "#0E0B0F";
      g.fill();
      g.strokeStyle = "#ffffff";
      g.lineWidth = 4;
      g.stroke();
      g.fillStyle = "#ffffff";
      g.fillText(String(i + 1), x, y + 1);
    }
    const firma = soloTesto(fondo.firma) + (/OpenStreetMap/.test(fondo.firma) ? "" : " \xB7 percorso \xA9 OpenStreetMap");
    g.font = "18px sans-serif";
    g.textAlign = "right";
    const largo = g.measureText(firma).width + 20;
    g.fillStyle = "rgba(255,255,255,.85)";
    g.fillRect(LATO2 - largo, LATO2 - 32, largo, 32);
    g.fillStyle = "#222";
    g.fillText(firma, LATO2 - 10, LATO2 - 15);
    const b = await new Promise((ok) => tela.toBlob(ok, "image/jpeg", 0.88));
    if (!b) throw new Error("Immagine non creata. Riprova.");
    return new Uint8Array(await b.arrayBuffer());
  }
  return __toCommonJS(entrata_exports);
})();
