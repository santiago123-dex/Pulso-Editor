/** Catálogo de extensiones oficiales integradas en Pulso Editor (0 descargas, activables en 1 clic). */
import { readJsonStorage, writeJsonStorage } from "./core/storage";
import { t } from "./i18n";
import type { Theme } from "./themes";

export interface BuiltinSnippet {
  prefix: string;
  label: string;
  body: string;
  description: string;
}

export type BuiltinFeatureKind =
  "snippets" | "themes" | "todo-highlighter" | "color-preview" | "env-shield" | "git-blame-lens" | "http-runner";

export interface BuiltinOption {
  key: string;
  label: () => string;
  type: "boolean" | "text";
  defaultValue: boolean | string;
  placeholder?: string;
}

export interface BuiltinExtension {
  id: string;
  name: () => string;
  version: string;
  category: () => string;
  description: () => string;
  summary: () => string;
  defaultEnabled: boolean;
  kind: BuiltinFeatureKind;
  languages?: string[];
  snippets?: BuiltinSnippet[];
  themes?: Record<string, Theme>;
  options?: BuiltinOption[];
}

const STORAGE_KEY = "pulso.builtinExtensions";
const OPTIONS_KEY = "pulso.builtinExtOptions";

export const EXTRA_THEMES: Record<string, Theme> = {
  "catppuccin-mocha": {
    label: "Catppuccin Mocha",
    base: "vs-dark",
    bg: "#11111b",
    editor: "#1e1e2e",
    sidebar: "#181825",
    activity: "#11111b",
    border: "#313244",
    hover: "#292a3d",
    selected: "#363852",
    fg: "#cdd6f4",
    muted: "#7f849c",
    accent: "#cba6f7",
    syntax: {
      comment: "6c7086",
      keyword: "cba6f7",
      string: "a6e3a1",
      number: "fab387",
      type: "f9e2af",
      fn: "89b4fa",
      variable: "cdd6f4",
      tag: "f38ba8",
      attr: "f9e2af",
      constant: "fab387",
      operator: "89dceb",
      regexp: "f5c2e7",
    },
  },
  "rose-pine": {
    label: "Rosé Pine",
    base: "vs-dark",
    bg: "#13111f",
    editor: "#191724",
    sidebar: "#1f1d2e",
    activity: "#13111f",
    border: "#2e2b42",
    hover: "#26233a",
    selected: "#312e4a",
    fg: "#e0def4",
    muted: "#908caa",
    accent: "#c4a7e7",
    syntax: {
      comment: "6e6a86",
      keyword: "31748f",
      string: "f6c177",
      number: "ebbcba",
      type: "9ccfd8",
      fn: "eb6f92",
      variable: "e0def4",
      tag: "eb6f92",
      attr: "c4a7e7",
      constant: "ebbcba",
      operator: "908caa",
      regexp: "9ccfd8",
    },
  },
  "gruvbox-dark": {
    label: "Gruvbox Dark",
    base: "vs-dark",
    bg: "#1d2021",
    editor: "#282828",
    sidebar: "#232323",
    activity: "#1d2021",
    border: "#3c3836",
    hover: "#32302f",
    selected: "#45403d",
    fg: "#ebdbb2",
    muted: "#a89984",
    accent: "#fabd2f",
    syntax: {
      comment: "928374",
      keyword: "fb4934",
      string: "b8bb26",
      number: "d3869b",
      type: "fabd2f",
      fn: "8ec07c",
      variable: "ebdbb2",
      tag: "fb4934",
      attr: "fabd2f",
      constant: "d3869b",
      operator: "fe8019",
      regexp: "83a598",
    },
  },
  "pulso-high-contrast": {
    label: "Pulso Alto Contraste",
    base: "vs-dark",
    bg: "#000000",
    editor: "#08080a",
    sidebar: "#0c0c0f",
    activity: "#000000",
    border: "#4a4a55",
    hover: "#1c1c24",
    selected: "#293556",
    fg: "#ffffff",
    muted: "#b8b8c6",
    accent: "#6cb6ff",
    syntax: {
      comment: "9aa4b2",
      keyword: "d2a8ff",
      string: "7ee787",
      number: "ffa657",
      type: "79c0ff",
      fn: "ffd866",
      variable: "ffffff",
      tag: "ff7b72",
      attr: "ffa657",
      constant: "ffa657",
      operator: "c9d1d9",
      regexp: "56d4dd",
    },
  },
};

