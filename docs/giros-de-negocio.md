# Giros de negocio (Arquitectura A) — qué es, dónde vive, qué falta ajustar en el sitio

Documentado 2026-12-21, a pedido explícito del usuario: "el sitio se
tiene que ajustar para estos giros". Este archivo es la referencia de
una sola fuente para cualquier sesión futura que toque landing/onboarding
relacionado con giro de negocio — evita releer `portalFac` desde cero.

## Qué es Arquitectura A

En `portalFac` (backend del producto), el panel `/admin` → "Registrar
venta" cambia de comportamiento según el **giro de negocio** del tenant
(`control_tenants.tenants.modo_venta`, columna `ENUM`). Un mismo modal
adapta etiquetas, campos y validaciones sin tener un formulario distinto
por giro. Fuente real del código:
`portalFac/frontend/admin.js` → `aplicarVisibilidadInventarioEnVentas()`
(buscar `tenantModoVenta`).

**Enum real, 7 valores** (`portalFac`, `control/scripts/ensureSchema.js` +
`control/utils/tenantIntake.js`):

```
'producto', 'servicio', 'farmacia', 'abarrotes', 'eventos', 'salon', 'bebidas'
```

`producto` es el **default implícito** — nunca se ofrece como opción al
visitante, es lo que recibe cualquier tenant que no eligió un giro
especial ("No estoy seguro / Decidir después").

## Las 6 opciones + comportamiento real por giro

| Giro (valor enum) | Etiqueta en este sitio (`OnboardingModal.tsx`) | Qué cambia en "Registrar venta" (portalFac) |
|---|---|---|
| `servicio` | "Servicio base" | Captura manual forzada (nunca busca inventario); chips de **duración**; relabel "Producto"→"Servicio" en título/placeholder/botón |
| `farmacia` | "Farmacia" | Conserva buscador de inventario; aviso automático "Requiere receta médica" por línea; caja de **cédula profesional** (texto o foto), obligatoria solo si alguna línea la requiere |
| `abarrotes` | "Abarrotes" | Conserva buscador de inventario; unidad relabeleada si el producto es por peso; campo **efectivo recibido / cambio**, solo visible si el pago es en efectivo |
| `eventos` | "Organizador de eventos" | Captura manual forzada; chips de **paquete/servicio**; fecha del evento + invitados estimados; toggle **pago completo vs. anticipo** (oculta el campo genérico "Estado de pago") |
| `salon` | "Salón de belleza" | Igual que `servicio` (manual + duración) + campo **"Atendido por"** (colaborador, con alta inline); buscador de inventario reaparece bajo demanda ("+ Agregar producto de retail") solo si Inventarios está activo |
| `bebidas` | "Vendedor de bebidas" | Conserva buscador de inventario; campo libre **variante** (presentación/sabor) por línea |
| `producto` (default, sin chip propio) | — (nunca aparece como opción, es "Decidir después") | Sin cambios — comportamiento genérico de siempre |

Las 3 columnas no coinciden palabra por palabra entre repos a propósito
(el valor del enum es el contrato real, la etiqueta visible es copy de
cada superficie) — ver la sección de discrepancias abajo antes de asumir
que un texto nuevo debe calcar el otro repo literal.

## Dónde vive el concepto HOY en `clarvo-Site`

1. **`src/components/onboarding/OnboardingModal.tsx`** — el wizard de
   compra ya captura el giro en el **paso 3 de 6** (`PasoGiro`,
   constante `GIROS_NEGOCIO` línea ~38). Mismos 6 valores que el enum de
   `portalFac`, duplicados a propósito (repos separados, sin build step
   compartido — mismo criterio que `PLANES_PUBLICOS`). El valor viaja
   como `giroNegocio` hasta el borrador de onboarding
   (`onboardingApi.ts`), y el backend lo traduce a `modo_venta` del
   tenant al activarlo.
2. **`market.md`** (raíz del repo) — ítem 17 del catálogo de beneficios
   ("Clarvo se ve diferente según tu giro, no como un molde genérico") +
   una de las taglines de marketing ("Farmacia, salón, eventos,
   abarrotes o servicios: un Clarvo distinto para cada giro, configurado
   solo."). Es **copy ya escrito y sincronizado** con `portalFac/DOCS/market.md`
   — no es una sección visual del sitio, es el documento de mensajes de
   referencia para quien redacte cualquier sección nueva.

**No confundir con otro campo que también se llama "giro"**: el
formulario de leads de masterclass (`src/lib/leadForm.ts`,
`src/components/masterclass/Hero.astro`, campo "Giro del negocio") es un
**texto libre sin relación** con el enum de 6 valores — captura de leads
genérica, no toca `modo_venta` ni el wizard de onboarding. No reusar ese
campo como si fuera el selector de Arquitectura A.

## Qué falta ajustar en el sitio (gap real, no implementado todavía)

El wizard de compra y el mensaje de marketing ya existen — lo que **no**
existe todavía en este repo es una superficie visual en la landing que
muestre el producto adaptándose por giro (la prueba visual del beneficio
17). Específicamente, a la fecha de este documento:

- **Sin sección/página dedicada en la landing** que muestre capturas o
  mockups de "Registrar venta" cambiando de farmacia a salón a eventos,
  etc. — `docs/product-screen-inventory.md` (este mismo repo) no incluye
  ninguna captura de Ventas ni de ningún estado por giro; solo cubre
  Resumen financiero y Cuentas por cobrar.
- **Sin componente reusable tipo `SectorAdaptacionDemo`** — no hay nada
  en `src/components/` hoy que reciba "giro" como prop/variant para
  renderizar un mock del modal adaptado (el patrón ya existe para el
  dashboard: `src/components/dashboard/DashboardScreen.tsx` +
  `src/data/dashboardDemo.ts`, mismo criterio aplicable aquí).
- **El selector del wizard (`PasoGiro`) es funcional pero no visual**:
  son 6 botones de texto con ejemplos (`ejemplos` string), sin ninguna
  vista previa de cómo se ve el formulario resultante — un visitante
  elige "Farmacia" a ciegas, sin ver que eso activa la caja de cédula
  profesional.

Una referencia visual completa de las 7 vistas reales (con los campos y
copy exactos de `portalFac/frontend/admin.js`) ya existe como Artifact
de trabajo (sesión 2026-12-21, "Registrar venta por giro — Arquitectura
A") — útil como insumo de diseño al construir la sección/componente que
falta aquí, pero no es parte de este repo ni de este commit.

## Siguiente paso sugerido (no implementado, requiere confirmación)

Si se decide construir la sección visual: replicar el patrón ya probado
en Segmento 3 de `DashboardDemoSection` —
`src/data/<algo>.ts` (contenido por giro, con fuente citada) +
`src/components/<algo>/<Algo>Screen.tsx` (presentación) — nunca hardcodear
copy directo en el `.astro` de la landing. Confirmar con el usuario el
alcance exacto (¿las 6 opciones completas, o solo 2-3 destacadas en el
hero?) antes de implementar — ver protocolo `addv-web-app` (propuesta
visual antes/después + confirmación explícita antes de tocar código).
