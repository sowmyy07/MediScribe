"use server";
// The hospital admin's billing write: the monthly budget.
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db/client";
import { clinics } from "@/db/schema";
import { forgetCurrentContext, getCurrentContext } from "@/lib/current-clinic";

const budgetSchema = z.object({
  budget: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Math.round(Number(v))))
    .pipe(z.number().int().min(0).max(10_000_000).nullable()),
  alertPct: z.coerce.number().int().min(10).max(100),
  action: z.enum(["keep", "pause_ai", "pause_all"]),
});

export async function saveBudget(form: FormData) {
  const parsed = budgetSchema.safeParse({ budget: form.get("budget") ?? "", alertPct: form.get("alertPct") ?? 80, action: form.get("action") ?? "keep" });
  if (!parsed.success) redirect("/usage/budget");
  const { clinic } = await getCurrentContext();
  await db
    .update(clinics)
    .set({ budgetInr: parsed.data.budget || null, budgetAlertPct: parsed.data.alertPct, budgetAction: parsed.data.action })
    .where(eq(clinics.id, clinic.id));
  forgetCurrentContext();
  revalidatePath("/usage");
  redirect("/usage");
}
