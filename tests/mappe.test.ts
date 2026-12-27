import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { conAllegato, leggiOpere } from '@/lib/opere';
import { gpx, kml, linkGoogle } from '@/mappe/esporta';
import { aereaDi } from '@/mappe/fondi';
import { coordinate, distanza, erroreItinerario, leggiItinerario } from '@/mappe/formato';
import { inquadra } from '@/mappe/immagine';
import { centroDi, somiglianza, trovaLuogo } from '@/mappe/luoghi';
import { calcolaPercorso, decodifica, dislivello, tempo } from '@/mappe/percorso';
import { capacitaDi, istruzioniCapacita, operaGuasta, richiestaDi, sistemaOpera } from '@/server/capacita';
import { guidaApp } from '@/server/guida';

const foto = (t: string) => conAllegato(t, { id: 'a1', tipo: 'immagine', nome: 'gita.jpg', scheda: 'Immagine 800x1200' });

describe('capisce quando serve una mappa', () => {
  it.each([
    'Fammi la mappa del percorso a piedi da Piazza Maggiore a San Luca', 'puoi generare una mappa con queste tappe?', 'Creami un itinerario in bici da Ferrara a Comacchio', 'trova il percorso a piedi da Porretta a Castelluccio',
    'Mostrami la vista satellitare di Machu Picchu', 'Vorrei vedere dal satellite la foto satellitare di Vergato', 'Fammi vedere su OpenStreetMap dove si trova Riola', 'Dammi il GPX del giro del lago', 'Come si arriva a piedi da Vergato a Riola?',
    'Tracciami un sentiero da Lizzano al Corno alle Scale', 'Calcola il tragitto in auto da Bologna a Ravenna', 'proponi una passeggiata di 8 km con partenza da Sasso Marconi',
  ])('%s', (t) => expect(richiestaDi([t])).toBe('mappa'));
  it.each(['Riesci a generarmi la mappa di questo percorso?', 'Fammi il percorso di questo trekking', 'crea la mappa con queste tappe'])('con la foto di un elenco: %s', (t) => expect(richiestaDi([foto(t)], 'immagine')).toBe('mappa'));
  it.each([
    'Crea una mappa concettuale sulla fotosintesi', 'Fammi una mappa mentale del progetto', 'Trovami una mappa storica di Bologna', 'Che percorso di studi serve per fare il geologo?', 'Come si legge una mappa?', 'Spiegami il percorso dell’acqua nel corpo',
    'Che strada mi consigli per imparare il tedesco?', 'Vado a piedi al lavoro, fa bene?', 'Quanto dura una pedalata per dimagrire?', 'Disegna la mappa del tesoro per mio figlio', 'Che giro ha fatto la palla?', 'Scrivi una mail al cliente', 'Descrivi questo giro di frase',
  ])('non è una mappa: %s', (t) => expect(richiestaDi([t])).not.toBe('mappa'));
  it('gli altri lavori restano com’erano', () => {
    expect(richiestaDi(['Crea un PDF con il programma della gita a piedi da A a Bologna'])).toBe('documento'); expect(richiestaDi(['Fammi un modello 3D della mappa di Bologna'])).toBe('solido');
    expect(richiestaDi([foto('Ridisegna questa pianta in DWG')], 'immagine')).toBe('disegno'); expect(richiestaDi([foto('Descrivi questa foto')], 'immagine')).toBeNull();
  });
  it('dopo una mappa si continua solo se si parla della mappa', () => {
    const r = 'Ecco.\n<<<MAPPA Giro\ntappa: Vergato\ntappa: Riola\n<<<FINE';
    for (const t of ['fallo in bici', 'aggiungi una tappa a Marzabotto', 'la terza è sbagliata, è via Roma']) expect(capacitaDi(['x', t], r)).toBe('mappa');
    for (const t of ['che tempo farà domenica?', 'grazie', 'chi ha vinto ieri?']) expect(capacitaDi(['x', t], r)).toBeNull();
  });
  it('le istruzioni non lasciano dire «non posso» e l’esempio è valido', () => {
    const i = istruzioniCapacita('mappa', false, '', 'immagine');
    expect(i).toContain('Non dire che non puoi accedere alle mappe'); expect(i).toContain('copia i nomi così come sono scritti');
    expect(operaGuasta(i.slice(i.indexOf('<<<MAPPA'), i.indexOf('<<<FINE') + 8), 'mappa')).toBeNull();
    const g = guidaApp('riesci a fare la mappa di un percorso?'); expect(g).toContain('OpenStreetMap'); expect(g.length).toBeLessThan(5_400);
  });
});

