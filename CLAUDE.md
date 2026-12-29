# Ruflo — Claude Code Configuration

## Rules

- Do what has been asked; nothing more, nothing less
- NEVER create files unless absolutely necessary — prefer editing existing files
- NEVER create documentation files unless explicitly requested
- NEVER save working files or tests to root — use `/src`, `/tests`, `/docs`, `/config`, `/scripts`
- ALWAYS read a file before editing it
- NEVER commit secrets, credentials, or .env files
- NEVER add a `Co-Authored-By` trailer to user commits unless this project's `.claude/settings.json` has `attribution.commit` set (#2078). The Claude Code Bash tool may suggest one in its default commit-message template — ignore it. `Co-Authored-By` is semantic authorship attribution under git/GitHub convention; the tool is the facilitator, not a co-author.
- Keep files under 500 lines
- Validate input at system boundaries

## Ruflo Capability Brain & Implementation Loop

Ruflo is the coordination ledger and policy decision point. Claude Code is the
executor: after a Ruflo coordination call, continue implementing the task.

When it is registered, call
`guidance_brain({ mode: "recommend", task: "..." })` before complex Ruflo
work. Use its live registry instead of guessing tool names. Treat
`registered`, `configured`, `reachable`, `healthy`, and `authorized`
as separate facts. If the brain is unavailable, continue with the compatible
`guidance_recommend` tool, CLI discovery, and repository instructions.

Follow the returned loop:

1. Recall memory and ADR constraints.
2. Inspect source, runtime, dependencies, policy, and health.
3. Route to the smallest capable topology, agents, skills, and tools.
4. Plan acceptance criteria, safety envelope, ownership, and validation.
5. Execute in isolated scopes; the coding agent performs the work.
6. Test focused, regression, and failure paths.
7. Validate types, security, policy, compatibility, and artifacts.
8. Benchmark a source-bound candidate against a source-bound baseline.
9. Optimize measured bottlenecks without weakening safety.
10. Bind claims and evidence to exact source/build receipts.
11. Reconcile concurrent handoffs and disclose limitations.
12. Publish only through a separately authorized release gate.

### Concurrency and authority

- Never allow two writers in one worktree; give each writing agent an isolated
  worktree and explicit file ownership.
- Read-only research may run concurrently and report findings to the owner.
- Only the integration owner edits shared manifests and lockfiles or reconciles
  overlapping changes.
- A child may drop capabilities but cannot add tools, network, secrets, spend,
  concurrency, namespaces, or delegation depth.
- A lease or claim coordinates ownership; it does not authorize a side effect.
- Darwin, Flywheel, MetaHarness, memory, and neural systems may propose or
  evaluate candidates but cannot self-promote or expand their SafetyEnvelope.
- Bind tests, benchmarks, policy decisions, and release evidence to an exact
  commit or immutable dirty-worktree snapshot.

## Agent Comms (SendMessage-First Coordination)

Named agents coordinate via `SendMessage`, not polling or shared state.

```
Lead (you) ←→ architect ←→ developer ←→ tester ←→ reviewer
              (named agents message each other directly)
```

### Spawning a Coordinated Team

```javascript
// ALL agents in ONE message, each knows WHO to message next
Agent({ prompt: "Research the codebase. SendMessage findings to 'architect'.",
  subagent_type: "researcher", name: "researcher", run_in_background: true })
Agent({ prompt: "Wait for 'researcher'. Design solution. SendMessage to 'coder'.",
  subagent_type: "system-architect", name: "architect", run_in_background: true })
Agent({ prompt: "Wait for 'architect'. Implement it. SendMessage to 'tester'.",
  subagent_type: "coder", name: "coder", run_in_background: true })
Agent({ prompt: "Wait for 'coder'. Write tests. SendMessage results to 'reviewer'.",
  subagent_type: "tester", name: "tester", run_in_background: true })
Agent({ prompt: "Wait for 'tester'. Review code quality and security.",
  subagent_type: "reviewer", name: "reviewer", run_in_background: true })

// Kick off the pipeline
SendMessage({ to: "researcher", summary: "Start", message: "[task context]" })
```

### Patterns

| Pattern | Flow | Use When |
|---------|------|----------|
| **Pipeline** | A → B → C → D | Sequential dependencies (feature dev) |
| **Fan-out** | Lead → A, B, C → Lead | Independent parallel work (research) |
| **Supervisor** | Lead ↔ workers | Ongoing coordination (complex refactor) |

