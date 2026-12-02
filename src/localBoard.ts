/** Tablero Kanban local almacenado en `.pulso/board.json` (sin cuenta ni conexión). */
import { DEFAULT_PROGRESS_LABEL, REVIEW_LABEL, type Column } from "./boardModel";
import type { Issue } from "./github";

export interface LocalTask {
  id: number;
  title: string;
  body: string;
  column: Column;
  labels: string[];
  createdAt: string;
  updatedAt: string;
}

export interface LocalBoard {
  v: 1;
  nextId: number;
  tasks: LocalTask[];
}

const VALID_COLS = new Set<Column>(["todo", "doing", "review", "done"]);

export function emptyLocalBoard(): LocalBoard {
  return { v: 1, nextId: 1, tasks: [] };
}

export function parseLocalBoard(raw: string): LocalBoard {
  try {
    const data = JSON.parse(raw) as Partial<LocalBoard>;
    if (!data || typeof data !== "object" || !Array.isArray(data.tasks)) return emptyLocalBoard();
    const tasks: LocalTask[] = [];
    let maxId = 0;
    for (const item of data.tasks) {
      if (!item || typeof item !== "object") continue;
      const id = typeof item.id === "number" && Number.isInteger(item.id) && item.id > 0 ? item.id : ++maxId;
      if (id > maxId) maxId = id;
      const title = typeof item.title === "string" ? item.title.trim() : "";
      if (!title) continue;
      const column: Column = VALID_COLS.has(item.column as Column) ? (item.column as Column) : "todo";
      const now = new Date().toISOString();
      tasks.push({
        id,
        title,
        body: typeof item.body === "string" ? item.body : "",
        column,
        labels: Array.isArray(item.labels) ? item.labels.filter((l): l is string => typeof l === "string" && !!l.trim()) : [],
        createdAt: typeof item.createdAt === "string" ? item.createdAt : now,
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : now,
      });
    }
    const nextId = typeof data.nextId === "number" && data.nextId > maxId ? data.nextId : maxId + 1;
    return { v: 1, nextId, tasks };
  } catch {
    return emptyLocalBoard();
  }
}

export function serializeLocalBoard(board: LocalBoard): string {
  return JSON.stringify(board, null, 2);
}

export function addLocalTask(board: LocalBoard, title: string, column: Column = "todo", labels: string[] = [], body = ""): LocalBoard {
  const cleanTitle = title.trim();
  if (!cleanTitle) return board;
  const now = new Date().toISOString();
  const task: LocalTask = {
    id: board.nextId,
    title: cleanTitle,
    body,
    column,
    labels: labels.map((l) => l.trim()).filter(Boolean),
    createdAt: now,
    updatedAt: now,
  };
  return {
    v: 1,
    nextId: board.nextId + 1,
    tasks: [task, ...board.tasks],
  };
}

export function moveLocalTask(board: LocalBoard, id: number, to: Column): LocalBoard {
  const now = new Date().toISOString();
  return {
    ...board,
    tasks: board.tasks.map((t) => (t.id === id ? { ...t, column: to, updatedAt: now } : t)),
  };
}

export function updateLocalTask(
  board: LocalBoard,
  id: number,
  patch: { title?: string; body?: string; labels?: string[]; column?: Column },
): LocalBoard {
  const now = new Date().toISOString();
  return {
    ...board,
    tasks: board.tasks.map((task) => {
      if (task.id !== id) return task;
      const title = patch.title !== undefined ? patch.title.trim() || task.title : task.title;
      return {
        ...task,
        title,
        body: patch.body !== undefined ? patch.body : task.body,
        labels: patch.labels !== undefined ? patch.labels.map((l) => l.trim()).filter(Boolean) : task.labels,
        column: patch.column ?? task.column,
        updatedAt: now,
      };
    }),
  };
}

export function deleteLocalTask(board: LocalBoard, id: number): LocalBoard {
  return {
    ...board,
    tasks: board.tasks.filter((t) => t.id !== id),
  };
}

/** Adapta una tarea local al contrato `Issue` para reutilizar el tablero Kanban visual actual. */
export function localTaskToIssue(task: LocalTask, progressLabel = DEFAULT_PROGRESS_LABEL): Issue {
  const labels = task.labels.map((name) => ({ name, color: "5b9cf5" }));
  if (task.column === "doing" && progressLabel.trim()) {
    labels.push({ name: progressLabel.trim(), color: "609cff" });
  } else if (task.column === "review") {
    labels.push({ name: REVIEW_LABEL, color: "e9bc43" });
  }
  return {
    number: task.id,
    title: task.title,
    body: task.body,
    state: task.column === "done" ? "closed" : "open",
    html_url: "",
    labels,
    user: { login: "local" },
    assignees: [],
    comments: 0,
    updated_at: task.updatedAt,
  };
}
