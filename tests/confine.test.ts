// [Codex] Art. 873 c.c. e distanze dai confini sono concetti distinti.
import { expect, it } from 'vitest';
import { verificaSignificato } from '@/server/semantica';
const q = 'Qual è la distanza minima fra costruzioni secondo il codice civile?';
const verifica = (t: string, domanda = q) => verificaSignificato(domanda,t,new Date('2027-01-01T10:00:00Z'));

it.each([
  'Chi costruisce per primo decide a quale distanza dal confine edificare (rispettando comunque i 3 metri dal confine o la metà dello spazio tra le due future costruzioni, se il regolamento locale prevede una distanza maggiore tra edifici).',
  'Chi costruisce deve rispettare tre metri dal confine.',
  'L’art. 873 c.c. impone almeno 3 metri dal confine.',
  'Occorre tenere una distanza minima di 3 m dal confine.',
])('scarta la prescrizione generale sbagliata in %s', t => expect(verifica(t)).toContain('confine'));
it.each([
  'La regola generale è di tre metri tra le costruzioni.',
  'Non devi rispettare tre metri dal confine in ogni caso.',
  'Non è vero che il codice impone 3 metri dal confine.',
  'Il regolamento comunale impone almeno 3 metri dal confine.',
  'Ad esempio, un vicino costruisce a 3 metri dal confine.',
  'Se devi rispettare 3 metri dal confine, verifica il piano urbanistico.',
  'Il primo edificio dista tre metri dal confine.',
  'Il regolamento locale può imporre tre metri dal confine.',
  'La distanza tra fabbricati non si misura dal confine.',
])('conserva precisazioni, esempi e regole locali in %s', t => expect(verifica(t)).toBeNull());
it.each(['Traduci: '+q, 'Distanza tra edifici secondo il codice civile svizzero?', 'Distanza dal confine secondo il codice civile?', 'Distanza tra finestre di edifici secondo il codice civile?'])
('non applica la regola a %s', domanda => expect(verifica('Il proprietario deve rispettare 3 metri dal confine.', domanda)).toBeNull());
it.each([
  'Per i fabbricati non aderenti, l’art. 873 c.c. impone 3 metri dal confine.',
  'In assenza di regolamenti locali, l’art. 873 impone 3 metri dal confine.',
  'Il regolamento comunale non lo richiede, ma il codice impone 3 metri dal confine.',
  'Non è vero che il codice impone 3 metri dal confine. Tuttavia devi rispettare 3 metri dal confine.',
  'Il regolamento comunale non conta, l’articolo 873 prescrive 3 metri dal confine.',
])('la negazione non riguarda la prescrizione in %s', t => expect(verifica(t)).toBeTruthy());
it.each([
  'Devi rispettare 3 metri dal confine solo se lo prescrive il regolamento comunale.',
  '“Il codice civile impone 3 metri dal confine” è falso.',
  'È sbagliato dire che il codice civile impone 3 metri dal confine.',
  'Devi rispettare 3 metri dal confine, se previsto dal regolamento locale.',
  'Se la norma locale lo richiede, devi rispettare 3 metri dal confine.',
  'Il codice non impone 3 metri dal confine.',
  'Non è corretto dire che devi rispettare 3 metri dal confine.',
  'Chi sostiene che il codice impone 3 metri dal confine sbaglia.',
])('preserva anche le smentite e le condizioni in %s', t => expect(verifica(t)).toBeNull());
it.each([
  'Il regolamento locale, art. 12, impone 3 metri dal confine.',
  'Il regolamento comunale, per questa zona, impone 3 metri dal confine.',
  'Se il piano lo richiede, devi rispettare 3 metri dal confine.',
  'La previsione del Comune impone almeno 3 metri dal confine.',
  'Occorre tenere 3 m dal confine, ad esempio, se lo stabilisce il piano locale.',
  'In questa zona il Comune impone sempre tre metri dal confine.',
  'Il codice civile non impone sempre 3 metri dal confine.',
])('mantiene il soggetto anche con incisi in %s', t => expect(verifica(t)).toBeNull());
it.each([
  'Il codice civile impone sempre 3 metri dal confine.',
  'Il Comune richiama il codice civile, che impone 3 metri dal confine.',
  'Il codice civile, per le nuove costruzioni, impone sempre 3 metri dal confine.',
])('individua il soggetto della prescrizione in %s', t => expect(verifica(t)).toBeTruthy());