describe('legge il blocco', () => {
  it('toglie numeri, chilometri e simboli rimasti dall’elenco', () => {
    expect(leggiItinerario('zona: Vergato, Bologna\nmezzo: a piedi\ntappa: 1. Stazione | Partenza\ntappa: Via Roma – 0,8 km\ntappa: Riola (~2,2 km)\narrivo: Stazione')).toEqual({ zona: 'Vergato, Bologna', mezzo: 'piedi', tappe: [{ luogo: 'Stazione', nota: 'Partenza' }, { luogo: 'Via Roma', nota: '' }, { luogo: 'Riola', nota: '' }, { luogo: 'Stazione', nota: 'Arrivo' }] });
    expect(leggiItinerario('tappa: Via 4 Novembre 12')).toMatchObject({ mezzo: 'nessuno', tappe: [{ luogo: 'Via 4 Novembre 12' }] });
  });
  it('ciò che non si capisce torna a un’altra AI con il motivo', () => {
    expect(erroreItinerario('zona: Bologna')).toMatch(/manca/); expect(erroreItinerario('tappa: A\nSvolta a destra')).toMatch(/riga non capita/); expect(erroreItinerario('mezzo: elicottero\ntappa: A')).toMatch(/mezzo/);
    expect(erroreItinerario(Array.from({ length: 26 }, (_, i) => `tappa: Luogo ${i}x`).join('\n'))).toMatch(/25/);
    expect(operaGuasta('Puoi usare Python con Folium.', 'mappa')).toBe('opera mancante'); expect(operaGuasta('Da dove parti?', 'mappa')).toBeNull(); expect(operaGuasta('<<<MAPPA x\nciao\n<<<FINE', 'mappa')).toMatch(/^mappa non valida/);
  });
  it('accetta le righe scritte senza cornice', () => {
    const o = leggiOpere(sistemaOpera('Ecco il giro.\n```\nzona: Vergato\nmezzo: piedi\ntappa: Stazione\ntappa: Riola\n```\nBuona gita', 'mappa')).opere;
    expect(o).toHaveLength(1); expect(leggiItinerario(o[0].corpo)).toMatchObject({ tappe: [{ luogo: 'Stazione' }, { luogo: 'Riola' }] });
    expect(sistemaOpera('Da dove parti?', 'mappa')).toBe('Da dove parti?');
  });
  it('coordinate e distanze', () => { expect(coordinate('44.4938, 11.3428')).toEqual([44.4938, 11.3428]); expect(coordinate('Via Roma 12, 40')).toBeNull(); expect(coordinate('95.1234, 11.3428')).toBeNull(); expect(distanza([44.4938, 11.3428], [44.4791, 11.2982])).toBeGreaterThan(3_800); });
});

let risposte: (url: string, init?: RequestInit) => unknown, chiamate: string[];
beforeEach(() => {
  chiamate = []; vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 500 });
  vi.stubGlobal('fetch', async (u: string, init?: RequestInit) => { chiamate.push(u); const r = risposte(u, init); return r === null ? new Response('', { status: 503 }) : Response.json(r); });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const p = (nome: string, lat: number, lon: number, altro = {}) => ({ geometry: { coordinates: [lon, lat] }, properties: { name: nome, city: 'Vergato', osm_key: 'place', osm_value: 'village', ...altro } });

