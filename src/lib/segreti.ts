/** Chiavi e segreti riconoscibili: non vanno mai alle AI né in memoria. */
const SEGRETI = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)|\b(gh[pousr]_\w{20,}|github_pat_\w{20,}|sk-[\w-]{20,}|gsk_\w{20,}|sb_secret_[\w-]{10,}|AIza[\w-]{30,}|AKIA[A-Z0-9]{16}|xox[abpr]-[\w-]{10,}|hf_\w{20,}|tvly-[\w-]{16,}|npm_\w{30,}|glpat-[\w-]{16,}|gai_[\w-]{40,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]+)/g;
/** «La password è NuvolaVerde», «password: abc123», anche nel codice. */
const DETTI = /\b(password|passwd|passphrase|pwd|pin|codice segreto)\b(["'’]?\s*(?:è|e'|:|=)\s*)(["'«“]?)([^\s"'’»”()<>{}[\],;]{4,})(\(|\[)?/gi;
/** Dopo «password è» o «password:» queste parole parlano della password, non sono la password. */
const PAROLE = /^(string|text|varchar|char|null|undefined|true|false|none|required|optional|password|passwd|import\w*|sbagliat\w|corrett\w|errat\w|scadut\w|giust\w|debol\w|fort\w|sicur\w|insicur\w|tropp\w|stat\w|sempre|ancora|obbligatori\w|necessari\w|richiest\w|quell\w|quest\w|come|dove|quando|perch[eé]|cosa|salvat\w|cambiat\w|dimenticat\w|smarrit\w|pers\w|vuot\w|minim\w|massim\w|almeno|lung\w|cort\w|divers\w|ugual\w|protett\w|cifrat\w|nascost\w|personal\w|priva\w+|segret\w|temporane\w|valid\w|non|una?|deve|dimmi|puoi|serve|composta|formata|unica|pubblic\w)[.!?:…]*$/i;
export const senzaSegreti = (t: string) => t.replace(SEGRETI, '[segreto nascosto]').replace(DETTI, (tutto, nome: string, segno: string, apre: string, valore: string, chiama?: string) => {
  const cifra = /\d/.test(valore);
  // «pin» indica anche il piedino di un componente: lì serve una cifra. `getPassword()` e `process.env.X` sono codice.
  if (!cifra && (nome.toLowerCase() === 'pin' || PAROLE.test(valore) || (!apre && (chiama || /^(process|env|this|config|req|body|user|data|form|z|t)\.\w/.test(valore))))) return tutto;
  return `${nome}${segno}${apre}[segreto nascosto]${chiama ?? ''}`;
});
/** Anche "password: xyz", che non ha una forma riconoscibile. */
export const contieneSegreti = (t: string) => senzaSegreti(t) !== t || /\b(password|passwd|pin|codice segreto)\b\s*(è|e'|:|=)\s*\S/i.test(t);
