import { DocumentsClient, type DocItem } from "@/components/documents-client";
import { PageHeader } from "@/components/ui";
import { getWorkspace } from "@/lib/api";

export const metadata = { title: "Documents" };

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const ws = await getWorkspace();
  const docs: DocItem[] = ws.documents.map((d) => ({
    id: d.id,
    type: d.type,
    fileName: d.fileName,
    mimeType: d.mimeType,
    sizeBytes: d.sizeBytes,
    status: d.status,
    extracted: d.extracted,
    extractionMethod: d.extractionMethod,
    error: d.error,
    createdAt: d.createdAt,
  }));
  return (
    <>
      <PageHeader
        eyebrow="Documents"
        title="Upload once. We do the conversions."
        description="Transcripts become ECTS and a German grade; score reports fill your language profile. Nothing is applied until you review it."
      />
      <DocumentsClient initial={docs} aiEnabled={ws.features.ai} welcome={(await searchParams).welcome === "1"} />
    </>
  );
}
