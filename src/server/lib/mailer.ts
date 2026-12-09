import "server-only";

export type MailStatus = "SENT" | "FAILED" | "NOT_CONFIGURED";

/**
 * Envoi d'un e-mail transactionnel par l'API Resend (Q12). Sans RESEND_API_KEY ni MAIL_FROM,
 * rien n'est envoyé et l'appel renvoie NOT_CONFIGURED : la décision reste valable (RG49).
 */
export async function sendMail(m: { to: string; subject: string; html: string; text: string; idempotencyKey: string }): Promise<{ status: MailStatus; error?: string }> {
  const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM;
  if (!key || !from) return { status: "NOT_CONFIGURED" };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": m.idempotencyKey.slice(0, 256) },
      body: JSON.stringify({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { status: "SENT" };
    return { status: "FAILED", error: `HTTP ${res.status} ${(await res.text()).slice(0, 300)}` };
  } catch (e) {
    return { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 300) : "error" };
  }
}

export const appUrl = () => (process.env.APP_URL
  ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")).replace(/\/$/, "");
