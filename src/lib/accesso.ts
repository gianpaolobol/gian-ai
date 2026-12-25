import { Platform } from 'react-native';
import { supabase } from './supabase';

type Errore = { code?: string; status?: number; message?: string };
export const PASSWORD_MIN = 8;
export const emailValida = (e: string) => /^\S+@\S+\.\S+$/.test(e.trim());

const FRASI: Record<string, string> = {
  invalid_credentials: 'Email o password non corrette.',
  otp_expired: 'Codice errato o scaduto. Controllalo o chiedine uno nuovo.',
  otp_disabled: 'Non trovo un account con questo indirizzo. Crealo con Registrati.',
  signup_disabled: 'Le registrazioni sono chiuse.',
  weak_password: `Password troppo debole: almeno ${PASSWORD_MIN} caratteri, difficile da indovinare.`,
  same_password: 'È la password che hai già.',
  email_address_not_authorized: 'Questo indirizzo non può ancora ricevere il codice.',
  over_email_send_rate_limit: 'Troppi codici richiesti. Riprova più tardi.',
  email_address_invalid: 'L’indirizzo email non è valido.',
  validation_failed: 'L’indirizzo email non è valido.',
  reauthentication_needed: 'Per sicurezza esci e usa «Password dimenticata».',
};
export function spiega(e: Errore): string {
  if (e.message?.includes('non_invitato')) return 'Gian AI è su invito: chiedi a chi te ne ha parlato di aggiungere questo indirizzo.';
  return FRASI[e.code ?? ''] ?? (e.status === 429 ? 'Troppi tentativi. Riprova tra qualche minuto.' : 'Non riuscito. Controlla la connessione e riprova.');
}
const verifica = (error: Errore | null) => { if (error) throw Object.assign(new Error(spiega(error)), { codice: error.code }); };
const ritorno = () => (Platform.OS === 'web' ? window.location.origin : undefined);

export async function entra(email: string, password: string): Promise<'dentro' | 'da_confermare'> {
  const { error } = await supabase().auth.signInWithPassword({ email, password });
  if (error?.code === 'email_not_confirmed') { await rimandaCodice(email); return 'da_confermare'; }
  verifica(error);
  return 'dentro';
}
export async function registra(email: string, password: string): Promise<void> {
  const { data, error } = await supabase().auth.signUp({ email, password, options: { emailRedirectTo: ritorno() } });
  if (error?.code === 'user_already_exists' || (!error && data.user && !data.user.identities?.length)) throw new Error('Questo indirizzo ha già un account. Entra, oppure usa «Password dimenticata».');
  verifica(error);
}
export async function rimandaCodice(email: string): Promise<void> {
  verifica((await supabase().auth.resend({ type: 'signup', email, options: { emailRedirectTo: ritorno() } })).error);
}
/** Codice per chi non ha o non ricorda la password. Non crea mai un account. */
export async function mandaCodice(email: string): Promise<void> {
  verifica((await supabase().auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: ritorno() } })).error);
}
export async function confermaCodice(email: string, token: string): Promise<void> {
  verifica((await supabase().auth.verifyOtp({ email, token, type: 'email' })).error);
}
export async function cambiaPassword(password: string): Promise<void> {
  verifica((await supabase().auth.updateUser({ password })).error);
}
