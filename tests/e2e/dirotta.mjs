// Precaricato nel server di prova: porta le chiamate ai fornitori sul server finto e blocca il resto.
let vero = globalThis.fetch;
const FORNITORI = /^https:\/\/(api\.github\.com|api\.groq\.com|api\.tavily\.com|api\.cloudflare\.com|openrouter\.ai|generativelanguage\.googleapis\.com|huggingface\.co|prova-officina-3d\.hf\.space)/;
const dirottata = (u, o) => {
  const url = String(u?.url ?? u);
  if (FORNITORI.test(url)) return vero(url.replace(FORNITORI, 'http://localhost:9999'), o);
  if (!/^http:\/\/localhost[:/]/.test(url)) return Promise.reject(new Error('rete vietata nelle prove'));
  return vero(u, o);
};
// Expo sostituisce fetch all'avvio: si tiene la sua versione, ma resta la deviazione davanti.
Object.defineProperty(globalThis, 'fetch', { configurable: true, get: () => dirottata, set: (f) => { if (f !== dirottata) vero = f; } });
