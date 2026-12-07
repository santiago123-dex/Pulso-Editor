/** Capa de transporte desacoplada para el chat de equipo (GitHub Issues o archivo local `.pulso/chat.json` sin spam de correos). */
import { invoke } from "@tauri-apps/api/core";
import { ROOM_TITLE, type ChatComment, type ChatUser } from "./chatModel";
import { readStorage, writeStorage } from "./core/storage";
import { githubChatStore, type ChatStore } from "./repoChatApi";

export type ChatTransportKind = "github" | "local";

const TRANSPORT_KEY = "pulso.chatTransport";

export function getChatTransport(): ChatTransportKind {
  return readStorage(TRANSPORT_KEY) === "local" ? "local" : "github";
}

export function setChatTransport(kind: ChatTransportKind): void {
  writeStorage(TRANSPORT_KEY, kind);
}

export interface LocalChatFile {
  v: 1;
  nextId: number;
  messages: ChatComment[];
}

export function emptyLocalChat(): LocalChatFile {
  return { v: 1, nextId: 1, messages: [] };
}

export function parseLocalChat(raw: string): LocalChatFile {
  try {
    const parsed = JSON.parse(raw) as Partial<LocalChatFile>;
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.messages)) return emptyLocalChat();
    const messages = parsed.messages.filter(
      (m): m is ChatComment =>
        Boolean(m) && typeof m.id === "number" && typeof m.body === "string" && typeof m.created_at === "string" && Boolean(m.user?.login),
    );
    const maxId = messages.reduce((acc, m) => Math.max(acc, m.id), 0);
    const nextId = typeof parsed.nextId === "number" && parsed.nextId > maxId ? parsed.nextId : maxId + 1;
    return { v: 1, nextId, messages };
  } catch {
    return emptyLocalChat();
  }
}

export function appendLocalChatMessage(
  chat: LocalChatFile,
  author: ChatUser,
  body: string,
  now = new Date().toISOString(),
): {
  next: LocalChatFile;
  comment: ChatComment;
} {
  const comment: ChatComment = {
    id: chat.nextId,
    body,
    created_at: now,
    user: author,
  };
  return {
    next: {
      v: 1,
      nextId: chat.nextId + 1,
      messages: [...chat.messages, comment].slice(-500),
    },
    comment,
  };
}

/** Implementación local de `ChatStore` respaldada por `.pulso/chat.json` (sin cuenta ni correos de GitHub). */
export function createLocalChatStore(rootPath: string, authorLogin = "local"): ChatStore {
  const cleanRoot = rootPath.replace(/[\\/]+$/, "");
  const dirPath = `${cleanRoot}/.pulso`;
  const filePath = `${dirPath}/chat.json`;
  const meUser: ChatUser = { login: authorLogin || "local", avatar_url: "" };

  async function readChat(): Promise<LocalChatFile> {
    try {
      const raw = await invoke<string>("read_file", { path: filePath });
      return parseLocalChat(raw);
    } catch {
      return emptyLocalChat();
    }
  }

  async function writeChat(data: LocalChatFile): Promise<void> {
    try {
      await invoke("create_dir", { path: dirPath });
    } catch {
      // `.pulso` ya existe.
    }
    await invoke("write_file", { path: filePath, contents: JSON.stringify(data, null, 2), expectedMtime: null });
  }

  return {
    async findRoom() {
      return { number: 1, title: `${ROOM_TITLE} (local)`, html_url: "" };
    },
    async createRoom() {
      const cur = await readChat();
      await writeChat(cur);
      return { number: 1, title: `${ROOM_TITLE} (local)`, html_url: "" };
    },
    async roomOpen() {
      return true;
    },
    async comments() {
      return (await readChat()).messages;
    },
    async newer(_repo, _room, sinceIso) {
      const all = (await readChat()).messages;
      const newer = all.filter((m) => m.created_at > sinceIso);
      return newer.length ? newer : null;
    },
    async send(_repo, _room, body) {
      const cur = await readChat();
      const { next, comment } = appendLocalChatMessage(cur, meUser, body);
      await writeChat(next);
      return comment;
    },
    async members() {
      const all = (await readChat()).messages;
      const seen = new Map<string, ChatUser>([[meUser.login, meUser]]);
      for (const m of all) if (m.user?.login) seen.set(m.user.login, m.user);
      return { users: Array.from(seen.values()), kind: "collaborators" };
    },
    async me() {
      return meUser;
    },
  };
}

/** Resuelve el `ChatStore` activo según el transporte seleccionado. */
export function resolveChatStore(kind: ChatTransportKind, rootPath: string | null, authorLogin = "local"): ChatStore {
  if (kind === "local" && rootPath) return createLocalChatStore(rootPath, authorLogin);
  return githubChatStore;
}
