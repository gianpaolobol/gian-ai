// Prova reale dei modelli gratuiti di Cloudflare, con domande inventate. Solo per il ramo di prova. Mai chiavi nei log.
const id = (process.env.CLOUDFLARE_ACCOUNT_ID ?? '').trim(), chiave = (process.env.CLOUDFLARE_TOKEN ?? '').trim();
console.log(`account: ${/^[0-9a-f]{32}$/.test(id) ? 'formato giusto' : 'MANCA o formato sbagliato'} | chiave: ${chiave.length >= 30 ? 'presente' : 'MANCA'}`);
if (!id || !chiave) process.exit(1);
const pulisci = (t) => String(t).replaceAll(id, '…').replaceAll(chiave, '…').replace(/\s+/g, ' ').slice(0, 420);
const PREZZI = { '@cf/google/gemma-4-26b-a4b-it': [9091, 27273], '@cf/qwen/qwen3-30b-a3b-fp8': [4625, 30475], '@cf/zai-org/glm-4.7-flash': [5500, 36400], '@cf/openai/gpt-oss-20b': [18182, 27273], '@cf/openai/gpt-oss-120b': [31818, 68182] };
const DOMANDE = ['Quanti metri sono un chilometro? Rispondi con una frase breve.', 'Scrivi un sollecito di pagamento gentile per la fattura 12, massimo quattro righe.', 'Ho 3 bobine da 1 kg e ogni vaso pesa 180 g con il 5% di scarto. Quanti vasi interi posso stampare? Mostra il calcolo in breve.'];
let totale = 0, vivi = 0;
for (const [modello, [entrata, uscita]] of Object.entries(PREZZI)) {
  for (const testo of DOMANDE) {
    const t = Date.now();
    try {
      const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${id}/ai/v1/chat/completions`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${chiave}` }, signal: AbortSignal.timeout(40_000),
        body: JSON.stringify({ model: modello, max_tokens: 1500, messages: [{ role: 'system', content: 'Sei Gian AI, un assistente chiaro e concreto. Rispondi in italiano.' }, { role: 'user', content: testo }] }),
      });
      const c = await r.json().catch(() => null);
      const u = c?.usage ?? {}, n = ((u.prompt_tokens ?? 0) * entrata + (u.completion_tokens ?? 0) * uscita) / 1e6;
      totale += n; if (r.ok) vivi++;
      console.log(`\n${modello} HTTP ${r.status} ${Date.now() - t}ms token=${u.prompt_tokens}+${u.completion_tokens} neuroni=${n.toFixed(1)} fine=${c?.choices?.[0]?.finish_reason}\n  ${pulisci(c?.choices?.[0]?.message?.content ?? JSON.stringify(c?.errors ?? c))}`);
    } catch (e) { console.log(`\n${modello} ${e.name}`); }
  }
}
console.log(`\nneuroni usati, stima: ${totale.toFixed(0)} su 10000 al giorno`);
if (!vivi) process.exit(1);
