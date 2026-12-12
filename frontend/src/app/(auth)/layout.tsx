import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { getMe } from "@/lib/api";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getMe()) redirect("/dashboard");
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <aside className="grain relative hidden flex-col justify-between overflow-hidden bg-primary p-10 text-white lg:flex">
        <Logo />
        <div className="relative z-10 max-w-md">
          <p className="font-display text-4xl leading-tight">“Know exactly where you stand — before uni-assist does.”</p>
          <ul className="mt-8 space-y-3 text-white/80">
            <li>• ECTS conversion and subject-wise credit check</li>
            <li>• German grade via the modified Bavarian formula</li>
            <li>• Matches across {""}200+ German institutions</li>
            <li>• A personal AI assistant that knows your file</li>
          </ul>
        </div>
        <p className="text-xs text-white/60">Requirements are indicative — always confirm on the official admission page.</p>
        <svg className="pointer-events-none absolute -bottom-40 -right-40 size-[520px] opacity-[.08]" viewBox="0 0 100 100" aria-hidden>
          <circle cx="50" cy="50" r="48" fill="none" stroke="#fff" strokeWidth=".6" />
          <circle cx="50" cy="50" r="36" fill="none" stroke="#fff" strokeWidth=".6" />
          <path d="M50 2 56 50 50 98 44 50Z" fill="#fff" />
        </svg>
      </aside>
      <main className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
