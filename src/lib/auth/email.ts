// Sends login emails (invites, password resets) through Resend when RESEND_API_KEY and MAIL_FROM are set.
// Without them nothing is sent: the server log shows the link, and admins copy links from Staff & access.
import "server-only";

export const emailEnabled = () => Boolean(process.env.RESEND_API_KEY?.trim() && process.env.MAIL_FROM?.trim());

/** Returns true when the email was handed to the provider. Never throws. */
export async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  if (!emailEnabled()) {
    console.info(`[email off] to ${to}: ${subject}\n${text}`);
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, text }),
    });
    if (!res.ok) console.error(`Email to ${to} failed: ${res.status} ${await res.text()}`);
    return res.ok;
  } catch (err) {
    console.error(`Email to ${to} failed`, err);
    return false;
  }
}
