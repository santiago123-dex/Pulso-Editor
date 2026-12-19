# Hoja de ruta y mejoras pendientes

Estas son propuestas, no funciones ya implementadas. El orden es una recomendación y puede cambiar según el uso de Pulso. Lo necesario para publicar Pulso, con su orden, está en el [Plan para publicar](PLAN-LANZAMIENTO.md). El reparto del trabajo pendiente por frentes, para varios agentes a la vez, está en el [Plan de trabajo en paralelo](PLAN-TRABAJO-PARALELO.md).

## Prioridad 1: confianza y pruebas en Windows

1. Probar el instalador y la aplicación instalada en un Windows limpio, con y sin Node, Git y WebView2 disponibles. Ya se probó en el equipo de desarrollo, con y sin Node y Git en el `PATH` (ver [Distribución](DISTRIBUCION.md)); falta un Windows limpio, el MSI y la firma. La CSP ya está acotada (solo scripts propios, conexiones a la API de GitHub y avatares de GitHub).
2. Ampliar pruebas de recuperación y guardado ante cierres inesperados, permisos, disco lleno, archivos grandes, enlaces y operaciones simultáneas.
3. Hecho: las copias pendientes se escriben al perder el foco. Falta avisar de fallos de manera persistente y evaluar límites de almacenamiento y privacidad de las copias.
4. Hecho: un cambio de fecha con el mismo contenido ya no se trata como conflicto. Falta mostrar las diferencias al resolver un conflicto, y estudiar mecanismos que reduzcan la carrera entre comprobar y reemplazar. No prometer protección absoluta sin pruebas por plataforma.
5. Hecho: deshacer el último reemplazo masivo desde el panel de búsqueda (junto a la revisión previa, escritura atómica y comprobación de cambios). Falta reemplazar también directamente sobre documentos abiertos con cambios sin guardar.

## Prioridad 2: inteligencia de proyecto

1. Probar el cliente LSP dentro de la aplicación instalada con proyectos reales, archivos sin guardar, cambios de carpeta y reinicios del servidor.
2. Hecho: renombrado (F2), panel de problemas de los archivos abiertos, **Ir a símbolo del archivo (`Ctrl+Shift+O`)**, **Ir a símbolo del proyecto (`Ctrl+T`)**, autocompletado de rutas/archivos y ejecución inline de pruebas (CodeLens). Falta conectar acciones de código, formato y ayuda de firma mediante LSP, respetando las capacidades que anuncie cada servidor, y analizar el proyecto completo, no solo lo abierto.
3. Ya hay indicador de estado, motivo y reinicio en la barra; falta registro de salida del servidor, configuración y límites de recursos.
4. Hecho: registro de servidores por lenguaje y carpeta con 18 servidores LSP integrados (Python, Rust, Go, C/C++, Java, C#, PHP, Ruby, Kotlin, Swift, Dart, Zig, Svelte, Vue, Bash, YAML, Tailwind, TS/JS) más configuración personalizada `lspServers` en `.pulso/settings.json` y 8 gramáticas Monarch adicionales. Falta evaluar la instalación automática de servidores y detección guiada de runtimes.
5. Hecho: el servidor nativo de TypeScript 7 viene incluido y no necesita Node. Node solo hace falta en el modo compatible, para proyectos con TypeScript 5 o 6.

La prueba `test:lsp:ui` ya comprueba una compilación de desarrollo en WebView2 con un alias, hover de símbolo y error, Ctrl+clic y reapertura del archivo. Falta verificar la versión instalada con proyectos reales y otros escenarios de Windows.

## Prioridad 3: Git y flujo de trabajo

1. Hecho: vista de diferencias, comparar archivo con el portapapeles, preparar/quitar, commits, ramas, descartar, push y pull, historial (de todo el repositorio y de un archivo) y culpa en línea (ver Funciones). Falta probar push/pull contra un remoto real con autenticación.
2. Hecho: historial y culpa en línea, y pull requests (lista, detalle con diferencias, fusión, revisión, comentarios, comprobaciones y crear). Falta borrar y renombrar ramas y pruebas más amplias con repositorios reales.
3. Hecho: tablero kanban (GitHub y tablero local en vivo), columnas personalizadas, orden dentro de la columna, filtros y paginación en issues y vinculación de issues a cambios locales. Falta probar el tablero de GitHub en producción y sincronización por webhooks.
4. Hecho: panel de problemas de los archivos abiertos, formateo por LSP, formateadores externos configurables, cliente HTTP `.http`/`.rest`, depurador integrado (DAP) y ejecución de scripts de package.json. Falta analizar el proyecto completo y una vista dedicada de resultados de pruebas.

## Después

- Hecho: búsqueda que respeta `.gitignore` y ofrece filtros de inclusión configurables.
- Rendimiento: ya hay medición (`npm run perf`, ver [Rendimiento](RENDIMIENTO.md)). Falta perfilar los picos al escribir en archivos muy grandes, acotar la memoria del servidor de lenguaje y medir en compilación de producción y con proyectos reales antes de fijar metas.
- Hecho: política CSP estricta, guardián de archivos por ventana (`WorkspaceGuard`), aprobación de carpetas controlada por el backend, lista de solicitudes permitidas a GitHub y endurecimiento de `search_files` y `replace_in_file` contra enlaces simbólicos (archivos y carpetas enlazadas fuera del espacio de trabajo).
- Perfiles, accesibilidad y pruebas de uso con distintos tamaños de ventana.
- Hecho: sistema de extensiones declarativas acotado con permisos explícitos, 9 extensiones integradas e importador `.vsix` seguro con vista previa.
- Hecho: asistente de IA con Claude Code, Codex, Ollama, agente propio con más de 300 proveedores de models.dev y **Pulso Cloud** (proxy de referencia, cuotas y endpoint OpenAI-compatible en Keyring), edición rápida en línea (`Ctrl+K`), checkpoints y rollback en 1 clic, menciones inteligentes (`@diff`, `@problems`, `@terminal`, `@codebase`), «Arreglar con IA» desde Problemas y pruebas fallidas, aprobación de comandos, ganchos, memoria, MCP, búsqueda web (`web_search`) y acciones rápidas sobre selección en Monaco. Falta adjuntar issues y pull requests con un clic y flujos automatizados como issue → plan → cambios → revisión.
- Hecho: navegador nativo integrado (Tauri v2 WebView hijo con pestañas, web pública, `localhost`, pantalla completa y detección automática desde la terminal), barra lateral personalizable e importación en 1 clic desde VS Code.
- Hecho: licencia MIT, avisos de terceros, CI con Clippy estricto (`-D warnings`), guía de Auto-Updater ([AUTO-UPDATER.md](AUTO-UPDATER.md)) y un flujo que genera los instaladores en un borrador de release (ver [Distribución](DISTRIBUCION.md)). Falta firmar los instaladores, activar el servidor de actualizaciones automáticas en producción, macOS y separar el identificador de la versión de desarrollo del de la instalada.
