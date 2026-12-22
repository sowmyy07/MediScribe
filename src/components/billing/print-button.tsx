"use client";
// Prints the page (the sidebar and this button are hidden on paper).
import { Icon } from "@/components/ui/icons";
import { btnPrimary } from "@/components/ui/ui";

export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={`no-print ${btnPrimary}`}>
      <Icon name="printer" /> {label}
    </button>
  );
}
