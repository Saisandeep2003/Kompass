"use client";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="grid min-h-[50dvh] place-items-center text-center">
      <div>
        <h1 className="font-display text-3xl">This tab hit a snag.</h1>
        <p className="mt-2 text-ink-3">Your data is safe. Try reloading the section.</p>
        <Button className="mt-6" onClick={reset}>
          <RefreshCw className="size-4" /> Reload section
        </Button>
      </div>
    </div>
  );
}
