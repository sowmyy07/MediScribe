import Link from "next/link";
import { ForgotForm } from "@/components/auth/forms";

export const metadata = { title: "Forgot password · Dhanvaani" };

export default function ForgotPage() {
  return (
    <div className="space-y-6">
      <Link href="/sign-in" className="text-sm font-semibold text-brand hover:underline">
        ← Back to sign in
      </Link>
      <ForgotForm />
    </div>
  );
}
