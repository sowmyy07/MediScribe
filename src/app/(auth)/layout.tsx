// Sign-in, password and invite pages: Dhanvaani's own panel on the left, the form on the right.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 md:flex-row">
      <aside className="flex flex-col justify-between gap-8 bg-[#0b4f4a] px-6 py-8 text-white md:w-[42%] md:max-w-xl md:p-12">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-white font-bold text-[#0b4f4a]">DV</span>
          <span className="text-xl font-bold">Dhanvaani</span>
        </div>
        <div className="hidden max-w-md space-y-5 md:block">
          <p className="text-4xl leading-tight font-bold">Speak the prescription. Check it. Print it.</p>
          <p className="text-base leading-relaxed text-teal-100">
            Doctors, front desk and admins each see only what their role allows. Patient records stay inside your hospital.
          </p>
        </div>
        <p className="hidden text-sm text-teal-200 md:block">Need access? Ask your hospital admin to invite you.</p>
      </aside>
      <main className="flex flex-1 items-start justify-center px-5 py-10 md:items-center md:py-12">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
