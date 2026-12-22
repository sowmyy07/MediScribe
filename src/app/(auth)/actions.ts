"use server";
// Sign in, sign out, forgot / reset password and accepting an invite.
import { APIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db/client";
import { staff } from "@/db/schema";
import { auth, MIN_PASSWORD } from "@/lib/auth/auth";
import { acceptInvite } from "@/lib/auth/staff";

export type FormState = { error?: string; sent?: string; email?: string } | undefined;

const email = z.string().trim().toLowerCase().email("Enter a valid email").max(200);
const password = z.string().min(MIN_PASSWORD, `At least ${MIN_PASSWORD} characters`).max(128);
const WRONG = "Email or password is wrong.";

// Slows down password guessing: 8 wrong tries per email in 15 minutes, then wait.
const tries = new Map<string, number[]>();
function tooManyTries(key: string) {
  const now = Date.now();
  const recent = (tries.get(key) ?? []).filter((t) => now - t < 15 * 60_000);
  tries.set(key, recent);
  return recent.length >= 8;
}
const noteWrongTry = (key: string) => tries.set(key, [...(tries.get(key) ?? []), Date.now()]);

async function isActiveStaff(addr: string) {
  const [row] = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.email, addr), eq(staff.status, "active"))).limit(1);
  return Boolean(row);
}

export async function signIn(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ email, password: z.string().min(1).max(128) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: WRONG, email: String(form.get("email") ?? "").slice(0, 200) };
  const { email: addr, password: pw } = parsed.data;
  if (tooManyTries(addr)) return { error: "Too many wrong tries. Wait 15 minutes, or reset your password.", email: addr };
  if (!(await isActiveStaff(addr))) {
    noteWrongTry(addr);
    return { error: WRONG, email: addr };
  }
  try {
    await auth.api.signInEmail({ body: { email: addr, password: pw, rememberMe: form.get("remember") === "on" }, headers: await headers() });
  } catch (err) {
    if (!(err instanceof APIError)) throw err;
    noteWrongTry(addr);
    return { error: WRONG, email: addr };
  }
  tries.delete(addr);
  await db.update(staff).set({ lastSignInAt: new Date() }).where(and(eq(staff.email, addr), eq(staff.status, "active")));
  redirect("/");
}

export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/sign-in");
}

export async function requestReset(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = email.safeParse(form.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  // Same answer whether or not the account exists, so nobody can test which emails are here.
  if (await isActiveStaff(parsed.data)) {
    try {
      await auth.api.requestPasswordReset({ body: { email: parsed.data, redirectTo: "/reset" }, headers: await headers() });
    } catch (err) {
      console.error("Password reset request failed", err);
    }
  }
  return { sent: parsed.data };
}

export async function resetPassword(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ token: z.string().min(10).max(200), password }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    await auth.api.resetPassword({ body: { newPassword: parsed.data.password, token: parsed.data.token }, headers: await headers() });
  } catch (err) {
    if (!(err instanceof APIError)) throw err;
    return { error: "This link has expired or was already used. Ask for a new one." };
  }
  redirect("/sign-in?reset=1");
}

export async function acceptInviteAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = z
    .object({
      token: z.string().min(10).max(200),
      name: z.string().trim().min(2, "Enter your name").max(100),
      password,
      consent: z.literal("on", { message: "Please agree to keep patient details private" }),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { token, name, password: pw } = parsed.data;
  const done = await acceptInvite(token, name, pw);
  if ("error" in done) return done;
  await auth.api.signInEmail({ body: { email: done.email, password: pw, rememberMe: true }, headers: await headers() });
  redirect("/");
}
