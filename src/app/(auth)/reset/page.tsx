import Link from "next/link";
import { ResetForm } from "@/components/auth/forms";

// A small page that reads the request first: render it in one go rather than streaming.
export const instant = false;

export const metadata = { title: "New password · Dhanvaani" };

export default async function ResetPage({ searchParams }: PageProps<"/reset">) {
  const { token, error } = await searchParams;
  const ok = typeof token === "string" && token.length > 10 && !error;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Choose a new password</h1>
        {!ok && <p className="mt-2 text-slate-600">This link has expired or was already used.</p>}
      </div>
      {ok ? (
        <ResetForm token={token} />
      ) : (
        <Link href="/forgot" className="font-semibold text-brand hover:underline">
          Ask for a new link
        </Link>
      )}
    </div>
  );
}