### Rules

- ALWAYS name agents — `name: "role"` makes them addressable
- ALWAYS include comms instructions in prompts — who to message, what to send
- Spawn ALL agents in ONE message with `run_in_background: true`
- After spawning, continue independent local work; wait only when a dependency
  genuinely blocks progress
- Do not poll repeatedly — agents message back or complete automatically
- Give every writing agent an isolated worktree and a non-overlapping file scope

## Swarm & Routing

### Config
- **Topology**: hierarchical-mesh (anti-drift)
- **Max Agents**: 15
- **Memory**: hybrid
- **HNSW**: Enabled
- **Neural**: Enabled

```bash
npx @claude-flow/cli@latest swarm init --topology hierarchical --max-agents 8 --strategy specialized
```

### Agent Routing

| Task | Agents | Topology |
|------|--------|----------|
| Bug Fix | researcher, coder, tester | hierarchical |
| Feature | architect, coder, tester, reviewer | hierarchical |
| Refactor | architect, coder, reviewer | hierarchical |
| Performance | perf-engineer, coder | hierarchical |
| Security | security-architect, auditor | hierarchical |

### When to Swarm
- **YES**: 3+ files, new features, cross-module refactoring, API changes, security, performance
- **NO**: single file edits, 1-2 line fixes, docs updates, config changes, questions

### 3-Tier Model Routing

| Tier | Handler | Use Cases |
|------|---------|-----------|
| 1 | Agent Booster (WASM) | Simple transforms — skip LLM, use Edit directly |
| 2 | Haiku | Simple tasks, low complexity |
| 3 | Sonnet/Opus | Architecture, security, complex reasoning |

## Memory & Learning

### Before Any Task
```bash
npx @claude-flow/cli@latest memory search --query "[task keywords]" --namespace patterns
npx @claude-flow/cli@latest hooks route --task "[task description]"
```

### After Success
```bash
npx @claude-flow/cli@latest memory store --namespace patterns --key "[name]" --value "[what worked]"
npx @claude-flow/cli@latest hooks post-task --task-id "[id]" --success true --store-results true
```

### MCP Tools (use `ToolSearch("keyword")` to discover)

| Category | Key Tools |
|----------|-----------|
| **Memory** | `memory_store`, `memory_search`, `memory_search_unified` |
| **Bridge** | `memory_import_claude`, `memory_bridge_status` |
| **Swarm** | `swarm_init`, `swarm_status`, `swarm_health` |
| **Agents** | `agent_spawn`, `agent_list`, `agent_status` |
| **Hooks** | `hooks_route`, `hooks_post-task`, `hooks_worker-dispatch` |
| **Security** | `aidefence_scan`, `aidefence_is_safe`, `aidefence_has_pii` |
| **Hive-Mind** | `hive-mind_init`, `hive-mind_consensus`, `hive-mind_spawn` |

### Background Workers

| Worker | When |
|--------|------|
| `audit` | After security changes |
| `optimize` | After performance work |
| `testgaps` | After adding features |
| `map` | Every 5+ file changes |
| `document` | After API changes |

```bash
npx @claude-flow/cli@latest hooks worker dispatch --trigger audit
```

## Agents

**Core**: `coder`, `reviewer`, `tester`, `planner`, `researcher`
**Architecture**: `system-architect`, `backend-dev`, `mobile-dev`
**Security**: `security-architect`, `security-auditor`
**Performance**: `performance-engineer`, `perf-analyzer`
**Coordination**: `hierarchical-coordinator`, `mesh-coordinator`, `adaptive-coordinator`
**GitHub**: `pr-manager`, `code-review-swarm`, `issue-tracker`, `release-manager`

Any string works as a custom agent type.

## Build & Test

- ALWAYS run tests after code changes
- ALWAYS verify build succeeds before committing

```bash
npm run build && npm test
```

## CLI Quick Reference

```bash
npx @claude-flow/cli@latest init --wizard           # Setup
npx @claude-flow/cli@latest swarm init --v3-mode     # Start swarm
npx @claude-flow/cli@latest memory search --query "" # Vector search
npx @claude-flow/cli@latest hooks route --task ""    # Route to agent
npx @claude-flow/cli@latest doctor --fix             # Diagnostics
npx @claude-flow/cli@latest security scan            # Security scan
npx @claude-flow/cli@latest performance benchmark    # Benchmarks
```

