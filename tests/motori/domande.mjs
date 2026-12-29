// Fatti stabili e controllabili: conta se il motore apre una pagina e trova quello giusto. Nessun dato personale.
export const DOMANDE = [
  ['Quanto è alto il Monte Cimone in metri?', /2[.\s]?165/],
  ['In che anno è stata inaugurata la biblioteca Salaborsa di Bologna?', /2001/],
  ['Quanti abitanti ha circa il comune di Bologna?', /3[89]\d[.\s]?\d{3}|39\d\s?mila|390/],
  ['Chi ha progettato il ponte della Costituzione a Venezia?', /Calatrava/i],
  ['Qual è il numero unico europeo per le emergenze?', /112/],
  ['In che regione si trova il Parco nazionale dello Stelvio? Elencale tutte.', /Lombardia[\s\S]*Trentino|Trentino[\s\S]*Lombardia/i],
];