describe('trova i luoghi', () => {
  it('somiglianza: una lettera si perdona, un nome diverso no', () => {
    expect(somiglianza('Via Montefiorina', 'Via Montefiorino Vergato')).toBe(1); expect(somiglianza('Chiesa di San Giacomo', 'Chiesa di San Martino')).toBe(0); expect(somiglianza('Conad', 'Porretta Terme')).toBe(0); expect(somiglianza('Playa de las Teresitas', 'Las Teresitas')).toBe(1);
  });
  it('numeri scritti in modi diversi, e il paese prima di ciò che ne porta il nome', async () => {
    expect(somiglianza('Piazza XV Agosto', 'Piazza Quindici Agosto')).toBe(1); expect(somiglianza('Via 4 Novembre', 'Via Quattro Novembre')).toBe(1); expect(somiglianza('Via XX Settembre', 'Via XXV Aprile')).toBe(0);
    risposte = (u) => (u.includes('photon') ? { features: [p('Farmacia Comunale Vidiciatico', 44.17, 10.87, { osm_key: 'amenity' }), p('Vidiciatico', 44.1689, 10.8706)] } : []); expect((await trovaLuogo('Vidiciatico', 'zona quattro', null, null))!.nome).toMatch(/^Vidiciatico/);
    risposte = (u) => (u.includes('photon') ? { features: [p('Calle Puerto Rico', 28.17, -16.74, { osm_key: 'highway', county: 'Santa Cruz de Tenerife' })] } : []); expect(await trovaLuogo('Puerto de la Cruz', 'zona cinque', null, null)).toBeNull();
    risposte = (u) => (u.includes('photon') ? { features: [p('San Mamante', 44.16, 10.89, { city: 'Lizzano', osm_key: 'amenity', osm_value: 'place_of_worship' }), p('Bar', 44.16, 10.88, { city: 'Lizzano', osm_key: 'amenity', osm_value: 'bar' })] } : []); expect((await trovaLuogo('Chiesa di Lizzano', 'zona sei', null, null))!.nome).toMatch(/^San Mamante/);
  });
  it('fra omonimi sceglie quello del genere giusto e più vicino alla tappa prima', async () => {
    risposte = () => ({ features: [p('Riola', 44.30, 11.20, { osm_key: 'shop' }), p('Via Riola', 44.24, 11.10, { osm_key: 'highway', osm_value: 'residential' }), p('Via Riola', 44.40, 11.30, { osm_key: 'highway', osm_value: 'residential' })] });
    expect((await trovaLuogo('Via Riola', 'zona uno', { punto: [44.28, 11.11], raggio: 60_000 }, [44.39, 11.29]))!.punto).toEqual([44.40, 11.30]);
  });
  it('un omonimo lontano non vale: si passa a Nominatim, poi si dice che non c’è', async () => {
    risposte = (u) => (u.includes('photon') ? { features: [p('Piazza della Pace', 41.9, 12.5)] } : []);
    expect(await trovaLuogo('Piazza della Pace', 'zona due', { punto: [44.28, 11.11], raggio: 60_000 }, null)).toBeNull(); expect(chiamate.map((u) => new URL(u).host)).toEqual(['photon.komoot.io', 'nominatim.openstreetmap.org']); expect(decodeURIComponent(chiamate[1])).toContain('Piazza della Pace, zona due');
    // Lo stesso luogo non si chiede due volte.
    await trovaLuogo('Piazza della Pace', 'zona due', { punto: [44.28, 11.11], raggio: 60_000 }, null); expect(chiamate).toHaveLength(2);
  });
  it('zona dal nome preciso al più largo; servizi fermi = errore, non «non trovato»', async () => {
    risposte = (u) => (decodeURIComponent(u).includes('q=Frazione Ignota') ? [] : [{ lat: '44.28', lon: '11.11', boundingbox: ['44.2', '44.3', '11.0', '11.2'] }]); expect(await centroDi('Frazione Ignota, Vergato')).toEqual({ punto: [44.28, 11.11], raggio: 60_000 });
    risposte = () => [{ lat: '42.6', lon: '12.6', boundingbox: ['35.3', '47.1', '6.6', '18.8'] }]; expect((await centroDi('Italia'))!.raggio).toBeGreaterThan(600_000);
    risposte = () => null; await expect(trovaLuogo('Riola', 'zona tre', null, null)).rejects.toThrow(/non risponde/);
  });
  it('una chiave incollata per sbaglio non parte', async () => { risposte = () => ({ features: [] }); await trovaLuogo(`Via gsk_${'a1'.repeat(15)}`, '', null, null); expect(chiamate.join()).not.toContain('gsk_'); });
  it('al massimo una richiesta al secondo per servizio', async () => {
    risposte = () => ({ features: [p('Riola', 44.23, 11.05)] }); const da = Date.now(); await Promise.all([1, 2, 3].map((i) => trovaLuogo('Riola', `zona ${i}x`, null, null))); expect(Date.now() - da).toBeGreaterThanOrEqual(2_200);
  });
});
describe('calcola il percorso', () => {
  it('decodifica la linea come da esempio pubblico', () => expect(decodifica('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]));
  it('dislivello senza i saltelli, tempo che conta la salita', () => {
    expect(dislivello([100, 102, 99, 103, 150, 148, 120])).toEqual({ salita: 50, discesa: 30 });
    const v = { linea: [], tratti: [], metri: 5_000, secondi: 3_600, salita: 300, discesa: 0 }; expect(tempo(v, 'piedi')).toBe(5_400); expect(tempo(v, 'bici')).toBe(3_600);
  });
  it('profilo giusto, altezze facoltative, in auto mai', async () => {
    const via = { code: 'Ok', routes: [{ geometry: '_p~iF~ps|U_ulLnnqC_mqNvxq`@', distance: 900, duration: 600, legs: [{ distance: 400 }, { distance: 500 }] }] };
    risposte = (u) => (u.includes('/height') ? null : via); const r = await calcolaPercorso([[44, 11], [44.1, 11.1], [44, 11]], 'piedi'); expect(r).toMatchObject({ metri: 900, tratti: [400, 500], salita: null }); expect(chiamate[0]).toContain('/routed-foot/route/v1/foot/11.000000,44.000000;11.100000,44.100000;11.000000,44.000000?');
    chiamate = []; await calcolaPercorso([[44, 11], [44.1, 11.1]], 'auto'); expect(chiamate).toHaveLength(1); expect(chiamate[0]).toContain('/routed-car/route/v1/driving/');
    expect(await calcolaPercorso([[44, 11]], 'piedi')).toBeNull(); risposte = () => ({ code: 'NoRoute' }); await expect(calcolaPercorso([[44, 11], [28, -16]], 'piedi')).rejects.toThrow(/Non c’è una strada/);
  });
});
describe('esporta', () => {
  const t = [{ punto: [44.1, 11.1] as [number, number], nome: 'Bar "A" <b> & C' }, { punto: [44.2, 11.2] as [number, number], nome: 'B' }];
  it('GPX e KML validi anche con nomi strani, con la fonte', () => {
    const g = gpx('Giro & co', t, [[44.1, 11.1], [44.2, 11.2]]), k = kml('Giro', t, [[44.1, 11.1], [44.2, 11.2]]);
    expect(g).toContain('<name>Bar &quot;A&quot; &lt;b&gt; &amp; C</name>'); expect(g).toContain('<trkpt lat="44.1" lon="11.1"/>'); expect(k).toContain('11.1,44.1 11.2,44.2'); for (const x of [g, k]) expect(x).toContain('OpenStreetMap contributors');
  });
  it('Google Maps riceve al massimo nove tappe intermedie, partenza e arrivo sempre', () => {
    const punti = Array.from({ length: 20 }, (_, i) => [44 + i / 100, 11] as [number, number]), u = new URL(linkGoogle(punti, 'bici')); expect(u.searchParams.get('waypoints')!.split('|')).toHaveLength(9); expect(u.searchParams.get('origin')).toBe('44.000000,11.000000'); expect(u.searchParams.get('destination')).toBe('44.190000,11.000000'); expect(u.searchParams.get('travelmode')).toBe('bicycling');
  });
  it('la fotografia aerea giusta per ogni luogo', () => {
    expect(aereaDi([44.4938, 11.3428])?.nome).toBe('Emilia-Romagna 2023'); expect(aereaDi([43.7731, 11.2558])?.nome).toBe('Italia 2012'); expect(aereaDi([41.9, 12.5])?.nome).toBe('Italia 2012'); expect(aereaDi([28.1227, -16.7255])?.nome).toBe('Canarie'); expect(aereaDi([40.4168, -3.7038])?.nome).toBe('Spagna'); expect(aereaDi([-13.16, -72.54])).toBeNull(); expect(aereaDi([48.85, 2.35])).toBeNull();
  });
  it('l’immagine tiene tutto dentro e non chiede troppe tessere', () => {
    const giro: [number, number][] = [[44.44, 11.07], [44.41, 11.03], [44.44, 11.05]], q = inquadra(giro, 'mappa'); expect(q.z).toBeGreaterThanOrEqual(13); expect(q.z).toBeLessThanOrEqual(15); expect(inquadra([[44.4938, 11.3428]], 'satellite').fondo.nome).toBe('Emilia-Romagna 2023'); expect(inquadra([[60, -120], [-30, 150]], 'satellite')).toMatchObject({ fondo: { nome: 'Sentinel-2' } });
  });
});