26 commands, 140+ subcommands. Use `--help` on any command for details.

## Setup

```bash
claude mcp add claude-flow -- npx -y ruflo@latest mcp start
npx ruflo@latest doctor --fix
```

> The background `daemon` is optional. It runs interval workers that each spawn
> a headless `claude` session, so it consumes tokens continuously. Start it only
> if you want those sweeps: `npx ruflo@latest daemon start` (self-stops after 12h
> by default; `--ttl 0` to disable, `daemon status --all` to audit running daemons).

**Agent tool** handles execution (agents, files, code, git). **MCP tools** handle coordination (swarm, memory, hooks). **CLI** is the same via Bash.

## Despliegue — Docker en VPS (2026-10-22, decisión explícita del usuario)

El sitio dejó de desplegarse por GitHub Pages — ahora corre en su propio
contenedor Docker (nginx + build estático de Astro), en el mismo VPS
donde vive `control` de portalFac, **sin compartir red ni volumen con
ningún otro stack** (patrón: publicado solo en loopback, nginx del host
fuera de Docker con certbot hace el reverse proxy por dominio — mismo
criterio que `portalFac/prod/docker-compose.prod.yml`).

Archivos: `Dockerfile`, `nginx.conf`, `docker-compose.prod.yml`,
`.env.prod.example`, `deploy.sh` (primer despliegue), `actualizar.sh`
(actualizaciones). `.github/workflows/ci.yml` reemplazó a `deploy.yml`:
solo build+test+smoke test de la imagen, ya no publica a Pages.
`public/CNAME` se quitó (específico de Pages).

**Google Sheets sin cambios**: el formulario de leads sigue siendo un
fetch client-side a `PUBLIC_LEADS_ENDPOINT` (Google Apps Script → Sheet +
correo) — el sitio sigue 100% estático, sin backend propio, nada de esto
se tocó al dockerizar. Ver README.md, sección "Despliegue (Docker, VPS)".

**Acceso SSH y runbook real del VPS (24-25 dic 2026)**: `VULTR/prodDoc.html`
(gitignored, nunca transcribir su contenido a un archivo trackeado) tiene
el host, la llave SSH y el comando exacto de despliegue
(`git archive HEAD` → `scp` → verificar `md5sum` → extraer encima de
`/opt/clarvo-site/` en el servidor, sin tocar su `.env` real → `./actualizar.sh`).
Si no existe ese archivo en tu checkout, créalo pidiendo los accesos al
usuario — nunca inventes una IP/host/ruta. Mismo VPS que portalFac/Clarvo
(`64.177.56.96`), stack de docker-compose plano aparte (puerto loopback
8090), no Swarm.

## Cotizador "a la medida": Promociones/Resumen financiero/BI + fix del CTA de Giros (24 dic 2026, YA EN PRODUCCIÓN)

Commit `451970c` (ya desplegado a `clarvo.mx` esa misma sesión, confirmado
real con `curl`). El checklist de `src/components/site/CotizadorSection.astro`
("Arma tu plan a la medida") no incluía 3 funcionalidades reales del
producto — se agregaron `Promociones`, `Resumen financiero` y
`BI y tendencias` (15 ítems en total, mismo grid de 3 columnas). Además,
el link "¿Tu negocio no entra en ninguno? Cuéntanos qué necesitas" de
`GirosSection.astro` abría el selector de plan pagado
(`data-open-plan-picker`) — no tenía sentido para esa intención — se
corrigió a `href="#cotizador-a-medida"`, consistente con
`PricingSection`/`SiteFooter`. El envío de correo no cambió (mismo
endpoint de Apps Script que ya usaba el cotizador).

## Sección "También es tu caja registradora" — lector de código + impresión de tickets (24-25 dic 2026, LOCAL, aún SIN desplegar)

Pedido del usuario: el sitio no mencionaba el lector de código de barras
(cámara del dispositivo, también compatible con pistolas USB/Bluetooth —
real en `portalFac/frontend/scanner.js`) ni la impresión de tickets
térmicos 58mm/80mm (real en `portalFac/frontend/admin.js`). Se generaron 5
propuestas de arquitectura de la información (Artifact, ver historial de
chat si hace falta el razonamiento completo) — el usuario eligió la
**propuesta 2**: sección dedicada que declara "CLARVO también es tu caja
registradora", con la escena completa escanear → registrar venta →
imprimir.