export const BUILTIN_EXTENSIONS: readonly BuiltinExtension[] = [
  {
    id: "pulso.snippets-ts-react",
    name: () => t("Snippets: TypeScript y React"),
    version: "1.0.0",
    category: () => t("Fragmentos"),
    description: () => t("Atajos rápidos para componentes React, hooks, funciones asíncronas, interfaces y bloques try/catch."),
    summary: () => t("8 fragmentos · TS / TSX / JS / JSX"),
    defaultEnabled: true,
    kind: "snippets",
    languages: ["typescript", "javascript"],
    snippets: [
      {
        prefix: "rfc",
        label: "React Function Component",
        description: "Componente funcional de React con props tipadas",
        body: "interface ${1:Component}Props {\n  ${2:title}: string;\n}\n\nexport function ${1:Component}({ ${2:title} }: ${1:Component}Props) {\n  return (\n    <div>\n      ${0}\n    </div>\n  );\n}",
      },
      {
        prefix: "ust",
        label: "useState hook",
        description: "Hook useState de React",
        body: "const [${1:state}, set${1/(.*)/${1:/capitalize}/}] = useState(${2:null});$0",
      },
      {
        prefix: "uef",
        label: "useEffect hook",
        description: "Hook useEffect con limpieza opcional",
        body: "useEffect(() => {\n  ${1}\n  return () => {\n    ${2}\n  };\n}, [${3}]);$0",
      },
      {
        prefix: "afn",
        label: "Async function",
        description: "Función asíncrona exportada",
        body: "export async function ${1:name}(${2}): Promise<${3:void}> {\n  ${0}\n}",
      },
      {
        prefix: "iface",
        label: "TypeScript interface",
        description: "Interfaz exportada",
        body: "export interface ${1:Name} {\n  ${2:id}: ${3:string};\n}$0",
      },
      {
        prefix: "tryc",
        label: "Try / Catch block",
        description: "Bloque try/catch con manejo seguro de Error",
        body: "try {\n  ${1}\n} catch (err) {\n  const message = err instanceof Error ? err.message : String(err);\n  ${0:console.error(message);}\n}",
      },
      {
        prefix: "clg",
        label: "console.log",
        description: "Imprime un valor etiquetado en consola",
        body: 'console.log("${1:label}:", ${2:value});$0',
      },
      {
        prefix: "prom",
        label: "New Promise",
        description: "Crea una promesa tipada",
        body: "new Promise<${1:void}>((resolve, reject) => {\n  ${0}\n})",
      },
    ],
  },
  {
    id: "pulso.snippets-rust-python",
    name: () => t("Snippets: Rust y Python"),
    version: "1.0.0",
    category: () => t("Fragmentos"),
    description: () => t("Plantillas esenciales para funciones, structs, tests unitarios en Rust y clases/scripts en Python."),
    summary: () => t("8 fragmentos · Rust / Python"),
    defaultEnabled: true,
    kind: "snippets",
    languages: ["rust", "python"],
    snippets: [
      {
        prefix: "fnr",
        label: "Rust fn -> Result",
        description: "Función pública en Rust devolviendo Result",
        body: "pub fn ${1:name}(${2}) -> Result<${3:()}, String> {\n    ${0:Ok(())}\n}",
      },
      {
        prefix: "rtest",
        label: "Rust #[test]",
        description: "Prueba unitaria de Rust",
        body: "#[test]\nfn ${1:test_name}() {\n    ${0:assert!(true);}\n}",
      },
      {
        prefix: "rstruct",
        label: "Rust struct + derive",
        description: "Estructura con Debug, Clone y Serialize",
        body: "#[derive(Debug, Clone)]\npub struct ${1:Name} {\n    pub ${2:field}: ${3:String},\n}$0",
      },
      {
        prefix: "rmatch",
        label: "Rust match",
        description: "Expresión match con ramas",
        body: "match ${1:expr} {\n    ${2:Some(v)} => ${3:v},\n    ${4:None} => ${0},\n}",
      },
      {
        prefix: "pdef",
        label: "Python def",
        description: "Función en Python con tipos",
        body: 'def ${1:name}(${2:arg: str}) -> ${3:None}:\n    """${4:Descripción.}"""\n    ${0:pass}',
      },
      {
        prefix: "pcls",
        label: "Python class",
        description: "Clase Python con __init__",
        body: "class ${1:Name}:\n    def __init__(self, ${2:value: str}) -> None:\n        self.${2:value} = ${2:value}\n    $0",
      },
      {
        prefix: "ifmain",
        label: "Python __main__",
        description: "Punto de entrada de script Python",
        body: 'if __name__ == "__main__":\n    ${0:main()}',
      },
      {
        prefix: "ptry",
        label: "Python try/except",
        description: "Bloque try/except en Python",
        body: "try:\n    ${1:pass}\nexcept Exception as err:\n    ${0:print(err)}",
      },
    ],
  },
  {
    id: "pulso.snippets-web-md",
    name: () => t("Snippets: HTML, CSS y Markdown"),
    version: "1.0.0",
    category: () => t("Fragmentos"),
    description: () => t("Estructura HTML5, contenedores Flex/Grid en CSS y tablas o alertas en Markdown."),
    summary: () => t("6 fragmentos · HTML / CSS / MD"),
    defaultEnabled: true,
    kind: "snippets",
    languages: ["html", "css", "markdown"],
    snippets: [
      {
        prefix: "html5",
        label: "HTML5 boilerplate",
        description: "Documento HTML5 limpio y responsivo",
        body: '<!doctype html>\n<html lang="es">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${1:Pulso}</title>\n  </head>\n  <body>\n    ${0}\n  </body>\n</html>',
      },
      {
        prefix: "flexc",
        label: "CSS Flex Center",
        description: "Contenedor flex centrado",
        body: "display: flex;\nalign-items: center;\njustify-content: center;\ngap: ${1:8px};$0",
      },
      {
        prefix: "gridauto",
        label: "CSS Responsive Grid",
        description: "Rejilla adaptable con auto-fit",
        body: "display: grid;\ngrid-template-columns: repeat(auto-fit, minmax(${1:240px}, 1fr));\ngap: ${2:16px};$0",
      },
      {
        prefix: "mdtable",
        label: "Markdown Table",
        description: "Tabla Markdown de 3 columnas",
        body: "| ${1:Columna 1} | ${2:Columna 2} | ${3:Columna 3} |\n| --- | --- | --- |\n| ${4:Valor} | ${5:Valor} | ${0:Valor} |",
      },
      {
        prefix: "mdcode",
        label: "Markdown Code Block",
        description: "Bloque de código con lenguaje",
        body: "```${1:ts}\n${0}\n```",
      },
      {
        prefix: "mdnote",
        label: "Markdown Note Alert",
        description: "Alerta estilo GitHub [!NOTE]",
        body: "> [!${1|NOTE,TIP,IMPORTANT,WARNING|}]\n> ${0}",
      },
    ],
  },
  {
    id: "pulso.themes-extra",
    name: () => t("Pack de Temas Extra"),
    version: "1.0.0",
    category: () => t("Apariencia"),
    description: () =>
      t("Añade 4 temas curados al selector de Apariencia: Catppuccin Mocha, Rosé Pine, Gruvbox Dark y Pulso Alto Contraste."),
    summary: () => t("4 temas adicionales"),
    defaultEnabled: true,
    kind: "themes",
    themes: EXTRA_THEMES,
  },
  {
    id: "pulso.todo-highlighter",
    name: () => t("Resaltador TODO / FIXME"),
    version: "1.0.0",
    category: () => t("Editor"),
    description: () =>
      t("Destaca automáticamente etiquetas TODO, FIXME, BUG, HACK y NOTE dentro de tus comentarios en cualquier lenguaje."),
    summary: () => t("Decoraciones en vivo en el editor"),
    defaultEnabled: true,
    kind: "todo-highlighter",
    options: [
      {
        key: "extraTags",
        label: () => t("Etiquetas extra (separadas por coma)"),
        type: "text",
        defaultValue: "",
        placeholder: "PERF, REVIEW, SECURITY",
      },
    ],
  },
  {
    id: "pulso.color-preview",
    name: () => t("Vista previa de colores"),
    version: "1.0.0",
    category: () => t("Editor"),
    description: () =>
      t("Muestra muestras de color interactivas junto a códigos #hex y rgb() en CSS, HTML, TypeScript, JavaScript y JSON."),
    summary: () => t("Selector de color inline · CSS / TS / JSON"),
    defaultEnabled: true,
    kind: "color-preview",
  },
  {
    id: "pulso.env-shield",
    name: () => t("Escudo de secretos .env"),
    version: "1.0.0",
    category: () => t("Seguridad"),
    description: () => t("Difumina automáticamente los valores sensibles en archivos .env para evitar filtrarlos al compartir pantalla."),
    summary: () => t("Oculta valores en .env* · revelar al pasar el ratón"),
    defaultEnabled: false,
    kind: "env-shield",
    options: [
      {
        key: "revealOnHover",
        label: () => t("Revelar valor al pasar el ratón"),
        type: "boolean",
        defaultValue: true,
      },
    ],
  },
  {
    id: "pulso.git-blame-lens",
    name: () => t("Git Blame en línea"),
    version: "1.0.0",
    category: () => t("Git"),
    description: () => t("Muestra de forma discreta al final de la línea activa el autor y mensaje del último commit que la modificó."),
    summary: () => t("Autoría inline en la línea del cursor"),
    defaultEnabled: false,
    kind: "git-blame-lens",
  },
  {
    id: "pulso.http-runner",
    name: () => t("Cliente HTTP / REST"),
    version: "1.0.0",
    category: () => t("Integraciones"),
    description: () => t("Añade acciones rápidas (Enviar petición y Copiar cURL) y snippets para archivos .http y .rest."),
    summary: () => t("CodeLens inline · archivos .http / .rest"),
    defaultEnabled: true,
    kind: "http-runner",
  },
];

