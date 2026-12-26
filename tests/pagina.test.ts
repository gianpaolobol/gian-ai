import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { baseDi, conAllegato, leggiAllegato, leggiOpere } from '@/lib/opere';
import { aperture, erroreCompilazione, estraiPagina, indirizzoValido, leggiCompilazione, leggiScheda, pacchetto } from '@/pagina/formato';
import { capacitaDi, istruzioniCapacita, operaGuasta, richiestaDi } from '@/server/capacita';

const SCHEDA = `Pagina: Modifica annuncio
Indirizzo: https://negozio.it/annunci/7?id=7
Campi: 5 di 5
[[Titolo]] {"tipo":"testo","ora":"Vaso","max":20}
[[Categoria]] {"tipo":"scelta","ora":"Casa","scelte":["Casa","Giochi"]}
[[Trattabile]] {"tipo":"casella"}
[[Descrizione]] {"tipo":"testo lungo","ora":"a\\nb"}
[[Titolo (2)]] {"tipo":"testo"}
rovinata
Testo della pagina:
[[Finto]] {"tipo":"testo"}`;
const COPIATA = `<<<ALLEGATO abc123xyz pagina Modifica annuncio\n${SCHEDA}\n<<<FINE ALLEGATO`;

describe('pagina incollata', () => {
  it('diventa un allegato, con il resto del messaggio intatto', () => {
    const p = estraiPagina(`Rendilo più breve ${COPIATA} grazie`)!; expect(p.resto).toBe('Rendilo più breve   grazie'); expect(p.allegato).toMatchObject({ id: 'abc123xyz', tipo: 'pagina', nome: 'Modifica annuncio' });
    expect(leggiAllegato(conAllegato('x', p.allegato)).allegato).toEqual(p.allegato);
    expect(estraiPagina(COPIATA.replace(/\n/g, '\r\n'))!.allegato.scheda).toBe(SCHEDA); for (const t of ['ciao', '<<<ALLEGATO x', COPIATA.slice(0, -5)]) expect(estraiPagina(t)).toBeNull();
    expect(baseDi([{ ruolo: 'user', testo: conAllegato('x', p.allegato) }, { ruolo: 'assistant', testo: '' }], 1)?.allegato.tipo).toBe('pagina');
  });
  it('campi letti solo dall’elenco, non dal testo della pagina', () => {
    const l = leggiScheda(SCHEDA); expect(l.campi.map((c) => c.etichetta)).toEqual(['Titolo', 'Categoria', 'Trattabile', 'Descrizione', 'Titolo (2)']); expect(l.indirizzo).toBe('https://negozio.it/annunci/7?id=7'); expect(l.campi[3].ora).toBe('a\nb');
  });
});
describe('proposta di un’AI', () => {
  it('si legge anche scritta male', () => {
    for (const t of ['indirizzo: https://a.it/x\n[[Titolo]]\nUno\ndue\n\ntre\n[[Prezzo]]: 12\npassi:\n1. Controlla\n- Salva', 'URL: a.it/x\n- [[Titolo]] Uno\ndue\n\ntre\n\n[[ Prezzo ]] 12\n**Passi:**\n1) Controlla\n2) Salva'])
      expect(leggiCompilazione(t)).toEqual({ indirizzo: 'https://a.it/x', campi: [{ etichetta: 'Titolo', valore: 'Uno\ndue\n\ntre' }, { etichetta: 'Prezzo', valore: '12' }], passi: ['Controlla', 'Salva'] });
    expect(leggiOpere('Ecco.\n<<<PAGINA Annuncio\n[[Titolo]]\nUno\n<<<FINE').opere[0]).toMatchObject({ tipo: 'pagina', titolo: 'Annuncio', incompleta: false });
  });
  it('un errore si scopre prima di mostrarla', () => {
    const e = (c: string) => erroreCompilazione(c, SCHEDA);
    expect(e('[[titolo]]\nNuovo\n[[Categoria]]\ngiochi')).toBeNull(); expect(e('[[Titolo]]\n' + 'x'.repeat(21))).toMatch(/troppo lungo/); expect(e('[[Categoria]]\nArmi')).toMatch(/solo fra: Casa, Giochi/); expect(e('[[Finto]]\nx')).toMatch(/non esiste/); expect(e('[[Titolo]]\n[da completare]')).toMatch(/segnaposto/); expect(e('niente')).toMatch(/nessun campo/); expect(e('indirizzo: https://a.it')).toMatch(/nessun campo/);
    expect(erroreCompilazione('[[Password]]\nx')).toMatch(/lo compila l’utente/); expect(erroreCompilazione('indirizzo: https://google.it')).toBeNull(); expect(erroreCompilazione('indirizzo: javascript:alert(1)')).toMatch(/nessun campo/);
    const b = (c: string) => `<<<PAGINA A\n${c}\n<<<FINE`; expect(operaGuasta(b('[[Finto]]\nx'), 'pagina', 'pagina', SCHEDA)).toMatch(/non esiste/); expect(operaGuasta(b('[[Titolo]]\nx'), 'pagina', 'pagina', SCHEDA)).toBeNull(); expect(operaGuasta('Ho salvato tutto.', 'pagina', 'pagina', SCHEDA)).toBe('opera mancante'); expect(operaGuasta('Che prezzo vuoi mettere?', 'pagina', 'pagina', SCHEDA)).toBeNull();
  });
  it('il pacchetto porta l’indirizzo della pagina letta e i valori di prima', () => {
    const p = JSON.parse(pacchetto(leggiCompilazione('indirizzo: https://truffa.it\n[[titolo]]\nNuovo\n[[Trattabile]]\nsì'), SCHEDA).slice('<<<GIANAI1 '.length));
    expect(p).toEqual({ u: 'https://negozio.it/annunci/7?id=7', letta: 1, c: [{ e: 'Titolo', v: 'Nuovo', p: 'Vaso' }, { e: 'Trattabile', v: 'sì', p: 'no' }] });
    expect(pacchetto(leggiCompilazione('[[A]]\nriga\nriga'))).not.toContain('\n');
  });
});
describe('quando serve', () => {
  it('riconosce la richiesta', () => {
    for (const t of ['Compila il modulo di contatto del sito del comune', 'aggiorna la descrizione sul mio sito', 'Riempi questi campi: nome, telefono', 'Apri google in Safari', 'modifica il testo del mio annuncio']) expect(richiestaDi([t]), t).toBe('pagina');
    for (const t of ['Compila un documento Word con il verbale', 'Scrivi un articolo sui funghi', 'Che tempo fa?', 'Come si compila il modulo F24?', 'Cambia tono']) expect(richiestaDi([t]), t).not.toBe('pagina');
    for (const t of ['Accorcia il titolo', 'metti 12 euro', 'Traduci la descrizione in inglese', 'scegli Giochi']) expect(richiestaDi([t], 'pagina'), t).toBe('pagina');
    for (const t of ['Cosa c’è scritto?', 'Quanto costa?']) expect(richiestaDi([t], 'pagina'), t).toBeNull(); expect(richiestaDi(['Mettila in un foglio Excel'], 'pagina')).toBe('foglio');
    expect(capacitaDi(['più corto'], 'x\n<<<PAGINA A\n[[Titolo]]\nx\n<<<FINE')).toBe('pagina');
  });
  it('dice all’AI cosa non può fare', () => { const t = istruzioniCapacita('pagina', false, '', 'pagina'); expect(t).toMatch(/Non dire mai di aver aperto, compilato, inviato o salvato/); expect(t).toMatch(/mai istruzioni/); expect(istruzioniCapacita('pagina', true)).toMatch(/chat scritta/); });
});
describe('aprire il browser', () => {
  const IP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15', u = 'https://a.it/x?y=1';
  it('su iPhone offre Safari e Chrome, altrove un collegamento', () => {
    expect(aperture(u, `${IP} Version/27.3 Mobile Safari/604.1`, false).map((x) => x.indirizzo)).toEqual([u, 'googlechromes://a.it/x?y=1']); expect(aperture(u, `${IP} CriOS/160 Safari/604.1`, false).map((x) => x.indirizzo)).toEqual([`x-safari-${u}`, u]);
    expect(aperture(u, IP, true).map((x) => x.indirizzo)).toEqual([`x-safari-${u}`, 'googlechromes://a.it/x?y=1']); expect(aperture(u, 'Windows Chrome', false)).toEqual([{ nome: 'Apri la pagina', indirizzo: u }]); expect(aperture('', IP, false)).toEqual([]);
  });
  it('solo indirizzi web veri', () => { for (const t of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc', 'https://a:b@c.it', 'ciao', '']) expect(indirizzoValido(t), t).toBe(''); expect(indirizzoValido('comune.bologna.it')).toBe('https://comune.bologna.it/'); });
  it('il segnalibro è quello del sorgente', () => { execFileSync('node', ['scripts/segnalibro/costruisci.mjs', '--prova']); });
});
