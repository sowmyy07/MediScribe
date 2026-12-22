// Logins: email + password through Better Auth, sessions stored in Postgres (auth_* tables).
// Nobody signs up on their own: an admin invites them (src/lib/auth/staff.ts creates the user).
import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/db/client";
import { authAccount, authSession, authUser, authVerification } from "@/db/schema";
import { sendEmail } from "./email";

export const MIN_PASSWORD = 10;

// The latest reset link per email, so an admin can copy it when no email is set up (single server).
const resetLinks = new Map<string, { url: string; at: number }>();
export function takeResetLink(email: string): string | null {
  const hit = resetLinks.get(email.toLowerCase());
  resetLinks.delete(email.toLowerCase());
  return hit && Date.now() - hit.at < 60_000 ? hit.url : null;
}

export const auth = betterAuth({
  appName: "Dhanvaani",
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: authUser, session: authSession, account: authAccount, verification: authVerification },
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: MIN_PASSWORD,
    resetPasswordTokenExpiresIn: 30 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      resetLinks.set(user.email.toLowerCase(), { url, at: Date.now() });
      await sendEmail(
        user.email,
        "Reset your Dhanvaani password",
        `Hello ${user.name},\n\nOpen this link to choose a new password. It works for 30 minutes:\n${url}\n\nIf you didn't ask for this, ignore this email.`,
      );
    },
  },
  session: {
    expiresIn: 30 * 24 * 60 * 60, // "keep me signed in" lasts 30 days
    updateAge: 24 * 60 * 60,
  },
  plugins: [nextCookies()], // lets server actions set the session cookie; keep it last
});
