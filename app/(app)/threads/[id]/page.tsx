import { ThreadDetail } from "@/components/thread-detail";

export const metadata = { title: "Fio de Intenção" };

export default async function ThreadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ThreadDetail threadId={id} />;
}
