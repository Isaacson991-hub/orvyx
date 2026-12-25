import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../core/engine", () => ({
  processWithEngine: vi.fn(async () => {
    throw new Error("falha simulada do motor");
  }),
}));

import { createConversation, getConversationMessages, sendMessage } from "@/core/chat";
import { makeUser, resetDb } from "./helpers";

describe("chat: falha inesperada do motor não deixa mensagem órfã", () => {
  beforeAll(async () => {
    await resetDb();
  });

  it("remove a mensagem do usuário quando o motor lança erro", async () => {
    const user = await makeUser("orphan");
    const conversation = await createConversation(user.id, "Conversa de teste");
    await expect(
      sendMessage(user.id, { conversationId: conversation.id, message: "olá mundo", provider: "auto" }),
    ).rejects.toThrow("falha simulada do motor");
    const messages = await getConversationMessages(user.id, conversation.id);
    expect(messages).toHaveLength(0);
  });
});
