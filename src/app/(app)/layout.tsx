// The signed-in app: the hospital's colour, the sidebar and the page. Everything here needs a login.
import { Suspense } from "react";
import { BrandStyle, Sidebar } from "@/components/shell/sidebar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={null}>
        <BrandStyle />
      </Suspense>
      <div className="flex min-h-screen flex-col md:flex-row">
        <Sidebar />
        <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8 print:p-0">
          <div className="mx-auto max-w-[88rem] print:max-w-none">{children}</div>
        </main>
      </div>
    </>
  );
}
