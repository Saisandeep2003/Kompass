import { STATUS_META, type MatchStatus } from "@/lib/domain/matching";
import { Badge } from "./ui";

export function MatchStatusBadge({ status }: { status: MatchStatus }) {
  const m = STATUS_META[status];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}
