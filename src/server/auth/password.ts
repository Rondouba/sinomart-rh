import "server-only";
import bcrypt from "bcryptjs";

const COST = 12;
// Empreinte factice : le temps de réponse est identique que le compte existe ou non.
let dummy: string | null = null;
const dummyHash = () => (dummy ??= bcrypt.hashSync("compte-inexistant", COST));

export const hashPassword = (pwd: string) => bcrypt.hash(pwd, COST);
export async function verifyPassword(pwd: string, hash: string | null | undefined) {
  const ok = await bcrypt.compare(pwd, hash ?? dummyHash());
  return Boolean(hash) && ok;
}

/** Politique : 10 caractères minimum, au moins une lettre et un chiffre. */
export function passwordPolicyError(pwd: string): string | null {
  if (pwd.length < 10) return "errors.passwordTooShort";
  if (pwd.length > 128) return "errors.passwordTooLong";
  if (!/[A-Za-z]/.test(pwd) || !/\d/.test(pwd)) return "errors.passwordWeak";
  return null;
}

/** Mot de passe temporaire lisible, sans caractères ambigus. */
export function temporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  const s = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  return `${s.slice(0, 5)}-${s.slice(5, 10)}-${s.slice(10)}7`;
}
