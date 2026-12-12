"use client";
import { ArrowRight, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { Button, Field, Input, Select } from "./ui";

const COUNTRIES = ["India", "Pakistan", "Bangladesh", "Nepal", "Sri Lanka", "China", "Vietnam", "Mongolia", "Nigeria", "Ghana", "Kenya", "Egypt", "Iran", "Turkey", "Indonesia", "Philippines", "Brazil", "Mexico", "Colombia", "United States", "Other"];

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    try {
      await api(`/api/auth/${mode}`, { method: "POST", json: Object.fromEntries(fd) });
      const next = params.get("next");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : mode === "register" ? "/documents?welcome=1" : "/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="mb-6">
        <h1 className="font-display text-3xl font-medium tracking-tight">{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="mt-2 text-sm text-ink-3">{mode === "login" ? "Pick up your application plan where you left it." : "Free. Takes a minute. Your documents stay private to you."}</p>
      </div>
      {mode === "register" && (
        <>
          <Field label="Full name" htmlFor="name">
            <Input id="name" name="name" autoComplete="name" required minLength={2} />
          </Field>
          <Field label="Where did you study your bachelor's?" htmlFor="degreeCountry" hint="Decides APS requirements and grade conversion defaults.">
            <Select id="degreeCountry" name="degreeCountry" defaultValue="India">
              {COUNTRIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
        </>
      )}
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </Field>
      <Field label="Password" htmlFor="password" hint={mode === "register" ? "At least 10 characters." : undefined}>
        <Input id="password" name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "register" ? 10 : 1} />
      </Field>
      {error && (
        <p role="alert" className="rounded-xl border border-bad/30 bg-bad-soft px-3 py-2 text-sm text-bad-ink">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" size="lg" disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : null}
        {mode === "login" ? "Sign in" : "Create account"}
        {!busy && <ArrowRight className="size-4" />}
      </Button>
      <p className="text-center text-sm text-ink-3">
        {mode === "login" ? (
          <>
            New here?{" "}
            <Link className="font-medium text-primary hover:underline" href="/register">
              Create an account
            </Link>
          </>
        ) : (
          <>
            Already registered?{" "}
            <Link className="font-medium text-primary hover:underline" href="/login">
              Sign in
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
