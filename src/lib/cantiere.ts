/** Lavori sui repository che esegue la struttura, senza chiamare un'AI: creare una repo e pubblicare un sito. Parte tutto dal tasto di approvazione. */
export type Lavoro = { tipo: 'crea' | 'pubblica'; nome: string };
export const NOME_REPO = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){2,39}$/;

export const nomePulito = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

const INIZIO = '^\\s*(?:gian ai[, ]+)?(?:(?:puoi|mi|per favore|vorrei)\\s+)*';
const CREA = new RegExp(`${INIZIO}(?:crea(?:re|mi)?|apri(?:re|mi)?)\\s+(?:una?\\s+)?(?:nuov[ao]\\s+)?(?:repo|repository)\\b(?:\\s+(?:nuov[ao]|pubblic[ao]|privat[ao]|su github|sul mio (?:account )?github))*\\s*(?:(?:chiamat[ao]|di nome|con (?:il )?nome|che si chiama|dal nome|:)\\s*["“«]?([^"”»\\n?.,;]{1,60}))?["”»]?[\\s.?]*$`, 'i');
const PUBBLICA = new RegExp(`${INIZIO}pubblica(?:re|mi)?\\s+(?:(?:la|il|l['’]|una?)\\s*)?(?:(repo|repository|sito|app|progetto)\\s+)?(?:di\\s+)?["“«]?([\\w][\\w .-]{1,60}?)["”»]?(\\s+(?:online|(?:su|con|tramite)\\s+(?:expo|github actions)(?:\\s+(?:e|con)\\s+(?:su\\s+|con\\s+)?(?:expo|github actions))?))?[\\s.?]*$`, 'i');

export function comandoCantiere(testo: string): Lavoro | null {
  if (testo.length > 200 || testo.includes('\n')) return null;
  const c = CREA.exec(testo);
  if (c) return { tipo: 'crea', nome: nomePulito((c[1] ?? '').replace(/\s+(?:pubblic[ao]|privat[ao])\s*$/i, '')) };
  const p = PUBBLICA.exec(testo);
  // "Pubblica un post su Instagram" non riguarda i repository: serve la parola repo, oppure la destinazione.
  return p && (/^repo/i.test(p[1] ?? '') || p[3]) && !/\b(su|sul|sulla|post|storia|reel|foto|video)\b/i.test(p[2]) ? { tipo: 'pubblica', nome: nomePulito(p[2]) } : null;
}
