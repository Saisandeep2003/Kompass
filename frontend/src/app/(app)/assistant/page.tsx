import { AssistantClient } from "@/components/assistant-client";
import { PageHeader } from "@/components/ui";
import { getChat } from "@/lib/api";

export const metadata = { title: "AI assistant" };

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const chat = await getChat();
  const { q } = await searchParams;
  return (
    <>
      <PageHeader eyebrow="AI assistant" title="Your personal admissions copilot." />
      <AssistantClient initial={chat.messages.slice(-100)} aiEnabled={chat.ai} prefill={q?.slice(0, 500)} />
    </>
  );
}
