import { NOME_REPO } from '@/lib/cantiere';
import { ErroreApi } from './contesto';
import { CENTRALE, MARCHIO, baseRepo, github, schedaAmmessa } from './github';

/**
 * Crea repository e avvia le pubblicazioni, sempre dopo l'approvazione del proprietario.
 * Non cancella, non cambia la visibilità e non sovrascrive: la chiave non ne ha il permesso.
 * La chiave di Expo sta solo nei segreti di GitHub: qui si chiede a un workflow di pubblicare.
 */
const FLUSSO = 'pubblica-app.yml';
const no = (messaggio: string, stato = 422) => new ErroreApi(stato, 'cantiere', messaggio);
/** Indirizzo prevedibile: il suffisso evita i nomi già presi da altri. */
export const indirizzo = (nome: string) => `https://${nome}-gp.expo.app`;

export async function creaRepo(nome: string, descrizione: string, privata: boolean): Promise<{ nome: string; url: string }> {
  if (!NOME_REPO.test(nome)) throw no('Il nome va da 3 a 40 caratteri: lettere minuscole, numeri e trattini.', 400);
  const r = await github('/user/repos', { method: 'POST', corpo: { name: nome, description: [descrizione, MARCHIO].filter(Boolean).join(' · '), private: privata, auto_init: true, has_wiki: false } });
  if (r.status === 422) throw no('Hai già una repo con questo nome: scegline un altro.');
  if (r.status === 403 || r.status === 404) throw no('Alla chiave di GitHub manca il permesso «Repository creation».', 403);
  if (!r.ok) throw no('GitHub non ha creato la repo. Riprova.', 502);
  const x = (await r.json()) as { full_name: string; html_url: string };
  return { nome: x.full_name, url: x.html_url };
}

export async function pubblica(repo: string): Promise<{ segno: string; sito: string }> {
  if (repo.toLowerCase() === CENTRALE.toLowerCase()) throw no('Gian AI non pubblica sé stessa da qui.', 403);
  const { base, principale, privata } = await schedaAmmessa(repo);
  const nome = repo.split('/')[1].toLowerCase();
  if (!NOME_REPO.test(nome)) throw no('Il nome di questa repo non può diventare un indirizzo web.');
  if (privata) throw no('Questa repo è privata: per pubblicarla senza costi deve essere pubblica. Si cambia su GitHub, in Settings.');
  // Si pubblica esattamente la versione di adesso, anche se il ramo cambia mentre il lavoro è in coda.
  const rif = await github(`${base}/git/ref/heads/${principale.split('/').map(encodeURIComponent).join('/')}`);
  if (!rif.ok) throw no('Questa repo è vuota: serve prima una pagina da pubblicare.');
  const commit = ((await rif.json()) as { object: { sha: string } }).object.sha;
  const segno = crypto.randomUUID().slice(0, 8);
  const r = await github(`${baseRepo(CENTRALE)}/actions/workflows/${FLUSSO}/dispatches`, { method: 'POST', corpo: { ref: 'main', inputs: { repo, commit, segno } } });
  if (r.status === 403 || r.status === 404) throw no('Alla chiave di GitHub manca il permesso «Actions» sulla repo di Gian AI.', 403);
  if (!r.ok) throw no('GitHub non ha avviato la pubblicazione. Riprova.', 502);
  return { segno, sito: indirizzo(nome) };
}

export async function statoPubblicazione(segno: string): Promise<{ fase: 'attesa' | 'fatta' | 'fallita'; url?: string }> {
  if (!/^[0-9a-f]{8}$/.test(segno)) throw no('Richiesta non valida.', 400);
  const r = await github(`${baseRepo(CENTRALE)}/actions/workflows/${FLUSSO}/runs?event=workflow_dispatch&per_page=20`);
  if (!r.ok) throw no('Non riesco a leggere lo stato della pubblicazione.', 502);
  const v = ((await r.json()) as { workflow_runs?: { display_title?: string; status?: string; conclusion?: string | null; html_url?: string }[] }).workflow_runs?.find((x) => x.display_title?.endsWith(segno));
  if (!v || v.status !== 'completed') return { fase: 'attesa', url: v?.html_url };
  return { fase: v.conclusion === 'success' ? 'fatta' : 'fallita', url: v.html_url };
}