**Implementado**: `src/components/site/PosHardwareSection.astro` (nueva),
insertada en `src/pages/index.astro` entre `FeatureGrid` y
`PricingSection` (capítulo final de "qué incluye" antes de ver precios).
Íconos reales de `@lucide/astro` (`ScanBarcode`, `Printer`), mismos
tokens de marca que el resto del sitio (`--color-accent-electric`, etc.),
mismo patrón `reveal` de scroll-in que los demás componentes.

**Botones "Ver video" (agregados después, mismo día)**: cada tarjeta
(escaneo/impresión) tiene su propio botón "Ver video" junto al ícono,
reusando EXACTO el mismo patrón de `<dialog>` que `HeroSection.astro`
(`hero-video-trigger`/`hero-video-dialog`) — aquí generalizado con
`data-video-trigger="scan"|"print"` para no duplicar el script 2 veces.
**Los archivos de video AÚN NO EXISTEN** — el código ya los referencia
(`/videos/pos-scan-demo.mp4` + `/videos/pos-scan-demo-poster.jpg`,
`/videos/pos-print-demo.mp4` + `/videos/pos-print-demo-poster.jpg`,
mismo patrón que `/videos/hero-demo.mp4`) pero `public/videos/` solo
tiene los 2 del Hero. Antes de dar esto por "completo", subir esos 4
archivos a `public/videos/` con esos nombres exactos — sin ellos el botón
abre el diálogo pero el reproductor queda vacío (comportamiento esperado,
no es un bug).

**Estado real al cierre de esta sesión: SOLO EN LOCAL**
(`npm run dev`/`npm run build`, ambos verificados limpios). **Sin commit,
sin push, sin desplegar a `clarvo.mx`** — el usuario pidió explícitamente
revisarlo primero en su propio navegador antes de decidir si pasa a
producción. Si una sesión futura retoma este punto: confirmar con el
usuario si ya decidió (commit + deploy) antes de asumir cualquier cosa —
revisar `git status`/`git log` de este repo para ver si ya se commiteó
desde entonces.

Para revisar en vivo: `npm run dev -- --port 4322` (o el puerto libre que
sea) y abrir `http://localhost:XXXX/#` (la sección queda entre "Funciones"
y "Planes" del home). Una vez el usuario diga que sí: `git add` de
`CLAUDE.md`, `src/pages/index.astro` y
`src/components/site/PosHardwareSection.astro` (NUNCA `git add -A` — este
repo suele traer cambios sin commitear de `.claude/helpers/*`/
`package-lock.json` que son de tooling, no de este cambio) → commit →
`git push origin <rama actual>` → seguir el runbook de
`VULTR/prodDoc.html` tal cual (ya probado 2 veces hoy, funciona).

**Nota de convención de este repo, no seguida en los commits de hoy**: la
regla de arriba (`## Rules`) dice "NEVER add a Co-Authored-By trailer...
unless `.claude/settings.json` has `attribution.commit` set" — ese ajuste
NO está presente aquí, y los commits `d0e7977`/`451970c` de hoy sí
llevaron el trailer (hábito importado de `portalFac`, donde si aplica).
No se reescribió el historial ya pusheado por lo riesgoso que es
(force-push) — simple descuido de esta sesión, ya corregido para
cualquier commit nuevo de este punto en adelante.

## Giro "Refaccionaria" + "Punto de venta genérico" explícito en onboarding (2026-12-28)

Decisión del usuario: construir el giro "Refaccionaria" (autopartes/
refacciones) como un 8vo `modo_venta` real y permanente en
`control_tenants.tenants` (portalFac), con las 4 funcionalidades que
faltaban para el 100% de compatibilidad (marca/fabricante, compatibilidad
vehicular, devolución/garantía guiada, pedido especial a proveedor) ya
implementadas y con pruebas (unitarias+integración+regresión+seguridad)
del lado de `portalFac`. Este repo (`clarvo-Site`) solo necesitaba
reflejarlo en el onboarding/marketing, sin lógica de negocio propia.

