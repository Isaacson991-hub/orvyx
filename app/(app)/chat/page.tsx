import { ChatView } from "@/components/chat-view";

export const metadata = { title: "Chat" };
export const dynamic = "force-dynamic";

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ c?: string | string[] }> }) {
  const params = await searchParams;
  const raw = Array.isArray(params.c) ? params.c[0] : params.c;
  const initialConversationId = typeof raw === "string" && raw.length > 0 && raw.length <= 80 ? raw : null;
  return <ChatView initialConversationId={initialConversationId} />;
}
