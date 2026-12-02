/** Parser y formateador ligero de archivos `.http` / `.rest` para ejecutar peticiones desde Pulso Editor. */

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";

export interface HttpRequestSpec {
  name: string;
  method: HttpMethod;
  url: string;
  headers: Record<string, string>;
  body: string;
  startLine: number;
  endLine: number;
}

const REQUEST_RE = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(https?:\/\/\S+)(?:\s+HTTP\/[\d.]+)?$/i;

/** Extrae todos los bloques de petición HTTP separados por `###` en un archivo `.http`. */
export function parseHttpDocument(content: string): HttpRequestSpec[] {
  const lines = content.split(/\r?\n/);
  const out: HttpRequestSpec[] = [];
  let i = 0;
  let pendingName = "";

  while (i < lines.length) {
    const raw = lines[i].trim();
    if (raw.startsWith("###")) {
      pendingName = raw.slice(3).trim();
      i++;
      continue;
    }
    if (!raw || raw.startsWith("#") || raw.startsWith("//")) {
      i++;
      continue;
    }
    const m = REQUEST_RE.exec(raw);
    if (!m) {
      i++;
      continue;
    }

    const startLine = i + 1;
    const method = m[1].toUpperCase() as HttpMethod;
    const url = m[2];
    const headers: Record<string, string> = {};
    const bodyLines: string[] = [];
    let inBody = false;
    i++;

    while (i < lines.length) {
      const cur = lines[i];
      if (cur.trim().startsWith("###")) break;
      if (!inBody) {
        if (!cur.trim()) {
          inBody = true;
          i++;
          continue;
        }
        const colon = cur.indexOf(":");
        if (colon > 0) {
          const k = cur.slice(0, colon).trim();
          const v = cur.slice(colon + 1).trim();
          if (k) headers[k] = v;
        }
      } else {
        bodyLines.push(cur);
      }
      i++;
    }

    const body = bodyLines.join("\n").trim();
    out.push({
      name: pendingName || `${method} ${url}`,
      method,
      url,
      headers,
      body,
      startLine,
      endLine: i,
    });
    pendingName = "";
  }
  return out;
}

/** Encuentra la petición HTTP correspondiente a la línea actual del cursor. */
export function findRequestAtLine(requests: readonly HttpRequestSpec[], line: number): HttpRequestSpec | undefined {
  return requests.find((r) => line >= r.startLine && line <= r.endLine) ?? requests[0];
}

/** Formatea la respuesta HTTP (embellece JSON automáticamente si es válido). */
export function formatHttpResponse(status: number, elapsedMs: number, rawBody: string): string {
  let body = rawBody;
  try {
    body = JSON.stringify(JSON.parse(rawBody), null, 2);
  } catch {
    // Respuesta no JSON: se conserva tal cual.
  }
  return `HTTP ${status} · ${Math.round(elapsedMs)} ms\n\n${body}`;
}
