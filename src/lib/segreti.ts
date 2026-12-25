/** Chiavi e segreti riconoscibili: non vanno mai alle AI né in memoria. */
const SEGRETI = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)|\b(gh[pousr]_\w{20,}|github_pat_\w{20,}|sk-[\w-]{20,}|gsk_\w{20,}|sb_secret_[\w-]{10,}|AIza[\w-]{30,}|AKIA[A-Z0-9]{16}|xox[abpr]-[\w-]{10,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]+)/g;
export const senzaSegreti = (t: string) => t.replace(SEGRETI, '[segreto nascosto]');
/** Anche "password: xyz", che non ha una forma riconoscibile. */
export const contieneSegreti = (t: string) => senzaSegreti(t) !== t || /\b(password|passwd|pin|codice segreto)\b\s*(è|e'|:|=)\s*\S/i.test(t);
