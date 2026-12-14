import DocumentDetail from "@/components/documents/DocumentDetail";

export default async function DocumentPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { id } = await params;
  return <DocumentDetail key={id} id={id} diff={(await searchParams).view === "diff"} />;
}
