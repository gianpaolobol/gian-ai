// [Codex] Riscontro lessicale conservativo sul testo che riceve il modello.
// La data di pubblicazione non prova il giorno del concerto o della previsione.
import { dataRoma, giornoRoma } from './coerenza';

const normalizza = (t: string) => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
  .replace(/[^\p{L}\d]+/gu,' ').trim();
const meteo = /\b(?:meteo|previsioni del tempo|previsioni meteo|che tempo (?:fa|fara))\b/;
const agenda = /\b(?:concert[oi]|event[oi]|mostr[ae]|spettacol[oi])\b/;
export function criterioLocale(domanda: string, ora: Date) {
  const q = normalizza(domanda.replace(/[?.!]\s*(?:indica|specifica|includi) (?:il giorno|la data)(?: e (?:la sede|il luogo|l.orario))?[.! ]*$/i,''));
  const giorni = q.match(/\b(?:oggi|domani|dopodomani|stasera)\b/g);
  const tempo = meteo.test(q);
  if (!giorni || giorni.length !== 1 || tempo === agenda.test(q) || q.length > 200 ||
      /\b(?:ieri|oppure|anche|tra|fra|settimana|prossim[ao]|traduci|riscrivi|solito)\b/.test(q)) return null;
  const luoghi = q.match(/\b(?:a|ad|per) /g);
  if (luoghi?.length !== 1) return null;
  const luogo = /\b(?:a|ad|per) ([a-z ]+?)(?= (?:oggi|domani|dopodomani|stasera|questa sera)\b|$)/.exec(q)?.[1];
  if (!luogo || luogo.split(' ').length > 4 || /\b(?:me|casa|te|noi|chi|che|il|la|e|o|sera|mattina|pomeriggio|favore|oggi|domani|dopodomani|stasera)\b/.test(luogo)) return null;
  const delta = giorni[0]==='domani' ? 1 : giorni[0]==='dopodomani' ? 2 : 0;
  const {giorno:g,mese:m,anno:a} = dataRoma(ora,delta);
  const mese = giornoRoma(ora,delta).split(' ')[1];
  const data = new RegExp(String.raw`\b(?:(?<!\d[./-])0?${g}\s+${mese}(?:\s+${a})?(?!\s+\d{4}\b)|(?<!\d[./-])0?${g}[./-]0?${m}(?:[./-](?:${a}|${a%100}))?(?![./-]\d)|${a}-0?${m}-0?${g})\b`,'i');
  const tema = tempo ? /\b(?:meteo|previsioni|pioggia|piogge|temperatur[ae]|nuvolos[ao]|sereno|temporali|neve)\b/
    : /\bconcert[oi]\b/.test(q) ? /\bconcert[oi]\b/ : /\bmostr[ae]\b/.test(q) ? /\bmostr[ae]\b/ : agenda;
  return {luogo,tema,data,tempo};
}

// Una data di redazione non indica quando si svolge l'evento.
const editoriale = /\b(?:pubblicat[oa]|aggiornat[oa]|aggiornamento|pubblicazione|redazione|scritto|modificato)\b/i;
const date = /\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[./-]\d{1,2}(?:[./-]\d{2,4})?|\d{1,2}\s+(?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre))\b/gi;

type Criterio = NonNullable<ReturnType<typeof criterioLocale>>;

// La stessa grammatica vale con e senza città nel testo. Dopo aver
// isolato luogo e giorno, ogni dato deve essere riconoscibile.
const condizione = /^(?:cielo )?(?:pioggia|piogge|sereno|neve|nuvolos[oa]|temporali|sole|coperto|nebbia|soleggiato|variabile)(?: legger[ae]| intens[ae])?$/;
// [Codex] Coppie complete, mai aggettivi o direzioni isolate.
const fenomeno = /^(?:(?:pioggia|neve) (?:debole|moderata|forte)|piogge (?:deboli|moderate|forti)|vento (?:debole|moderato|forte)|venti (?:deboli|moderati|forti)|(?:cielo )?(?:poco|parzialmente|molto) nuvoloso|foschia|nebbia fitta|(?:rovesci|temporali) (?:sparsi|isolati)|schiarite)$/;
const misura = /^(?:(?:temperatura|massima|minima|max|min) )?\d{1,2}(?: gradi| c)$/;
const datoMeteo = (dato:string) => condizione.test(dato) || fenomeno.test(dato) || misura.test(dato);
function bollettino(voce:string, criterio:Criterio, esplicito:boolean) {
  const parti=voce.split(criterio.data);
  if (parti.length!==2) return false;
  const luogo=new RegExp('\\b(?:(?:a|ad|per|di) )?'+criterio.luogo+'\\b','g');
  const pulisci=(testo:string)=>normalizza(testo).replace(luogo,' ').replace(/\s+/g,' ').trim();
  const prima=pulisci(parti[0]).replace(/(?:^| )il$/,'');
  const descrizione=datoMeteo(prima);
  if (prima && !descrizione && !/^(?:meteo|previsioni(?: meteo)?)$/.test(prima)) return false;
  const dopo=parti[1].replace(/^[\s,:–—-]+/,'');
  if (!dopo) return esplicito && descrizione;
  const dati=dopo.split(/[,/:–—]|\s+e\s+/i).map(pulisci);
  if (esplicito && !dati[0] && dati.length>1) dati.shift();
  return dati.every(datoMeteo);
}

export function pertinenti<T extends {titolo:string;testo:string}>(fonti:T[], criterio:Criterio) {
  const contiene = (t:string) => (' '+normalizza(t)+' ').includes(' '+criterio.luogo+' ');
  return fonti.flatMap(f=>{
    const titolo = f.titolo.replace(/https?:\/\/\S+/gi,' ').trim();
    const voci = f.testo.replace(/https?:\/\/\S+/gi,' ')
      .split(/(?:[\n;|!?]+|\.(?=\s|$))/).map(t=>t.trim()).filter(Boolean);
    // Solo una voce unica con intestazione semplice può ereditare la città.
    const intestazione = voci.length===1 && [criterio.luogo,'meteo '+criterio.luogo].includes(normalizza(titolo));
    const valide = voci.filter(voce=>{
      if (editoriale.test(voce) || !criterio.data.test(voce) || voce.match(date)?.length!==1) return false;
      const esplicito=contiene(voce);
      if (!esplicito && !intestazione) return false;
      if (criterio.tempo) return bollettino(voce,criterio,esplicito);
      if (!criterio.tema.test(normalizza(voce))) return false;
      if (!esplicito) {
        const [prima,dopo]=voce.split(criterio.data);
        return /^(?:concerto|mostra|evento) il$/.test(normalizza(prima)) && dopo?.trim()==='';
      }
      const resto=voce.replace(new RegExp('\\b'+criterio.luogo+'\\b','gi'),'#');
      return !/(?:\b(?:[Aa]|[Aa]d|[Pp]er|[Dd]a|[Dd]i|[Ee])|[,/:])\s+\p{Lu}/u.test(resto);
    });
    if (!valide.length) return [];
    return [{...f,titolo:intestazione ? titolo : criterio.luogo, testo:valide.join('. ')}];
  });
}
