/** Checkpoints del agente de IA: guarda capturas antes de cada turno para revertir cambios en 1 clic. */

export interface AgentCheckpoint {
  id: string;
  conversationId: string;
  label: string;
  createdAt: number;
  /** Mapa de ruta absoluta normalizada → contenido previo al turno. */
  snapshots: Record<string, string>;
}

const MAX_CHECKPOINTS = 20;
const stack: AgentCheckpoint[] = [];
let seq = 0;

/** Crea y guarda un checkpoint antes de enviar un turno al agente. */
export function createCheckpoint(conversationId: string, label: string, snapshots: Record<string, string>): AgentCheckpoint | null {
  const entries = Object.entries(snapshots);
  if (!entries.length) return null;
  const cp: AgentCheckpoint = {
    id: `cp-${Date.now()}-${++seq}`,
    conversationId,
    label: label.trim().slice(0, 72) || "Turno del agente",
    createdAt: Date.now(),
    snapshots: Object.fromEntries(entries),
  };
  stack.push(cp);
  if (stack.length > MAX_CHECKPOINTS) stack.splice(0, stack.length - MAX_CHECKPOINTS);
  return cp;
}

/** Devuelve el checkpoint más reciente de una conversación (o el último global si no se pasa id). */
export function latestCheckpoint(conversationId?: string): AgentCheckpoint | null {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (!conversationId || stack[i].conversationId === conversationId) return stack[i];
  }
  return null;
}

/** Elimina un checkpoint del historial (por ejemplo tras aplicarlo). */
export function removeCheckpoint(id: string): void {
  const idx = stack.findIndex((c) => c.id === id);
  if (idx >= 0) stack.splice(idx, 1);
}

/** Limpia todos los checkpoints (útil al cambiar de workspace o en pruebas). */
export function clearCheckpoints(): void {
  stack.length = 0;
}

/** Calcula qué archivos del checkpoint cambiaron realmente respecto a su estado actual. */
export function diffCheckpointFiles(
  cp: AgentCheckpoint,
  readCurrent: (path: string) => Promise<string | null>,
): Promise<Array<{ path: string; before: string }>> {
  return Promise.all(
    Object.entries(cp.snapshots).map(async ([path, before]) => {
      const current = await readCurrent(path).catch(() => null);
      if (current === null || current === before) return null;
      return { path, before };
    }),
  ).then((list) => list.filter((item): item is { path: string; before: string } => item !== null));
}

/** Restaura los archivos modificados de un checkpoint usando las funciones de lectura y escritura provistas. */
export async function applyCheckpointRestore(
  cp: AgentCheckpoint,
  io: {
    readCurrent: (path: string) => Promise<string | null>;
    writeContent: (path: string, content: string) => Promise<void>;
  },
): Promise<{ restored: string[]; failed: string[] }> {
  const changed = await diffCheckpointFiles(cp, io.readCurrent);
  const restored: string[] = [];
  const failed: string[] = [];
  for (const item of changed) {
    try {
      await io.writeContent(item.path, item.before);
      restored.push(item.path);
    } catch {
      failed.push(item.path);
    }
  }
  if (!failed.length) removeCheckpoint(cp.id);
  return { restored, failed };
}