export function loadBuiltinState(): Record<string, boolean> {
  const saved = readJsonStorage<Record<string, boolean>>(STORAGE_KEY, {});
  const out: Record<string, boolean> = {};
  for (const ext of BUILTIN_EXTENSIONS) {
    out[ext.id] = typeof saved[ext.id] === "boolean" ? saved[ext.id] : ext.defaultEnabled;
  }
  return out;
}

export function isBuiltinEnabled(id: string): boolean {
  return loadBuiltinState()[id] ?? false;
}

export function setBuiltinEnabled(id: string, enabled: boolean): Record<string, boolean> {
  const next = loadBuiltinState();
  next[id] = enabled;
  writeJsonStorage(STORAGE_KEY, next);
  return next;
}

export function loadBuiltinOptions(): Record<string, Record<string, boolean | string>> {
  return readJsonStorage<Record<string, Record<string, boolean | string>>>(OPTIONS_KEY, {});
}

export function getBuiltinOption<T extends boolean | string>(extId: string, key: string, fallback: T): T {
  const all = loadBuiltinOptions();
  const val = all[extId]?.[key];
  return typeof val === typeof fallback ? (val as T) : fallback;
}

export function setBuiltinOption(extId: string, key: string, value: boolean | string): void {
  const all = loadBuiltinOptions();
  all[extId] = { ...(all[extId] ?? {}), [key]: value };
  writeJsonStorage(OPTIONS_KEY, all);
}

export function filterBuiltins(query: string): BuiltinExtension[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...BUILTIN_EXTENSIONS];
  return BUILTIN_EXTENSIONS.filter(
    (b) =>
      b.name().toLowerCase().includes(q) ||
      b.id.toLowerCase().includes(q) ||
      b.description().toLowerCase().includes(q) ||
      b.category().toLowerCase().includes(q),
  );
}
