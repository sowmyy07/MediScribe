// The super-admin area (OWNER_KEY), outside any hospital's login and sidebar.
export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 md:px-8 md:py-8">
      <div className="mx-auto max-w-[88rem]">{children}</div>
    </main>
  );
}
