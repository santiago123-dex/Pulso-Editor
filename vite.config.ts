import { defineConfig } from "vite";

export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    // Vigilar src-tauri (miles de archivos de compilación y carpetas temporales) mantenía a Vite al 100 % de CPU
    // y retrasaba cada solicitud del modo desarrollo, entre ellas los iconos de carpetas nuevas.
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    target: "es2022",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/monaco-editor")) return "monaco";
          if (id.includes("node_modules/@xterm")) return "xterm";
          if (id.includes("node_modules/@tauri-apps")) return "tauri";
          if (id.includes("/src/locales/en.ts")) return "locales-en";
          if (
            id.includes("/src/board.ts") ||
            id.includes("/src/prs.ts") ||
            id.includes("/src/repoChat.ts") ||
            id.includes("/src/debugView.ts") ||
            id.includes("/src/extView.ts")
          ) {
            return "panels";
          }
        },
      },
    },
  },
});
