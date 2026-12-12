import { SettingsClient } from "@/components/settings-client";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { FACTS, FACTS_CHECKED } from "@/lib/domain/facts";
import { getMe } from "@/lib/api";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = (await getMe())!;
  return (
    <>
      <PageHeader eyebrow="Settings" title="Account & data" description={`Signed in as ${user.email}`} />
      <SettingsClient email={user.email} />
      <Card className="mt-4">
        <CardHeader title="Rules Kompass applies" subtitle={`Last checked ${FACTS_CHECKED}. Always confirm with the official source.`} />
        <ul className="divide-y divide-line">
          {Object.entries(FACTS).map(([k, f]) => (
            <li key={k} className="px-5 py-3 text-sm text-ink-2">
              {f.text}{" "}
              <a href={f.source} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                Source
              </a>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
