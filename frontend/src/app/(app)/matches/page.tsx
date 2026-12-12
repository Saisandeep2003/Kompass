import { MatchesClient } from "@/components/matches-client";
import { PageHeader } from "@/components/ui";
import { getWorkspace } from "@/lib/api";
import { matchItems } from "@/lib/views";

export const metadata = { title: "Matches" };

export default async function MatchesPage() {
  const ws = await getWorkspace();
  return (
    <>
      <PageHeader
        eyebrow="Matches"
        title="Programs that fit your profile."
        description="Every program is checked against your degree size, subject-wise ECTS, converted grade, language scores, APS and extras. Expand a card to see exactly why."
      />
      <MatchesClient items={matchItems(ws)} />
    </>
  );
}
