"use client";
// Hospital settings with a live preview of the printed header.
import { useActionState, useMemo, useState } from "react";
import { type SettingsState, updateClinicSettings } from "@/app/actions";
import { Letterhead } from "@/components/rx/letterhead";
import { Icon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/loading";
import { btnGhost, btnPrimary, btnSecondary, Card, CardHeader, input } from "@/components/ui/ui";
import { BRAND_PRESETS, contrastWithWhite, isHex } from "@/lib/clinic/branding";

interface ClinicFields {
  name: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  logoDataUrl: string | null;
  brandColor: string;
  timezone: string;
  letterpadMode: "preprinted" | "plain";
  letterpadTopMarginMm: number;
  letterpadBottomMarginMm: number;
  rxFooter: string;
  patientIdPrefix: string;
  prefixFallback: string; // shown when the prefix is left empty
}
interface DoctorFields {
  name: string;
  qualification: string;
  registrationNo: string;
}

const label = "mb-1 block text-sm font-medium text-slate-700";
const LOGO_PX = 256; // logos are shrunk to this before saving, so they stay small

/** Reads an image file and shrinks it to a small PNG data URL. */
function readLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error("Use a PNG, JPG or WebP image"));
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, LOGO_PX / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => reject(new Error("Could not read that image"));
    img.src = URL.createObjectURL(file);
  });
}

