// Printable prescription. Leaves blank space at the top for the clinic's pre-printed letterpad header.
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/db/client";
import { doctors, drugs, patients, prescriptionItems, prescriptions, prescriptionTests } from "@/db/schema";
import { Letterhead } from "@/components/rx/letterhead";
import { PageLoading } from "@/components/ui/loading";
import { PrintControls } from "@/components/rx/print-controls";
import { patientCode, patientPrefix } from "@/lib/clinic/branding";
import { getCurrentContext } from "@/lib/current-clinic";
import { doseText, FOOD_CODES, FREQUENCY_LABELS, splitType, TYPE_CODES } from "@/lib/rx/print-codes";
import { vitalsSummary } from "@/lib/vitals/ranges";
import { vitalsForPrescriptions } from "@/lib/vitals/store";

export default function PrintPage({ params }: PageProps<"/prescriptions/[id]/print">) {
  return (
    <Suspense fallback={<PageLoading label="Preparing the print…" cards={1} />}>
      <PrintScreen params={params} />
    </Suspense>
  );
}

const fmtDate = (d: Date | string, timeZone: string) =>
  new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone });

async function PrintScreen({ params }: { params: PageProps<"/prescriptions/[id]/print">["params"] }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { clinic } = await getCurrentContext();

  const [row] = await db
    .select({ rx: prescriptions, patient: patients, doctor: doctors })
    .from(prescriptions)
    .innerJoin(patients, eq(patients.id, prescriptions.patientId))
    .innerJoin(doctors, eq(doctors.id, prescriptions.doctorId))
    .where(and(eq(prescriptions.id, id), eq(prescriptions.clinicId, clinic.id)));
  if (!row) notFound();
  const { rx, patient, doctor } = row;
  const tz = clinic.timezone;
  const plain = clinic.letterpadMode === "plain";

  // The catalogue form is the fallback for the Type column when the printed text has none.
  const items = await db
    .select({ item: prescriptionItems, form: drugs.form })
    .from(prescriptionItems)
    .leftJoin(drugs, eq(drugs.id, prescriptionItems.drugId))
    .where(eq(prescriptionItems.prescriptionId, rx.id))
    .orderBy(prescriptionItems.sortOrder);
  const vitals = (await vitalsForPrescriptions(clinic.id, [rx.id])).get(rx.id);
  const vitalsLine = vitals ? vitalsSummary(vitals, patient.ageYears) : [];
  const tests = await db
    .select()
    .from(prescriptionTests)
    .where(eq(prescriptionTests.prescriptionId, rx.id))
    .orderBy(prescriptionTests.sortOrder);

  return (
    <>
      <style>{`:root { --letterpad-top: ${plain ? 12 : clinic.letterpadTopMarginMm}mm; --letterpad-bottom: ${plain ? 12 : clinic.letterpadBottomMarginMm}mm; }`}</style>
      <PrintControls topMm={clinic.letterpadTopMarginMm} bottomMm={clinic.letterpadBottomMarginMm} patientId={patient.id} plain={plain} />

      {/* A4 sheet. Pre-printed letterpad: blank space on top and bottom for its header and footer. Plain paper: we print the header. */}
      <div className="overflow-x-auto pb-6 print:overflow-visible print:pb-0">
      <article
        className="relative mx-auto flex min-h-[297mm] w-[210mm] flex-col bg-white px-[15mm] shadow-xl ring-1 ring-slate-200 print:min-h-[296mm] print:shadow-none print:ring-0"
        style={{ paddingTop: "var(--letterpad-top)", paddingBottom: "var(--letterpad-bottom)" }}
      >
        {!plain && (
          <div className="no-print absolute inset-x-0 top-0 flex items-end justify-center border-b border-dashed border-slate-300 bg-slate-50 text-xs text-slate-400" style={{ height: "var(--letterpad-top)" }}>
            <span className="mb-2">Your letterpad header prints here</span>
          </div>
        )}
        {!plain && (
          <div className="no-print absolute inset-x-0 bottom-0 flex items-start justify-center border-t border-dashed border-slate-300 bg-slate-50 text-xs text-slate-400" style={{ height: "var(--letterpad-bottom)" }}>
            <span className="mt-2">Your letterpad footer prints here</span>
          </div>
        )}
        {plain && <Letterhead clinic={clinic} doctor={doctor} />}

        {/* Patient + vitals: one neat box, the same gap below the header in both print modes */}
        <section className="mt-[6mm] rounded-[2mm] border border-slate-300 text-[10pt]">
          <div className="grid grid-cols-[1fr_auto_auto_auto] items-baseline gap-x-[8mm] px-[4mm] py-[2.5mm]">
            <p>
              <span className={LABEL}>Patient</span>
              <br />
              <span className="text-[12pt] font-semibold">{patient.name}</span>
            </p>
            <p>
              <span className={LABEL}>Patient ID</span>
              <br />
              <span className="font-mono font-semibold">{patientCode(patientPrefix(clinic), patient.patientNo)}</span>
            </p>
            <p>
              <span className={LABEL}>Age / Sex</span>
              <br />
              {[patient.ageYears !== null ? `${patient.ageYears} yrs` : null, patient.sex].filter(Boolean).join(" / ") || "—"}
            </p>
            <p className="text-right">
              <span className={LABEL}>Date</span>
              <br />
              {fmtDate(rx.confirmedAt ?? rx.createdAt, tz)}
            </p>
          </div>
          {vitalsLine.length > 0 && (
            <dl className="grid gap-x-[2mm] border-t border-slate-200 px-[4mm] py-[2mm]" style={{ gridTemplateColumns: `repeat(${vitalsLine.length}, minmax(0, 1fr))` }}>
              {vitalsLine.map((x) => (
                <div key={x.label} className="min-w-0">
                  <dt className={`${LABEL} whitespace-nowrap`}>
                    {x.label}
                    {x.unit && <span className="font-normal tracking-normal normal-case"> {x.unit}</span>}
                  </dt>
                  <dd className={`whitespace-nowrap tabular-nums ${x.flag ? "font-bold" : ""}`}>
                    {x.bare}
                    {x.flag && (x.flag === "high" ? " ↑" : " ↓")}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {vitals?.notes && (
            <p className="border-t border-slate-200 px-[4mm] py-[2mm]">
              <span className={LABEL}>C/o </span> {vitals.notes}
            </p>
          )}
          {rx.notes && (
            <p className="border-t border-slate-200 px-[4mm] py-[2mm] whitespace-pre-line">
              <span className={LABEL}>Notes </span> {rx.notes}
            </p>
          )}
        </section>

        {items.length > 0 && (
          <section className="mt-[6mm]">
            <p className="font-serif text-[20pt] leading-none">℞</p>
            <table className="mt-[3mm] w-full border-collapse text-[10.5pt]">
              <thead>
                <tr className="border-y border-slate-400 bg-slate-100 text-left">
                  <th className={`${TH} w-[7mm] text-center`}>#</th>
                  <th className={`${TH} w-[14mm]`}>Type</th>
                  <th className={TH}>Medicine</th>
                  <th className={`${TH} w-[26mm] text-center`}>Dose (M–N–N)</th>
                  <th className={`${TH} w-[13mm] text-center`}>Food</th>
                  <th className={`${TH} w-[22mm] text-center`}>Duration</th>
                  <th className={`${TH} w-[16mm] text-center`}>Qty</th>
                </tr>
              </thead>
              <tbody>
                {items.map(({ item: it, form }, i) => {
                  const { type, name } = splitType(it.drugText, form);
                  const duration = it.durationText === "continue" ? "Continue" : it.durationDays ? `${it.durationDays} days` : "—";
                  return (
                    <tr key={it.id} className="border-b border-slate-200 align-top">
                      <td className={`${TD} text-center text-slate-500`}>{i + 1}</td>
                      <td className={`${TD} text-[9pt] font-semibold text-slate-600`}>{type || "—"}</td>
                      <td className={`${TD} font-semibold tracking-wide uppercase`}>{name}</td>
                      <td className={`${TD} text-center font-semibold tabular-nums whitespace-nowrap`}>{doseText({ morning: it.doseMorning, noon: it.doseNoon, night: it.doseNight, frequency: it.frequency })}</td>
                      <td className={`${TD} text-center font-semibold`}>{it.food ? FOOD_CODES[it.food].code : "—"}</td>
                      <td className={`${TD} text-center whitespace-nowrap`}>{duration}</td>
                      <td className={`${TD} text-center whitespace-nowrap`}>{it.doseQuantity || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        )}

        {tests.length > 0 && (
          <section className="mt-[6mm] text-[10.5pt]">
            <p className={LABEL}>Investigations</p>
            <ol className="mt-[1mm] grid grid-cols-3 gap-x-[6mm] gap-y-[1mm]">
              {tests.map((t, i) => (
                <li key={t.id}>
                  <span className="text-slate-500">{i + 1}.</span> <span className="font-semibold">{t.testText}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {rx.reviewDate && (
          <p className="mt-[6mm] text-[10.5pt]">
            <span className={LABEL}>Review on </span> <b>{fmtDate(rx.reviewDate, tz)}</b>
            {rx.reviewAfterDays && <span className="text-slate-600"> (after {rx.reviewAfterDays} days)</span>}
          </p>
        )}

        <div className="mt-auto pt-[14mm] text-right text-[10.5pt]">
          <p className="inline-block min-w-[55mm] border-t border-slate-400 pt-[1.5mm] text-center">
            <b>{doctor.name}</b>
            {doctor.qualification && <><br />{doctor.qualification}</>}
            {doctor.registrationNo && <><br />Reg. No. {doctor.registrationNo}</>}
          </p>
        </div>

        {items.length > 0 && <Legend />}
        {clinic.rxFooter && <p className="mt-[2mm] border-t border-slate-200 pt-[1.5mm] text-center text-[8.5pt] text-slate-500">{clinic.rxFooter}</p>}
      </article>
      </div>
    </>
  );
}

const LABEL = "text-[7pt] font-semibold tracking-wider text-slate-500 uppercase";
const TH = "px-[2mm] py-[1.5mm] text-[7.5pt] font-semibold tracking-wider text-slate-600 uppercase";
const TD = "px-[2mm] py-[2mm]";

/** Every code used in the table, in very small print at the bottom of the page. */
function Legend() {
  const join = (o: Record<string, { code: string; label: string }>) =>
    Object.values(o)
      .map((x) => `${x.code} = ${x.label}`)
      .join(" · ");
  return (
    <div className="mt-[5mm] space-y-[0.4mm] border-t border-slate-200 pt-[1.5mm] text-[6.5pt] leading-snug text-slate-500">
      <p>
        <b>Dose</b> M–N–N = Morning – Noon – Night (e.g. 1 – 0 – 1 = one in the morning and one at night) · ½ = half ·{" "}
        {Object.entries(FREQUENCY_LABELS)
          .map(([k, v]) => `${k} = ${v}`)
          .join(" · ")}
      </p>
      <p>
        <b>Food</b> {join(FOOD_CODES)}
      </p>
      <p>
        <b>Type</b> {join(TYPE_CODES)}
      </p>
    </div>
  );
}