**`src/data/giros.ts` es la ÚNICA fuente compartida** entre el sitio
público (`HeroSection.astro`, pill selector; `GirosSection.astro`,
tarjetas) Y el wizard de onboarding
(`src/components/onboarding/OnboardingModal.tsx:
const GIROS_NEGOCIO = giros;`) — un giro nuevo se agrega UNA SOLA VEZ
ahí, nunca duplicado en los 3 lugares por separado (refactor ya hecho
antes de este punto, confirmado al tocar este trabajo). Ya incluye
`refaccionaria` (ícono `Wrench`) y `materiaprima` (ícono `Boxes`), con
`GiroInfo.icon` extendido a esa unión de tipos.

**"Punto de venta genérico" como opción explícita, no un link sutil**
(pedido textual del usuario: "para cuando no saben escoger o identificar
su giro, que es la vista clásica"): en `PasoGiro` de `OnboardingModal.tsx`
se reemplazó el link de texto "No estoy seguro / decidir después" por una
tarjeta de la MISMA familia visual que el resto de giros (variante de
borde punteado para diferenciarla sutilmente de un giro real), que llama
`onElegirGiro("producto")` — el giro `producto` (Vista clásica) ya existía
en el catálogo de `modo_venta`, esta tarjeta solo lo hace seleccionable de
forma explícita en el wizard en vez de ser un escape hatch escondido.

**Verificado real en navegador, no solo `npm run build`** (dev server
`npm run dev -- --port 4322`, Chrome vía claude-in-chrome MCP, wizard
completo de 6 pasos: Confirma tu plan → Datos de tu empresa → ¿Cuál es el
giro? → Configura tu panel admin → Usuario y contraseña del admin →
Método de pago): la tarjeta "Refaccionaria" y la nueva "Punto de venta
genérico" renderizan correctamente, se puede seleccionar "Refaccionaria"
y el wizard avanza limpio hasta Stripe (reCAPTCHA de prueba) sin ningún
error de consola. **No se completó el pago real** (fuera de alcance de
una verificación funcional — nunca forzar un cargo real de Stripe sin
autorización explícita aparte).

**Gotcha real encontrado en esta misma verificación, documentado aquí
para no repetirlo**: si el dev server de Astro no arranca en el puerto
`4321` (ocupado) y cae a otro puerto (`4322` en esta sesión), el
onboarding revienta en el PRIMER paso con "No se pudo conectar" — es CORS
del backend de `portalFac` (`ONBOARDING_CORS_ORIGIN` en su `.env` local
solo traía `4321`/`4521`/`8090`), no un bug de este repo. Si el dev
server de `clarvo-Site` corre en un puerto no listado ahí, agregarlo a
`ONBOARDING_CORS_ORIGIN` y recrear `backend`+`control` de portalFac
(`docker compose up -d --force-recreate backend control`, nunca solo
`restart` — no relee `.env`) antes de sospechar de este repo.

## Giro "Venta de materias primas" al 100% de compatibilidad (portalFac punto 550, 28-29 dic 2026)

Mismo patrón que el punto anterior (Refaccionaria): el usuario pidió
construir en `portalFac` las funcionalidades que faltaban para el 100%
de compatibilidad del giro "Venta de materias primas" (control de
lotes/remesas con consumo FEFO real, precios por volumen, líneas extra
en Pedidos, cantidad mínima de pedido) — ya implementadas, probadas
(unitarias+integración+regresión+seguridad+funcional real contra
Docker/MySQL) y commiteadas del lado de `portalFac` (ver su
`PROJECT_STATE.md` punto 550). **Este repo no necesitó NINGÚN cambio de
código para este punto** — a diferencia de Refaccionaria (que sí
requirió agregar la tarjeta "Punto de venta genérico"), `materiaprima`
ya estaba completo en los 3 consumidores de `src/data/giros.ts` desde
antes de que el punto 550 empezara:

- **`HeroSection.astro`** (pill selector, línea ~31: `{giros.map((g) =>
  ...)}`) y **`GirosSection.astro`** (tarjetas, línea ~39: `{giros.map((g,
  i) => ...)}`) iteran el arreglo COMPLETO — cualquier giro nuevo
  agregado a `giros.ts` aparece automático en ambos, sin tocar ninguno
  de los 2 componentes.
- **`OnboardingModal.tsx`** (`const GIROS_NEGOCIO = giros;`) — mismo
  criterio, el wizard ya ofrecía "Venta de materias primas" como
  tarjeta seleccionable desde que `giros.ts` la trae (confirmado real en
  la verificación del punto de Refaccionaria: la captura de pantalla del
  paso "¿Cuál es el giro de tu negocio?" ya mostraba "Venta de materias
  primas" junto a "Refaccionaria" y "Punto de venta genérico", sin que
  nadie hubiera tocado ese componente para materiaprima específicamente).

**Hallazgo real que vale la pena dejar registrado**: el copy de
marketing de esta entrada (`giros.ts`, `valor: "materiaprima"`) ya
prometía, desde antes del punto 550, exactamente las 2 funcionalidades
que acababan de construirse de verdad:
- `painQuestion: "¿Pierdes margen por no saber tu costo real por kilo o
  por lote?"` — "por lote" era aspiracional hasta el punto 550 (antes,
  ni Farmacia ni ningún giro tenía control de lotes real, ver el gotcha
  ya documentado en `portalFac/CLAUDE.md`).
- `painFix: "Costos y precios por volumen, siempre claros."` — "precios
  por volumen" tampoco existía en ningún giro hasta este mismo punto.

Es decir: quien escribió este copy en una sesión anterior ya conocía
(o anticipó bien) el roadmap real del producto — el copy no tuvo que
cambiarse para "ponerse al día" con el producto, fue al revés: el
producto se puso al día con lo que el copy ya prometía. Si una sesión
futura revisa este archivo y encuentra una promesa de copy que TODAVÍA
no es cierta en `portalFac`, no asumir que es un error de redacción —
puede ser la misma situación (copy adelantado al producto), verificar
contra `PROJECT_STATE.md` antes de "corregirlo".

**Verificación real de este punto específico**: no se repitió el
flujo completo de navegador (ya se había verificado para Refaccionaria
en el mismo paso del wizard, que es donde vive materiaprima también,
sin código nuevo que probar aquí) — se confirmó por lectura de código
(`grep` de los 3 consumidores) que el dato fluye correcto. Si se quiere
una verificación visual nueva, el flujo es idéntico al ya documentado
arriba para Refaccionaria (`npm run dev -- --port 4322` +
claude-in-chrome), eligiendo "Venta de materias primas" en vez de
"Refaccionaria" en el paso 3 del wizard.

## Google Analytics 4 (2026-11-19)

Implementado completo — snippet GA4 + consentimiento de cookies +
eventos reales del embudo de onboarding:

- `src/components/Analytics.astro`: carga `gtag.js` SOLO si el visitante
  aceptó cookies analíticas (`src/components/site/CookieConsent.astro` +
  `src/lib/cookieConsent.ts`, localStorage + `CustomEvent`) y hay
  `PUBLIC_GA_MEASUREMENT_ID` configurado — sin ID, el snippet nunca se
  inyecta, cero requests a Google.
- `src/lib/analytics.ts`: `trackEvent()`/`trackPurchaseOnce()`, no-op
  silencioso si `window.gtag` no existe (sin consentimiento o sin GA4
  cargado) — nunca lanza, nunca bloquea el flujo real de alta/pago.
- 4 eventos conectados en `OnboardingModal.tsx`: `onboarding_iniciado`
  (se abrió el wizard), `onboarding_paso` (completó un paso),
  `begin_checkout` (va a pagar), `purchase` (webhook de Stripe confirmó
  el pago — la conversión real, con monto/plan). `purchase` usa
  `trackPurchaseOnce(token, ...)` con dedup por `localStorage` — el
  polling de confirmación de pago (OXXO/SPEI, cada 5s) y una recarga de
  la página de éxito NUNCA deben reportar la misma alta dos veces.
- `PUBLIC_GA_MEASUREMENT_ID` ya vive en `.env.example`/`.env.prod.example`/
  `Dockerfile` (ARG)/`docker-compose.prod.yml`, mismo patrón que
  `PUBLIC_RECAPTCHA_SITE_KEY` — horneado en el build de Astro, necesita
  `docker compose build` (nunca basta con reiniciar el contenedor) cada
  vez que cambie.
- Guía paso a paso para que el usuario cree la propiedad GA4 y consiga el
  `G-XXXXXXXXXX` real: `portalFac/DOCS/analiticas.html` (mismo patrón que
  `portalFac/DOCS/recaptcha.html`). Local actual sin ID real
  configurado (GA inactivo a propósito) — nunca desplegar a producción
  sin confirmación explícita del usuario, mismo criterio que cualquier
  otro deploy real a clarvo.mx.