export function SettingsForm({ clinic, doctor }: { clinic: ClinicFields; doctor: DoctorFields }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(updateClinicSettings, undefined);
  const [c, setC] = useState(clinic);
  const [d, setD] = useState(doctor);
  const [logo, setLogo] = useState<string>(""); // "" keep, "remove", or a new data URL
  const [logoError, setLogoError] = useState<string | null>(null);
  // Browsers list some zones under old names (Asia/Calcutta), so always include the saved one.
  const zones = useMemo(() => [...new Set([clinic.timezone, "Asia/Kolkata", ...Intl.supportedValuesOf("timeZone")])].sort(), [clinic.timezone]);

  const shownLogo = logo === "remove" ? null : logo || c.logoDataUrl;
  const colorOk = isHex(c.brandColor) && contrastWithWhite(c.brandColor) >= 3;
  const set = (patch: Partial<ClinicFields>) => setC((x) => ({ ...x, ...patch }));

  return (
    <form action={action} className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
      <div className="space-y-6">
        <Card>
          <CardHeader icon="hospital" title="Hospital" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="s-name" className={label}>
                Hospital / clinic name
              </label>
              <input id="s-name" name="name" value={c.name} onChange={(e) => set({ name: e.target.value })} required className={`${input} w-full`} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="s-tagline" className={label}>
                Tagline <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input id="s-tagline" name="tagline" value={c.tagline} onChange={(e) => set({ tagline: e.target.value })} placeholder="Multi-speciality clinic" className={`${input} w-full`} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="s-address" className={label}>
                Address
              </label>
              <textarea id="s-address" name="address" rows={2} value={c.address} onChange={(e) => set({ address: e.target.value })} className={`${input} w-full`} />
            </div>
            <div>
              <label htmlFor="s-phone" className={label}>
                Phone
              </label>
              <input id="s-phone" name="phone" value={c.phone} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" className={`${input} w-full`} />
            </div>
            <div>
              <label htmlFor="s-email" className={label}>
                Email
              </label>
              <input id="s-email" name="email" type="email" value={c.email} onChange={(e) => set({ email: e.target.value })} className={`${input} w-full`} />
            </div>
            <div>
              <label htmlFor="s-prefix" className={label}>
                Patient ID prefix
              </label>
              <input
                id="s-prefix"
                name="patientIdPrefix"
                value={c.patientIdPrefix}
                onChange={(e) => set({ patientIdPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) })}
                placeholder={c.prefixFallback}
                className={`${input} w-full font-mono uppercase`}
              />
              <p className="mt-1 text-xs text-slate-500">
                IDs look like <b className="font-mono">{(c.patientIdPrefix || c.prefixFallback) + "-0042"}</b>
              </p>
            </div>
            <div className="sm:col-span-2">
              <span className={label}>Logo</span>
              <div className="flex items-center gap-3">
                <span className="flex size-14 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {shownLogo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- local preview
                    <img src={shownLogo} alt="Logo preview" className="size-full object-contain" />
                  ) : (
                    <Icon name="hospital" className="size-6 text-slate-300" />
                  )}
                </span>
                <label className={`${btnSecondary} cursor-pointer`}>
                  <Icon name="upload" /> Upload
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setLogoError(null);
                      try {
                        setLogo(await readLogo(file));
                      } catch (err) {
                        setLogoError(err instanceof Error ? err.message : "Could not read that image");
                      }
                    }}
                  />
                </label>
                {shownLogo && (
                  <button type="button" onClick={() => setLogo("remove")} className={btnGhost}>
                    Remove
                  </button>
                )}
                <input type="hidden" name="logo" value={logo} />
              </div>
              {logoError && <p className="mt-1 text-sm text-red-600">{logoError}</p>}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader icon="spark" title="Colour" hint="Used across the app and on the print" />
          <div className="space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              {BRAND_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => set({ brandColor: p })}
                  aria-label={`Colour ${p}`}
                  aria-pressed={c.brandColor.toLowerCase() === p}
                  className="size-9 rounded-full ring-offset-2 aria-pressed:ring-2 aria-pressed:ring-slate-900"
                  style={{ background: p }}
                />
              ))}
              <label className="ml-2 flex items-center gap-2 text-sm text-slate-600">
                <input type="color" value={isHex(c.brandColor) ? c.brandColor : "#000000"} onChange={(e) => set({ brandColor: e.target.value })} className="size-9 cursor-pointer rounded-md border border-slate-300 bg-white p-0.5" />
                Custom
              </label>
              <input name="brandColor" value={c.brandColor} onChange={(e) => set({ brandColor: e.target.value })} aria-label="Colour code" className={`${input} w-28 font-mono`} />
            </div>
            {!colorOk && <p className="text-sm text-amber-700">This colour is too light for white text on buttons. Pick a darker one.</p>}
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
              <span className="rounded-lg px-4 py-2 text-sm font-medium text-white" style={{ background: c.brandColor }}>
                Confirm & Print
              </span>
              <span className="text-sm font-medium" style={{ color: c.brandColor }}>
                + Add medicine
              </span>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader icon="users" title="Doctor" hint="Printed on every prescription" />
          <div className="grid gap-4 p-5 sm:grid-cols-3">
            <div>
              <label htmlFor="s-dname" className={label}>
                Name
              </label>
              <input id="s-dname" name="doctorName" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} required className={`${input} w-full`} />
            </div>
            <div>
              <label htmlFor="s-qual" className={label}>
                Qualification
              </label>
              <input id="s-qual" name="qualification" value={d.qualification} onChange={(e) => setD({ ...d, qualification: e.target.value })} placeholder="MBBS, MD" className={`${input} w-full`} />
            </div>
            <div>
              <label htmlFor="s-reg" className={label}>
                Registration no.
              </label>
              <input id="s-reg" name="registrationNo" value={d.registrationNo} onChange={(e) => setD({ ...d, registrationNo: e.target.value })} className={`${input} w-full`} />
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader icon="printer" title="Printing" />
          <div className="space-y-4 p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["preprinted", "Our own letterpad", "Print on the pre-printed letterpad. The top and bottom are left blank for its header and footer."],
                  ["plain", "Plain paper", "Print the hospital header (logo, name, address, doctor) on blank A4."],
                ] as const
              ).map(([v, title, desc]) => (
                <label key={v} className="cursor-pointer rounded-xl border border-slate-200 p-4 has-checked:border-brand has-checked:bg-brand-soft has-checked:ring-1 has-checked:ring-brand">
                  <input type="radio" name="letterpadMode" value={v} checked={c.letterpadMode === v} onChange={() => set({ letterpadMode: v })} className="sr-only" />
                  <p className="font-medium text-slate-900">{title}</p>
                  <p className="mt-0.5 text-sm text-slate-500">{desc}</p>
                </label>
              ))}
            </div>
            {c.letterpadMode === "preprinted" ? (
              <div className="grid w-fit grid-cols-[auto_auto_auto] items-center gap-x-3 gap-y-3 text-sm text-slate-700">
                <label htmlFor="s-top">Blank space for the letterpad header</label>
                <input
                  id="s-top"
                  type="range"
                  min={0}
                  max={150}
                  value={c.letterpadTopMarginMm}
                  onChange={(e) => set({ letterpadTopMarginMm: Number(e.target.value) })}
                  className="accent-brand"
                />
                <span className="w-14 tabular-nums">{c.letterpadTopMarginMm} mm</span>
                <label htmlFor="s-bottom">Blank space for the letterpad footer</label>
                <input
                  id="s-bottom"
                  type="range"
                  min={0}
                  max={100}
                  value={c.letterpadBottomMarginMm}
                  onChange={(e) => set({ letterpadBottomMarginMm: Number(e.target.value) })}
                  className="accent-brand"
                />
                <span className="w-14 tabular-nums">{c.letterpadBottomMarginMm} mm</span>
              </div>
            ) : null}
            <input type="hidden" name="letterpadTopMarginMm" value={c.letterpadTopMarginMm} />
            <input type="hidden" name="letterpadBottomMarginMm" value={c.letterpadBottomMarginMm} />
            <div>
              <label htmlFor="s-footer" className={label}>
                Footer line <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input id="s-footer" name="rxFooter" value={c.rxFooter} onChange={(e) => set({ rxFooter: e.target.value })} placeholder="Emergency: 98400 00000 · Sunday holiday" className={`${input} w-full`} />
            </div>
            <div>
              <label htmlFor="s-tz" className={label}>
                Time zone
              </label>
              <select id="s-tz" name="timezone" value={c.timezone} onChange={(e) => set({ timezone: e.target.value })} className={`${input} w-full sm:w-72`}>
                {zones.map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">Used for prescription dates, review dates and today&apos;s numbers.</p>
            </div>
          </div>
        </Card>
      </div>

      <div className="space-y-4 xl:sticky xl:top-8 xl:self-start">
        <Card>
          <CardHeader icon="printer" title="Print preview" hint={c.letterpadMode === "plain" ? "Plain paper" : "Pre-printed letterpad"} />
          <div className="overflow-hidden p-4">
            {/* The A4 page drawn at real size, shrunk to fit the card */}
            <div style={{ zoom: 0.45 }}>
              <div className={`flex min-h-[297mm] w-[210mm] flex-col bg-white px-[15mm] shadow ring-1 ring-slate-200 ${c.letterpadMode === "plain" ? "py-[12mm]" : ""}`}>
                {c.letterpadMode === "plain" ? (
                  <Letterhead clinic={{ ...c, logoDataUrl: shownLogo, tagline: c.tagline || null, address: c.address || null, phone: c.phone || null, email: c.email || null }} doctor={{ ...d, qualification: d.qualification || null, registrationNo: d.registrationNo || null }} />
                ) : (
                  <div className="-mx-[15mm] flex shrink-0 items-center justify-center border-b-2 border-dashed border-slate-300 bg-slate-100 text-[14pt] text-slate-500" style={{ height: `${c.letterpadTopMarginMm}mm` }}>
                    Letterpad header · {c.letterpadTopMarginMm} mm
                  </div>
                )}
                <div className="mt-4 flex justify-between border-b border-slate-300 pb-2 text-[11pt]">
                  <b>Ravi Kumar · 45 y · M</b>
                  <span>Date: 08 Dec 2026</span>
                </div>
                <p className="mt-4 font-serif text-[20pt]">℞</p>
                <p className="mt-2 text-[12pt] font-semibold">1. TAB DOLO 650</p>
                <p className="pl-5 text-[11pt] text-slate-700">1-0-1 · × 5 days · After food</p>
                <div className="mt-auto pt-16 pb-2 text-right text-[11pt]">
                  <span className="inline-block border-t border-slate-400 pt-1">{d.name}</span>
                </div>
                {c.rxFooter && <p className="border-t border-slate-200 pt-2 text-center text-[9pt] text-slate-500">{c.rxFooter}</p>}
                {c.letterpadMode === "preprinted" && c.letterpadBottomMarginMm > 0 && (
                  <div className="-mx-[15mm] mt-2 flex shrink-0 items-center justify-center border-t-2 border-dashed border-slate-300 bg-slate-100 text-[14pt] text-slate-500" style={{ height: `${c.letterpadBottomMarginMm}mm` }}>
                    Letterpad footer · {c.letterpadBottomMarginMm} mm
                  </div>
                )}
              </div>
            </div>
          </div>
        </Card>
        <div className="flex items-center gap-3">
          <button disabled={pending || !colorOk} className={`${btnPrimary} flex-1 py-2.5`}>
            {pending ? <Spinner /> : <Icon name="check" />} {pending ? "Saving…" : "Save settings"}
          </button>
        </div>
        {state?.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
        {state?.saved && !pending && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved. The whole app now uses these settings.</p>}
      </div>
    </form>
  );
}
