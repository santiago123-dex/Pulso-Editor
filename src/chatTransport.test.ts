import { beforeEach, describe, expect, it } from "vitest";
import { appendLocalChatMessage, emptyLocalChat, getChatTransport, parseLocalChat, setChatTransport } from "./chatTransport";

const mem = new Map<string, string>();

beforeEach(() => {
  mem.clear();
  (globalThis as any).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => mem.set(k, v),
    removeItem: (k: string) => mem.delete(k),
  };
});

describe("chatTransport", () => {
  it("persiste el transporte seleccionado (github | local)", () => {
    expect(getChatTransport()).toBe("github");
    setChatTransport("local");
    expect(getChatTransport()).toBe("local");
  });

  it("agrega y serializa mensajes en el archivo de chat local (.pulso/chat.json)", () => {
    const base = emptyLocalChat();
    const { next, comment } = appendLocalChatMessage(base, { login: "santiago", avatar_url: "" }, "Hola equipo", "2026-12-06T22:00:00Z");
    expect(comment.id).toBe(1);
    expect(next.nextId).toBe(2);

    const roundtrip = parseLocalChat(JSON.stringify(next));
    expect(roundtrip.messages).toHaveLength(1);
    expect(roundtrip.messages[0].body).toBe("Hola equipo");
    expect(roundtrip.messages[0].user?.login).toBe("santiago");
  });
});
