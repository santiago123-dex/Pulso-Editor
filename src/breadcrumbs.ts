/** Barra de migas de pan (Breadcrumbs) encima del editor: ruta relativa clickeable y copia rápida. */
import { t } from "./i18n";
import { setStatus } from "./ui";
import { h } from "./util";

export interface BreadcrumbSegment {
  label: string;
  relPath: string;
  isFile: boolean;
}

/** Calcula los segmentos relativos de una ruta respecto a la raíz del espacio de trabajo. */
export function buildBreadcrumbSegments(filePath: string | null | undefined, rootPath: string | null | undefined): BreadcrumbSegment[] {
  if (!filePath) return [];
  const normFile = filePath.replace(/\\/g, "/");
  const normRoot = rootPath ? rootPath.replace(/\\/g, "/").replace(/\/+$/, "") : "";
  let rel = normFile;
  if (normRoot && normFile.toLowerCase().startsWith(normRoot.toLowerCase() + "/")) {
    rel = normFile.slice(normRoot.length + 1);
  }
  const parts = rel.split("/").filter(Boolean);
  if (!parts.length) return [];
  const out: BreadcrumbSegment[] = [];
  let acc = "";
  for (let i = 0; i < parts.length; i++) {
    acc = acc ? `${acc}/${parts[i]}` : parts[i];
    out.push({
      label: parts[i],
      relPath: acc,
      isFile: i === parts.length - 1,
    });
  }
  return out;
}

export function renderBreadcrumbs(
  filePath: string | null | undefined,
  rootPath: string | null | undefined,
  onSelectFolder?: (relPath: string) => void,
) {
  const bar = document.getElementById("breadcrumbs");
  if (!bar) return;
  const segs = buildBreadcrumbSegments(filePath, rootPath);
  if (!segs.length) {
    bar.hidden = true;
    bar.innerHTML = "";
    return;
  }
  bar.hidden = false;
  bar.innerHTML = "";

  const trail = h("div", "bc-trail");
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (i > 0) trail.append(h("span", "bc-sep", "›"));
    const btn = h("button", `bc-item${seg.isFile ? " bc-file" : ""}`, seg.label);
    btn.type = "button";
    btn.title = seg.isFile ? t("Copiar ruta relativa ({path})", { path: seg.relPath }) : seg.relPath;
    btn.onclick = () => {
      if (seg.isFile) {
        void navigator.clipboard?.writeText(seg.relPath).then(() => {
          setStatus(t("Ruta copiada: {path}", { path: seg.relPath }), 2500);
        });
      } else {
        onSelectFolder?.(seg.relPath);
      }
    };
    trail.append(btn);
  }
  bar.append(trail);
}
