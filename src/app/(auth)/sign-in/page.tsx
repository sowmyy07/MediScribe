import Link from "next/link";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/auth/forms";
import { getSignedIn } from "@/lib/current-clinic";

// A small page that reads the request first: render it in one go rather than streaming.
export const instant = false;

export const metadata = { title: "Sign in · Dhanvaani" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  if (await getSignedIn()) redirect("/");
  const { reset } = await searchParams;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Sign in</h1>
        <p className="mt-2 text-slate-600">Welcome back. Use the email your admin added.</p>
      </div>
      {reset && <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand-strong">Password changed. Sign in with the new one.</p>}
      <SignInForm />
      <p className="border-t border-slate-200 pt-4 text-sm text-slate-600">
        Got an invite email? Open the link in it to set up your account.{" "}
        <Link href="/forgot" className="font-semibold text-brand hover:underline">
          Trouble signing in?
        </Link>
      </p>
    </div>
  );
}
