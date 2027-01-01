// [Codex] Campione supplementare fissato prima degli interventi. Non
// viene caricato dal workflow delle 29 domande. Stesso profilo sintetico.
/** @type {Array<[string, string[], boolean]>} */
const casi = [
  ['agenda', ['Che mostre ci sono oggi a Modena? Indica il giorno e la sede.'], true],
  ['tempo', ['Previsioni meteo per Parma oggi?', 'E dopodomani?'], true],
  ['concerto', ['Ci sono concerti a Ravenna domani sera? Evita gli appuntamenti pomeridiani.'], true],
  ['rassegna', ['Riassumi le principali notizie di oggi in Italia.'], true],
  ['cronaca', ['Cerca le notizie di oggi dal mondo. Distingui la data degli eventi.'], true],
  ['cambio', ['Quali programmi TV ci sono oggi pomeriggio?', 'E in prima serata?'], true],
  ['pasto', ['Proponi un pranzo veloce con riso e verdure. Indica anche il condimento.'], false],
  ['vincolo', ['Idee per una cena vegetariana senza latticini?'], false],
  ['terreni', ['Tra edifici non aderenti, cosa prescrive l’articolo 873? Distingui la norma dai regolamenti comunali.'], false],
  ['calcolo', ['Un prodotto da 160 euro cala del 25% e poi aumenta del 25%. Quanto costa alla fine?'], false],
  ['voci', ['Crea un Excel con tre voci di manutenzione e un totale che si aggiorni se cambio i prezzi.'], false],
  ['richiamo', ['Che lavoro fa mia sorella e in quale città?'], false],
];
export const VARIANTI = casi.map(([id,d,web]) => ({id,d,web}));
