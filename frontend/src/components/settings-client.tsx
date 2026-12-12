"use client";
import { Download, Loader2, LogOut, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, CardHeader } from "./ui";

export function SettingsClient({ email }: { email: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }
  async function del() {
    const typed = prompt(`This permanently deletes your account, documents and plans.\nType your email (${email}) to confirm:`);
    if (typed?.trim().toLowerCase() !== email.toLowerCase()) return;
    setBusy(true);
    await fetch("/api/account", { method: "DELETE" });
    router.replace("/");
    router.refresh();
  }
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Your data" subtitle="Export or erase everything Kompass stores about you (GDPR Art. 15, 17, 20)." />
        <div className="flex flex-wrap gap-3 p-5">
          <a href="/api/account" className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 font-medium hover:bg-surface-2">
            <Download className="size-4" /> Download my data (JSON)
          </a>
          <Button variant="danger" onClick={del} disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Delete account
          </Button>
        </div>
      </Card>
      <Card>
        <CardHeader title="Session" />
        <div className="p-5">
          <Button variant="secondary" onClick={logout}>
            <LogOut className="size-4" /> Sign out
          </Button>
        </div>
      </Card>
    </div>
  );
}
