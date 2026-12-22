"use client";
// The forms on the sign-in, forgot / reset password and invite pages.
import Link from "next/link";
import { useActionState, useState } from "react";
import { acceptInviteAction, requestReset, resetPassword, signIn, type FormState } from "@/app/(auth)/actions";
import { btnPrimary, input } from "@/components/ui/ui";

const field = "flex flex-col gap-1.5 text-sm font-medium text-slate-700";
const big = `${input} py-3 text-base`;
const submit = `${btnPrimary} w-full py-3 text-base`;

function Alert({ state }: { state: FormState }) {
  if (!state?.error) return null;
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
      {state.error}
    </p>
  );
}

function PasswordInput({ name, autoComplete, onChange }: { name: string; autoComplete: string; onChange?: (v: string) => void }) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/20">
      <input
        id={name}
        name={name}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        required
        onChange={(e) => onChange?.(e.target.value)}
        className="min-w-0 flex-1 px-3 py-3 text-base focus:outline-none"
      />
      <button type="button" onClick={() => setShow(!show)} className="min-w-16 px-3 text-sm font-semibold text-brand" aria-label={show ? "Hide password" : "Show password"}>
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}

export function SignInForm() {
  const [state, action, pending] = useActionState(signIn, undefined);
  return (
    <form action={action} className="space-y-4">
      <label className={field}>
        Email
        <input name="email" type="email" autoComplete="username" required defaultValue={state?.email} key={state?.email} className={big} />
      </label>
      <div className={field}>
        <div className="flex items-baseline justify-between">
          <label htmlFor="password">Password</label>
          <Link href="/forgot" className="text-sm font-semibold text-brand hover:underline">
            Forgot password?
          </Link>
        </div>
        <PasswordInput name="password" autoComplete="current-password" />
      </div>
      <label className="flex items-start gap-2.5 text-sm text-slate-700">
        <input type="checkbox" name="remember" defaultChecked className="mt-0.5 size-4 accent-[var(--brand)]" />
        <span>
          Keep me signed in on this computer for 30 days
          <span className="block text-slate-500">Untick on a shared reception computer.</span>
        </span>
      </label>
      <Alert state={state} />
      <button type="submit" disabled={pending} className={submit}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState(requestReset, undefined);
  if (state?.sent)
    return (
      <div className="space-y-3">
        <h1 className="text-2xl font-bold text-slate-900">Check your email</h1>
        <p className="leading-relaxed text-slate-600">
          If <b className="text-slate-900">{state.sent}</b> has an account, a reset link is on its way. It works for 30 minutes. Look in spam if it
          hasn&apos;t arrived in a few minutes.
        </p>
        <p className="text-sm text-slate-500">No email? Your hospital admin can give you a reset link from Staff &amp; access.</p>
      </div>
    );
  return (
    <form action={action} className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Reset your password</h1>
        <p className="mt-2 text-slate-600">Enter the email you sign in with. We&apos;ll send a link that works for 30 minutes.</p>
      </div>
      <label className={field}>
        Email
        <input name="email" type="email" autoComplete="username" required className={big} />
      </label>
      <Alert state={state} />
      <button type="submit" disabled={pending} className={submit}>
        {pending ? "Sending…" : "Send reset link"}
      </button>
    </form>
  );
}

function StrengthHint({ value }: { value: string }) {
  const ok = value.length >= 10;
  return (
    <>
      <div className="h-1.5 overflow-hidden rounded bg-slate-200" aria-hidden>
        <div className={`h-full ${ok ? "bg-brand" : "bg-orange-600"}`} style={{ width: `${Math.min(100, value.length * 8)}%` }} />
      </div>
      <span className="text-sm font-normal text-slate-600">
        {ok ? "Good. Long enough." : `At least 10 characters (${value.length} so far). A short sentence works well.`}
      </span>
    </>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword, undefined);
  const [pw, setPw] = useState("");
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <div className={field}>
        <label htmlFor="password">New password</label>
        <PasswordInput name="password" autoComplete="new-password" onChange={setPw} />
        <StrengthHint value={pw} />
      </div>
      <p className="text-sm text-slate-500">Saving signs you out on every other device.</p>
      <Alert state={state} />
      <button type="submit" disabled={pending} className={submit}>
        {pending ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}

export function InviteForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState(acceptInviteAction, undefined);
  const [pw, setPw] = useState("");
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <label className={field}>
        Email
        <input value={email} readOnly className={`${big} bg-slate-50 text-slate-500`} />
      </label>
      <label className={field}>
        Your name
        <input name="name" autoComplete="name" required maxLength={100} className={big} />
      </label>
      <div className={field}>
        <label htmlFor="password">Create a password</label>
        <PasswordInput name="password" autoComplete="new-password" onChange={setPw} />
        <StrengthHint value={pw} />
      </div>
      <label className="flex items-start gap-2.5 text-sm text-slate-700">
        <input type="checkbox" name="consent" required className="mt-0.5 size-4 accent-[var(--brand)]" />
        <span>I&apos;ll keep patient details private and only use them for care at this hospital.</span>
      </label>
      <Alert state={state} />
      <button type="submit" disabled={pending} className={submit}>
        {pending ? "Creating…" : "Create account"}
      </button>
    </form>
  );
}
