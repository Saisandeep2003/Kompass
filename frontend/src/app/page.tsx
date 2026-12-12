import { ArrowRight, FileUp, GraduationCap, MessagesSquare, Target } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { Reveal, SpinningNeedle } from "@/components/reveal";
import { LinkButton, RequirementBar } from "@/components/ui";
import { getMe, getStats } from "@/lib/api";

const STEPS = [
  { icon: FileUp, title: "Upload", body: "Transcripts, IELTS/TOEFL, APS, German certificates. Digital PDFs are read instantly; scans with AI." },
  { icon: GraduationCap, title: "Convert", body: "Credits → ECTS (60 per year), CGPA → German grade with the modified Bavarian formula." },
  { icon: Target, title: "Match", body: "Each program is checked for degree size, subject ECTS, grade, language, APS and extras." },
  { icon: MessagesSquare, title: "Close the gap", body: "A ranked action plan and an AI assistant that knows your file, deadlines and options." },
];

export default async function Landing() {
  const [user, stats] = await Promise.all([getMe(), getStats()]);
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          {user ? (
            <LinkButton href="/dashboard">Open workspace</LinkButton>
          ) : (
            <>
              <LinkButton href="/login" variant="ghost">
                Sign in
              </LinkButton>
              <LinkButton href="/register">Get started</LinkButton>
            </>
          )}
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-10 md:grid-cols-[1.25fr_1fr] md:pt-16">
        <div>
          <Reveal>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-2">
              <span className="size-1.5 rounded-full bg-accent" /> Master&apos;s in Germany · Winter 2027/28 cycle
            </p>
          </Reveal>
          <Reveal delay={0.05}>
            <h1 className="font-display text-fluid-3xl font-medium leading-[0.98] tracking-tight">
              Know where you <em className="text-primary">stand</em> before you apply.
            </h1>
          </Reveal>
          <Reveal delay={0.12}>
            <p className="mt-6 max-w-xl text-fluid-lg text-ink-2">
              Kompass reads your mark sheets and test scores, converts them to German standards, and shows which universities you qualify for — and exactly which ECTS, grade or language gaps stand in the way.
            </p>
          </Reveal>
          <Reveal delay={0.18}>
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href={user ? "/dashboard" : "/register"} size="lg">
                Check my eligibility <ArrowRight className="size-4" />
              </LinkButton>
              <LinkButton href="#how" size="lg" variant="secondary">
                How it works
              </LinkButton>
            </div>
          </Reveal>
          <Reveal delay={0.24}>
            <dl className="mt-10 grid max-w-md grid-cols-3 gap-6">
              {[
                [stats.universities, "institutions"],
                [stats.states, "federal states"],
                [stats.programs, "programs matched"],
              ].map(([n, l]) => (
                <div key={String(l)}>
                  <dt className="sr-only">{l}</dt>
                  <dd className="num text-3xl font-semibold">{n}</dd>
                  <p className="text-sm text-ink-3">{l}</p>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>

        <Reveal delay={0.1} className="relative">
          <div className="grain relative rounded-[28px] border border-line bg-surface p-6 shadow-e3">
            <div className="absolute -right-6 -top-6 size-24 rounded-full border border-line bg-bg p-2 shadow-e2">
              <SpinningNeedle />
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Gap analysis · sample</p>
            <p className="mt-1 font-semibold">M.Sc. Data Science — RWTH Aachen</p>
            <div className="mt-5 space-y-4">
              <RequirementBar label="Bachelor's degree" have={240} need={180} />
              <RequirementBar label="Mathematics" have={18} need={30} />
              <RequirementBar label="Computer Science" have={45} need={40} />
            </div>
            <div className="mt-5 rounded-xl bg-surface-2 p-4 text-sm text-ink-2">
              <strong className="text-ink">12 ECTS short in mathematics.</strong> Check whether Numerical Methods or Operations Research were classified as engineering — re-assigning them may close the gap.
            </div>
          </div>
        </Reveal>
      </section>

      <section id="how" className="border-y border-line bg-surface">
        <div className="mx-auto max-w-6xl px-5 py-16">
          <Reveal>
            <h2 className="max-w-2xl font-display text-fluid-2xl font-medium leading-tight">Four steps from mark sheet to shortlist.</h2>
          </Reveal>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <Reveal key={s.title} delay={i * 0.06}>
                <div className="h-full rounded-2xl border border-line bg-bg p-5">
                  <div className="flex items-center justify-between">
                    <s.icon className="size-5 text-primary" />
                    <span className="num text-sm text-ink-3">0{i + 1}</span>
                  </div>
                  <h3 className="mt-6 text-lg font-semibold">{s.title}</h3>
                  <p className="mt-2 text-sm text-ink-2">{s.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-16">
        <div className="grid gap-8 md:grid-cols-3">
          {[
            ["Built around ECTS", "German admission boards compare your curriculum module by module. Kompass shows subject-wise credits — the #1 reason Indian B.Tech applications get rejected."],
            ["Honest about data", "Every requirement links to the official admission page, with verified facts marked. Thresholds marked indicative must be confirmed — we tell you which."],
            ["Private by default", "Documents are stored privately and never shared. Export or delete everything at any time."],
          ].map(([t, b], i) => (
            <Reveal key={t} delay={i * 0.06}>
              <h3 className="font-display text-xl">{t}</h3>
              <p className="mt-2 text-ink-2">{b}</p>
            </Reveal>
          ))}
        </div>
        <Reveal>
          <div className="mt-14 flex flex-col items-start justify-between gap-6 rounded-[28px] bg-primary px-8 py-10 text-white md:flex-row md:items-center">
            <div>
              <h2 className="font-display text-fluid-xl">Start your German application plan today.</h2>
              <p className="mt-2 text-white/75">Free. Your first match list in under five minutes.</p>
            </div>
            <Link href={user ? "/dashboard" : "/register"} className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 font-medium text-primary transition-transform hover:-translate-y-0.5">
              Create free account <ArrowRight className="size-4" />
            </Link>
          </div>
        </Reveal>
      </section>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-sm text-ink-3 sm:flex-row sm:justify-between">
          <span>© {new Date().getFullYear()} Kompass</span>
          <span>Not affiliated with any university, DAAD, uni-assist or APS. Always verify on official pages.</span>
        </div>
      </footer>
    </div>
  );
}
