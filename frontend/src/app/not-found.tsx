import { LinkButton } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="grid min-h-[60dvh] place-items-center px-6 text-center">
      <div>
        <p className="num text-sm text-ink-3">404</p>
        <h1 className="mt-2 font-display text-3xl">This page took a wrong turn.</h1>
        <LinkButton href="/dashboard" className="mt-6">
          Back to overview
        </LinkButton>
      </div>
    </div>
  );
}
