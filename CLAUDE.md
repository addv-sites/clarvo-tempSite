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
