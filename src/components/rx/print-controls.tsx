"use client";
// Print button, plus the blank space kept for a pre-printed letterpad's own header (top) and footer (bottom).
import Link from "@/components/ui/link";
import { useState, useTransition } from "react";
import { updateLetterpadMargin } from "@/app/actions";
import { Icon } from "@/components/ui/icons";
import { btnGhost, btnPrimary } from "@/components/ui/ui";

interface Props {
  topMm: number;
  bottomMm: number;
  patientId: string;
  plain: boolean;
}

export function PrintControls({ topMm, bottomMm, patientId, plain }: Props) {
  return (
    <div className="no-print mb-5 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-slate-200 bg-white p-3 text-sm shadow-xs">
      <button type="button" onClick={() => window.print()} className={`${btnPrimary} px-5`}>
        <Icon name="printer" /> Print
      </button>
      {plain ? (
        <span className="text-slate-500">Prints on plain paper with your hospital header. Change in Settings.</span>
      ) : (
        <>
          <MarginSlider label="Header space" edge="top" initial={topMm} max={150} />
          <MarginSlider label="Footer space" edge="bottom" initial={bottomMm} max={100} />
        </>
      )}
      <span className="ml-auto flex gap-3">
        <Link href={`/patients/${patientId}`} className={btnGhost}>
          <Icon name="chevronLeft" /> Back to patient
        </Link>
        <Link href="/" className={`${btnGhost} text-brand`}>
          Next patient <Icon name="chevronRight" />
        </Link>
      </span>
    </div>
  );
}

/** Moves the blank area live on the page, and saves it for the hospital when the slider is let go. */
function MarginSlider({ label, edge, initial, max }: { label: string; edge: "top" | "bottom"; initial: number; max: number }) {
  const [mm, setMm] = useState(initial);
  const [, startTransition] = useTransition();
  const save = () => startTransition(() => updateLetterpadMargin(mm, edge));
  return (
    <label className="flex items-center gap-2 text-slate-600">
      {label}
      <input
        type="range"
        className="accent-brand"
        min={0}
        max={max}
        value={mm}
        onChange={(e) => {
          const v = Number(e.target.value);
          setMm(v);
          document.documentElement.style.setProperty(`--letterpad-${edge}`, `${v}mm`);
        }}
        onPointerUp={save}
        onKeyUp={save}
      />
      <span className="w-12 tabular-nums">{mm} mm</span>
    </label>
  );
}
