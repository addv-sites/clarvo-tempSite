import { useEffect, useRef, useState } from "react";
import {
  actualizarBorrador,
  activarPruebaGratis,
  pagarBorrador,
  estadoPago,
  crearBorrador,
  obtenerBorrador,
  slugDisponible,
  modoCobro,
  planesPublicos,
  OnboardingApiError,
  type Ciclo,
  type EstadoPago,
} from "../../lib/onboardingApi";
import RecaptchaWidget from "./RecaptchaWidget";
import { trackEvent, trackPurchaseOnce } from "../../lib/analytics";
import { giros } from "../../data/giros";

// Orden real del wizard (punto 429, corregido): el pago es el ÚLTIMO
// paso antes de redirigir a Stripe, nunca el segundo. El webhook de
// Stripe confirma el pago en 1-3 segundos — si "Pagar" viniera temprano
// (como antes), casi siempre llegaría ANTES de que el visitante termine
// de llenar empresa/config/credenciales, y como el aprovisionamiento
// exige esos datos completos, el intento de activación fallaría y el
// evento de Stripe quedaría marcado "ya procesado" para siempre (sin
// reintento automático posible) — confirmado real probando en local.
type Paso = "plan" | "empresa" | "giro" | "config" | "credenciales" | "pago" | "completado";
const PASOS_VALIDOS: Paso[] = ["plan", "empresa", "giro", "config", "credenciales", "pago", "completado"];

// Arquitectura A ("Registrar venta" por giro de negocio, punto en curso):
// mismos valores que el ENUM de `tenants.modo_venta`
// (control/scripts/ensureSchema.js) y MODOS_VENTA_VALIDOS
// (control/utils/tenantIntake.js) — duplicado a propósito, repos
// separados sin build step compartido, mismo criterio que PLANES_PUBLICOS
// de onboardingBorrador.js. 'producto' no aparece aquí: es el default
// implícito de "No estoy seguro / Decidir después", nunca una opción que
// el visitante elija a mano.
// "refaccionaria" y "materiaprima" (28-dic-2026): ENUM de
// portalFac/control confirmado real contra MySQL (`SELECT COLUMN_TYPE
// FROM INFORMATION_SCHEMA.COLUMNS`) — ya los acepta, commit `3e3488a`
// de portalFac (puntos 549-550), con tests dedicados de la migración.
// Seguro desplegar.
// Catálogo (etiqueta/ejemplos) viene de src/data/giros.ts — única fuente,
// compartida con el Hero y la sección "Hecho para tu giro" del sitio
// público; los `valor` nunca cambian, son contrato con el backend.
const GIROS_NEGOCIO = giros;

// Resultado ya NO lo arma convertirBorrador() en el navegador (eso ahora
// corre del lado del webhook de Stripe) — lo arma el polling de
// estado-pago cuando activado=true, a partir de la misma información que
// antes devolvía la conversión directa.
interface ResultadoActivacion {
  slug: string;
  urlAdmin: string;
  urlPortal: string | null;
}

// Solo fallback visual MIENTRAS carga el catálogo real (abajo) — nunca
// la fuente real del precio. Antes de este punto (10 nov 2026) había
// además PLAN_PRECIO_MENSUAL/PLAN_PRECIO_ANUAL hardcodeados: cambiar un
// precio en /control → Planes se reflejaba en la landing (que ya lee el
// catálogo real) pero NO aquí — el wizard seguía cobrando/mostrando el
// precio viejo para siempre. Eliminados a propósito; ver
// resolverPreciosPlanes() más abajo, la única fuente real ahora.
const PLAN_NOMBRE: Record<string, string> = {
  solicita: "CLARVO Solicita",
  controla: "CLARVO Controla",
  crece: "CLARVO Crece",
  domina: "CLARVO Domina",
};

interface InfoPlan {
  nombre: string;
  mensual: number;
  anual: number;
}

// Catálogo real de precios — igual que resolverModoCobro(), se consulta
// una sola vez por carga de página (varios clics en "Comprar" durante la
// misma visita no deben disparar varios fetches) pero SÍ se reintenta en
// el siguiente intento si falló (a diferencia del modo de cobro, no hay
// un "precio por default seguro" al que caer — un fallo real debe
// bloquear, nunca inventar un número).
let preciosPlanesCache: Promise<Record<string, InfoPlan>> | null = null;
function resolverPreciosPlanes(): Promise<Record<string, InfoPlan>> {
  if (!preciosPlanesCache) {
    preciosPlanesCache = planesPublicos()
      .then((planes) => {
        const mapa: Record<string, InfoPlan> = {};
        for (const p of planes) {
          const clave = p.nombre.replace(/^CLARVO\s+/i, "").toLowerCase();
          mapa[clave] = { nombre: p.nombre, mensual: p.precioMensual ?? 0, anual: p.precioAnual ?? 0 };
        }
        return mapa;
      })
      .catch((err) => {
        preciosPlanesCache = null;
        throw err;
      });
  }
  return preciosPlanesCache;
}

const ZONAS = ["America/Mexico_City", "America/Tijuana", "America/Monterrey", "America/Cancun"];

const STORAGE_KEY = "clarvo_onboarding_borrador";

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 48);
}

function dinero(n: number): string {
  return n.toLocaleString("es-MX");
}

interface EstadoBorrador {
  token: string | null;
  planClave: string;
  ciclo: Ciclo;
  nombreEmpresa: string;
  slug: string;
  contactoEmail: string;
  giroNegocio: string;
  nombreComercial: string;
  zonaHoraria: string;
  adminNombre: string;
  adminEmail: string;
  adminPassword: string;
  adminPassword2: string;
}

const ESTADO_INICIAL: EstadoBorrador = {
  token: null,
  planClave: "controla",
  ciclo: "mensual",
  nombreEmpresa: "",
  slug: "",
  contactoEmail: "",
  giroNegocio: "",
  nombreComercial: "",
  zonaHoraria: "America/Mexico_City",
  adminNombre: "",
  adminEmail: "",
  adminPassword: "",
  adminPassword2: "",
};

// Dos caminos de entrada al mismo wizard (decisión del usuario, punto en
// curso): los CTA genéricos ("Comienza gratis"/"Quiero mi prueba gratis",
// vía PlanPicker.astro) mandan modo:"prueba" — activación inmediata de
// 10 días, sin Stripe. Las tarjetas de plan de PricingSection.astro
// ("Comenzar con <Plan>") mandan modo:"pago" — contratación directa, el
// camino original con Stripe, intacto. Default "pago" si el evento no
// trae modo (nunca debería pasar con los 2 emisores ya actualizados,
// pero mantiene el comportamiento de siempre como fallback seguro).
type ModoFlujo = "prueba" | "pago";

// Consulta el modo de cobro UNA sola vez por carga de página (varios
// clics en "Comprar" durante la misma visita no deben disparar varios
// fetches) — fail-open a propósito: si la consulta falla, se trata como
// "producción" para nunca bloquear una venta real por un problema
// técnico ajeno al cobro (decisión explícita del negocio). Solo se
// consulta para modoFlujo==="pago" — la prueba gratis nunca toca Stripe.
let modoCobroCache: Promise<"prueba" | "produccion"> | null = null;
function resolverModoCobro(): Promise<"prueba" | "produccion"> {
  if (!modoCobroCache) {
    modoCobroCache = modoCobro().catch(() => "produccion" as const);
  }
  return modoCobroCache;
}

export default function OnboardingModal() {
  const [abierto, setAbierto] = useState(false);
  const [paso, setPaso] = useState<Paso>("plan");
  const [estado, setEstado] = useState<EstadoBorrador>(ESTADO_INICIAL);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultadoActivacion, setResultadoActivacion] = useState<ResultadoActivacion | null>(null);
  // true cuando resultadoActivacion vino de activarPrueba() (prueba de 10
  // días, sin Stripe de por medio) — false para el camino de pago directo
  // ya existente (pagarBorrador()/webhook), que se conserva intacto por si
  // se reactiva más adelante (ver nota en PasoCompletado).
  const [activacionEsPrueba, setActivacionEsPrueba] = useState(false);
  const [pagoInfo, setPagoInfo] = useState<EstadoPago | null>(null);
  const [slugEstado, setSlugEstado] = useState<"idle" | "revisando" | "disponible" | "tomado">("idle");
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null);
  const [modoFlujo, setModoFlujo] = useState<ModoFlujo>("pago");
  const [gateMantenimiento, setGateMantenimiento] = useState(false);
  const [preciosPlanes, setPreciosPlanes] = useState<Record<string, InfoPlan>>({});
  const dialogRef = useRef<HTMLDivElement>(null);
  const slugTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slugTocado = useRef(false);
  const detallePendienteRef = useRef<{ planClave: string; ciclo?: Ciclo } | null>(null);

  function abrirWizardReal(detalle: { planClave: string; ciclo?: Ciclo }) {
    slugTocado.current = false;
    setError(null);
    setSlugEstado("idle");
    setResultadoActivacion(null);
    setActivacionEsPrueba(false);
    setGateMantenimiento(false);
    setPaso("plan");
    setEstado({ ...ESTADO_INICIAL, planClave: detalle.planClave, ciclo: detalle.ciclo || "mensual" });
    setAbierto(true);
    trackEvent("onboarding_iniciado", { plan: detalle.planClave, ciclo: detalle.ciclo || "mensual" });
  }

  useEffect(() => {
    async function onAbrir(e: Event) {
      const detalle = (e as CustomEvent<{ planClave: string; ciclo?: Ciclo; modo?: ModoFlujo }>).detail;
      const modo = detalle.modo ?? "pago";
      setModoFlujo(modo);

      if (modo === "prueba") {
        // Prueba gratis de 10 días: nunca toca Stripe, así que nunca
        // consulta resolverModoCobro() ni puede caer en el gate de
        // mantenimiento de abajo (ese es solo para el camino de pago).
        abrirWizardReal(detalle);
        const precios = await resolverPreciosPlanes().catch(() => null);
        if (precios) setPreciosPlanes(precios);
        if (!precios) setError("No se pudo cargar el precio actual del plan. Cierra esto e inténtalo de nuevo.");
        return;
      }

      const [modoCobroResuelto, precios] = await Promise.all([
        resolverModoCobro(),
        resolverPreciosPlanes().catch(() => null),
      ]);
      if (precios) setPreciosPlanes(precios);
      if (modoCobroResuelto === "prueba") {
        detallePendienteRef.current = detalle;
        setGateMantenimiento(true);
        setAbierto(true);
      } else {
        abrirWizardReal(detalle);
      }
      // El precio es dato real que se le va a cobrar al visitante — un
      // fallo de red aquí no puede quedar en silencio ni caer a un
      // número inventado, a diferencia del modo de cobro (fail-open).
      if (!precios) setError("No se pudo cargar el precio actual del plan. Cierra esto e inténtalo de nuevo.");
    }
    window.addEventListener("clarvo:abrir-onboarding", onAbrir);
    return () => window.removeEventListener("clarvo:abrir-onboarding", onAbrir);
  }, []);

  // Reanuda el wizard al volver del redirect de Stripe (success_url /
  // cancel_url de control/utils/stripePagos.js: "?onboarding=<token>&paso=<paso>").
  // La página se recarga por completo al salir a checkout.stripe.com, así
  // que todo el estado de React se perdió — esto lo reconstruye leyendo el
  // borrador real desde el servidor, nunca de memoria local.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("onboarding");
    if (!token) return;
    // "completado" por default: con el pago como ÚLTIMO paso, volver de
    // Stripe ya exitoso significa que no queda NADA por llenar — solo
    // esperar el polling. success_url/cancel_url (stripePagos.js) siempre
    // mandan su propio "paso" explícito; este fallback es solo defensivo.
    const pasoResumen = (params.get("paso") as Paso) || "completado";

    (async () => {
      try {
        if (pasoResumen === "completado") {
          // Bug real encontrado al probar (punto 429): obtenerBorrador()
          // exige estado='activo' en el servidor — en cuanto el webhook de
          // Stripe convierte el borrador (1-3s, con frecuencia ANTES de
          // que esta misma página termine de cargar), ese fetch da 404 y
          // el catch de abajo se traga el error sin mostrar nada — el
          // visitante que SÍ pagó ve el sitio normal, sin éxito ni error.
          // estadoPago() es la única ruta que no exige ese estado
          // (a propósito, ver control/utils/onboardingBorrador.js) — es
          // la única fuente confiable para el caso "vengo de pagar".
          const data = await estadoPago(token);
          setPagoInfo(data);
          const guardado = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
          if (data.activado && data.resultado) {
            setResultadoActivacion(data.resultado);
            const planClaveConversion = guardado?.planClave || estado.planClave;
            resolverPreciosPlanes()
              .then((precios) => {
                const info = precios[planClaveConversion];
                trackPurchaseOnce(token, {
                  currency: "MXN",
                  value: estado.ciclo === "anual" ? info?.anual ?? 0 : info?.mensual ?? 0,
                  items: [{ item_id: planClaveConversion, item_name: info?.nombre || planClaveConversion }],
                });
              })
              .catch(() => trackPurchaseOnce(token, { currency: "MXN", value: 0 }));
          }
          setEstado((prev) => ({
            ...prev,
            token,
            planClave: guardado?.planClave || prev.planClave,
          }));
          setPaso("completado");
          setAbierto(true);
          return;
        }

        const { borrador } = await obtenerBorrador(token);
        setEstado({
          ...ESTADO_INICIAL,
          token: borrador.token,
          planClave: borrador.planClave,
          ciclo: borrador.ciclo,
          nombreEmpresa: borrador.nombreEmpresa || "",
          slug: borrador.slug || "",
          contactoEmail: borrador.contactoEmail || "",
          nombreComercial: borrador.nombreComercial || "",
          zonaHoraria: borrador.zonaHoraria || "America/Mexico_City",
          adminNombre: borrador.adminNombre || "",
          adminEmail: borrador.adminEmail || "",
        });
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: borrador.token, planClave: borrador.planClave }));
        setPaso(PASOS_VALIDOS.includes(pasoResumen) ? pasoResumen : "completado");
        setAbierto(true);
      } catch {
        // Token inválido/expirado — no hay nada que reanudar, el visitante
        // simplemente ve el sitio normal y puede empezar de cero.
      } finally {
        const url = new URL(window.location.href);
        url.searchParams.delete("onboarding");
        url.searchParams.delete("paso");
        url.searchParams.delete("session_id");
        window.history.replaceState({}, "", url.toString());
      }
    })();
  }, []);

  useEffect(() => {
    if (!abierto) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setAbierto(false);
    }
    document.addEventListener("keydown", onKeyDown);
    dialogRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [abierto]);

  // Mientras se espera confirmación de pago (sobre todo OXXO/SPEI, que
  // tardan de minutos a días) — pregunta cada 5s si el webhook de Stripe
  // ya activó la cuenta. Se detiene sola en cuanto activado=true o si el
  // componente se desmonta/cambia de paso.
  useEffect(() => {
    if (paso !== "completado" || !estado.token) return;
    let cancelado = false;
    async function verificar() {
      try {
        const data = await estadoPago(estado.token as string);
        if (cancelado) return;
        setPagoInfo(data);
        if (data.activado && data.resultado) {
          setResultadoActivacion(data.resultado);
          resolverPreciosPlanes()
            .then((precios) => {
              const info = precios[estado.planClave];
              trackPurchaseOnce(estado.token as string, {
                currency: "MXN",
                value: estado.ciclo === "anual" ? info?.anual ?? 0 : info?.mensual ?? 0,
                items: [{ item_id: estado.planClave, item_name: info?.nombre || estado.planClave }],
              });
            })
            .catch(() => trackPurchaseOnce(estado.token as string, { currency: "MXN", value: 0 }));
        }
      } catch {
        // Red intermitente — el siguiente tick reintenta, no hace falta
        // mostrar error por un fallo de polling aislado.
      }
    }
    verificar();
    const id = setInterval(() => {
      if (pagoInfo?.activado) {
        clearInterval(id);
        return;
      }
      verificar();
    }, 5000);
    return () => {
      cancelado = true;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso, estado.token]);

  if (!abierto) return null;

  const infoPlanActual = preciosPlanes[estado.planClave];
  const nombrePlanActual = infoPlanActual?.nombre || PLAN_NOMBRE[estado.planClave];
  const precio = estado.ciclo === "mensual" ? infoPlanActual?.mensual ?? 0 : infoPlanActual?.anual ?? 0;

  async function asegurarBorrador(): Promise<string> {
    if (estado.token) return estado.token;

    // Intenta reanudar un borrador previo del mismo plan guardado en este
    // navegador (localStorage) — si ya no existe o cambió de plan, crea uno
    // nuevo en vez de fallar.
    try {
      const guardado = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (guardado?.token && guardado?.planClave === estado.planClave) {
        const { borrador } = await obtenerBorrador(guardado.token);
        setEstado((prev) => ({
          ...prev,
          token: borrador.token,
          ciclo: borrador.ciclo,
          nombreEmpresa: borrador.nombreEmpresa || prev.nombreEmpresa,
          slug: borrador.slug || prev.slug,
          contactoEmail: borrador.contactoEmail || prev.contactoEmail,
          giroNegocio: borrador.giroNegocio || prev.giroNegocio,
          nombreComercial: borrador.nombreComercial || prev.nombreComercial,
          zonaHoraria: borrador.zonaHoraria || prev.zonaHoraria,
          adminNombre: borrador.adminNombre || prev.adminNombre,
          adminEmail: borrador.adminEmail || prev.adminEmail,
        }));
        return borrador.token;
      }
    } catch {
      // localStorage corrupto o borrador ya no existe — se crea uno nuevo abajo.
    }

    const { borrador } = await crearBorrador(estado.planClave, estado.ciclo);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: borrador.token, planClave: estado.planClave }));
    setEstado((prev) => ({ ...prev, token: borrador.token }));
    return borrador.token;
  }

  async function avanzar(pasoSiguiente: Paso, cambios: Record<string, unknown> = {}) {
    setCargando(true);
    setError(null);
    try {
      const token = await asegurarBorrador();
      await actualizarBorrador(token, { ...cambios, pasoActual: pasoSiguiente });
      setPaso(pasoSiguiente);
      trackEvent("onboarding_paso", { paso: pasoSiguiente, plan: estado.planClave, ciclo: estado.ciclo });
    } catch (err) {
      setError(err instanceof OnboardingApiError ? err.message : "Ocurrió un error. Intenta de nuevo.");
    } finally {
      setCargando(false);
    }
  }

  // Último paso del wizard (prueba gratis de 10 días, Asistente V): activa
  // la cuenta de inmediato, SIN tocar Stripe — nunca pide tarjeta aquí. El
  // reCAPTCHA se conserva como único candado anti-bot de esta ruta (no hay
  // tarjeta/Checkout que filtre bots como en el camino de pago directo de
  // abajo) — ver control/utils/onboardingConversion.js y
  // POST /api/public/onboarding/activar-prueba/:token.
  async function activarPrueba() {
    if (!recaptchaToken) {
      setError("Completa la verificación de seguridad antes de continuar.");
      return;
    }
    setCargando(true);
    setError(null);
    try {
      const token = await asegurarBorrador();
      await actualizarBorrador(token, { ciclo: estado.ciclo, pasoActual: "pago" });
      const resultado = await activarPruebaGratis(token, recaptchaToken);
      trackEvent("trial_iniciado", { plan: estado.planClave, ciclo: estado.ciclo });
      setResultadoActivacion({ slug: resultado.slug, urlAdmin: resultado.urlAdmin, urlPortal: resultado.urlPortal });
      setActivacionEsPrueba(true);
      setPaso("completado");
    } catch (err) {
      setError(err instanceof OnboardingApiError ? err.message : "Ocurrió un error. Intenta de nuevo.");
      setRecaptchaToken(null);
    } finally {
      setCargando(false);
    }
  }

  // Último paso del wizard para contratación directa (modoFlujo==="pago",
  // tarjetas de plan de PricingSection — camino intacto, sin tocar):
  // crea el Checkout Session real y manda al visitante a pagar en
  // Stripe. El reCAPTCHA se exige AQUÍ: este es el único paso que de
  // verdad mueve dinero/llama a la API de Stripe — ver DOCS/recaptcha.html
  // y DOCS/confStripe.html.
  async function irAPagar() {
    if (!recaptchaToken) {
      setError("Completa la verificación de seguridad antes de continuar.");
      return;
    }
    setCargando(true);
    setError(null);
    try {
      const token = await asegurarBorrador();
      await actualizarBorrador(token, { ciclo: estado.ciclo, pasoActual: "pago" });
      const { checkoutUrl } = await pagarBorrador(token, recaptchaToken);
      trackEvent("begin_checkout", {
        currency: "MXN",
        value: precio,
        items: [{ item_id: estado.planClave, item_name: nombrePlanActual, price: precio }],
      });
      window.location.href = checkoutUrl;
    } catch (err) {
      setError(err instanceof OnboardingApiError ? err.message : "Ocurrió un error. Intenta de nuevo.");
      setRecaptchaToken(null);
    } finally {
      setCargando(false);
    }
  }

  // Guarda las credenciales y avanza a Pago (ÚLTIMO paso, ver nota en
  // el tipo Paso arriba) — para cuando el webhook de Stripe confirme el
  // pago, el borrador ya tiene TODO (empresa + config + credenciales) y
  // convertirBorrador() puede aprovisionar sin fallar.
  async function guardarCredenciales() {
    if (estado.adminPassword !== estado.adminPassword2) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    await avanzar("pago", {
      adminNombre: estado.adminNombre,
      adminEmail: estado.adminEmail,
      adminPassword: estado.adminPassword,
    });
  }

  function revisarSlug(valor: string) {
    const limpio = slugify(valor);
    setEstado((prev) => ({ ...prev, slug: limpio }));
    if (slugTimer.current) clearTimeout(slugTimer.current);
    if (!limpio) {
      setSlugEstado("idle");
      return;
    }
    setSlugEstado("revisando");
    slugTimer.current = setTimeout(async () => {
      try {
        const disponible = await slugDisponible(limpio);
        setSlugEstado(disponible ? "disponible" : "tomado");
      } catch {
        setSlugEstado("idle");
      }
    }, 450);
  }

  function cerrar() {
    setAbierto(false);
  }

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-surface-deep/70 backdrop-blur-sm p-4 transition-opacity motion-reduce:transition-none"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) cerrar();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Activar ${nombrePlanActual}`}
        tabIndex={-1}
        className="relative w-full max-w-md max-h-[88vh] overflow-y-auto rounded-3xl border border-border-specular bg-surface-card p-7 shadow-2xl outline-none"
      >
        <button
          type="button"
          onClick={cerrar}
          aria-label="Cerrar"
          className="absolute right-5 top-5 rounded-full p-1.5 text-text-muted transition hover:bg-surface-card-hover hover:text-text-primary"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </svg>
        </button>

        {error && (
          <div className="mb-5 rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-300">
            {error}
          </div>
        )}

        {gateMantenimiento && (
          <PasoGateMantenimiento
            onEntendido={() => {
              window.location.href = "/masterclass";
            }}
            onContinuar={() => {
              const detalle = detallePendienteRef.current;
              if (detalle) abrirWizardReal(detalle);
            }}
          />
        )}

        {!gateMantenimiento && (
        <>
        {paso === "plan" && (
          <PasoPlan
            estado={estado}
            nombrePlan={nombrePlanActual}
            precioMensual={infoPlanActual?.mensual ?? 0}
            precioAnual={infoPlanActual?.anual ?? 0}
            precio={precio}
            cargando={cargando}
            onCambiarCiclo={(ciclo) => setEstado((prev) => ({ ...prev, ciclo }))}
            onContinuar={() => avanzar("empresa", { ciclo: estado.ciclo })}
          />
        )}

        {paso === "empresa" && (
          <PasoEmpresa
            estado={estado}
            slugEstado={slugEstado}
            cargando={cargando}
            onCambiarNombre={(nombreEmpresa) =>
              setEstado((prev) => {
                const next = { ...prev, nombreEmpresa };
                if (!slugTocado.current) {
                  next.slug = slugify(nombreEmpresa);
                  revisarSlug(next.slug);
                }
                return next;
              })
            }
            onCambiarSlug={(slug) => {
              slugTocado.current = true;
              revisarSlug(slug);
            }}
            onCambiarCorreo={(contactoEmail) => setEstado((prev) => ({ ...prev, contactoEmail }))}
            onAtras={() => setPaso("plan")}
            onContinuar={() =>
              avanzar("giro", {
                nombreEmpresa: estado.nombreEmpresa,
                slug: estado.slug,
                contactoEmail: estado.contactoEmail,
              })
            }
          />
        )}

        {paso === "giro" && (
          <PasoGiro
            estado={estado}
            cargando={cargando}
            onElegirGiro={(giroNegocio) => setEstado((prev) => ({ ...prev, giroNegocio }))}
            onAtras={() => setPaso("empresa")}
            onContinuar={() => avanzar("config", { giroNegocio: estado.giroNegocio })}
          />
        )}

        {paso === "config" && (
          <PasoConfig
            estado={estado}
            cargando={cargando}
            onCambiarNombreComercial={(nombreComercial) => setEstado((prev) => ({ ...prev, nombreComercial }))}
            onCambiarZona={(zonaHoraria) => setEstado((prev) => ({ ...prev, zonaHoraria }))}
            onAtras={() => setPaso("giro")}
            onContinuar={() => {
              // El campo de correo del admin en el paso siguiente MUESTRA
              // contactoEmail como relleno si adminEmail está vacío, pero
              // eso es solo visual — sin esto, el estado real se queda
              // vacío y el botón de ese paso nunca se habilita hasta que
              // el usuario borre y vuelva a escribir el mismo correo.
              const adminEmail = estado.adminEmail || estado.contactoEmail;
              setEstado((prev) => ({ ...prev, adminEmail }));
              avanzar("credenciales", {
                nombreComercial: estado.nombreComercial,
                zonaHoraria: estado.zonaHoraria,
                adminEmail,
              });
            }}
          />
        )}

        {paso === "credenciales" && (
          <PasoCredenciales
            estado={estado}
            cargando={cargando}
            onCambiarNombreAdmin={(adminNombre) => setEstado((prev) => ({ ...prev, adminNombre }))}
            onCambiarCorreoAdmin={(adminEmail) => setEstado((prev) => ({ ...prev, adminEmail }))}
            onCambiarPassword={(adminPassword) => setEstado((prev) => ({ ...prev, adminPassword }))}
            onCambiarPassword2={(adminPassword2) => setEstado((prev) => ({ ...prev, adminPassword2 }))}
            onAtras={() => setPaso("config")}
            onContinuar={guardarCredenciales}
          />
        )}

        {paso === "pago" && modoFlujo === "prueba" && (
          <PasoActivarPrueba
            estado={estado}
            nombrePlan={nombrePlanActual}
            precio={precio}
            cargando={cargando}
            recaptchaToken={recaptchaToken}
            onRecaptchaToken={setRecaptchaToken}
            onRecaptchaExpire={() => setRecaptchaToken(null)}
            onAtras={() => setPaso("credenciales")}
            onContinuar={activarPrueba}
          />
        )}

        {paso === "pago" && modoFlujo === "pago" && (
          <PasoPago
            estado={estado}
            nombrePlan={nombrePlanActual}
            precio={precio}
            cargando={cargando}
            recaptchaToken={recaptchaToken}
            onRecaptchaToken={setRecaptchaToken}
            onRecaptchaExpire={() => setRecaptchaToken(null)}
            onAtras={() => setPaso("credenciales")}
            onContinuar={irAPagar}
          />
        )}

        {paso === "completado" && (
          <PasoCompletado
            estado={estado}
            nombrePlan={nombrePlanActual}
            precio={precio}
            resultado={resultadoActivacion}
            esPrueba={activacionEsPrueba}
            pagoInfo={pagoInfo}
            onCerrar={cerrar}
          />
        )}
        </>
        )}
      </div>
    </div>
  );
}

function Titulo({ eyebrow, children }: { eyebrow: string; children: React.ReactNode }) {
  return (
    <>
      <span className="mb-2 block text-xs font-bold uppercase tracking-wide text-accent-electric">{eyebrow}</span>
      <h2 className="font-display text-xl font-bold text-text-primary">{children}</h2>
    </>
  );
}

// Aviso de mantenimiento (switch de /control en modo prueba de Stripe) —
// solo aplica al camino de pago directo (modoFlujo==="pago"): se
// muestra en vez del wizard, nunca lo reemplaza de forma permanente.
// "Continuar" abre el wizard real tal cual, con el plan/ciclo que el
// visitante ya había elegido. La prueba gratis de 10 días nunca pasa
// por aquí (no toca Stripe).
function PasoGateMantenimiento({
  onEntendido,
  onContinuar,
}: {
  onEntendido: () => void;
  onContinuar: () => void;
}) {
  return (
    <div>
      <Titulo eyebrow="Un momento">Estamos afinando los últimos detalles de pago</Titulo>
      <p className="mt-2 text-sm text-text-secondary">
        Mientras tanto, puedes conocer nuestra Masterclass gratuita o seguir con tu compra — no perdiste nada de lo
        que ya elegiste.
      </p>
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={onEntendido}
          className="flex flex-col items-start gap-2 rounded-2xl border border-border-translucent bg-surface p-4 text-left transition hover:border-accent-electric/50"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5 text-accent-electric" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <polygon points="10 8 16 12 10 16 10 8" />
          </svg>
          <span className="text-sm font-semibold text-text-primary">Entendido</span>
          <span className="text-xs text-text-secondary">Ver la Masterclass gratuita</span>
        </button>
        <button
          type="button"
          onClick={onContinuar}
          className="flex flex-col items-start gap-2 rounded-2xl border border-accent-electric/40 bg-accent-electric/10 p-4 text-left transition hover:border-accent-electric"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5 text-accent-electric" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="9" cy="21" r="1" />
            <circle cx="20" cy="21" r="1" />
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
          </svg>
          <span className="text-sm font-semibold text-text-primary">Continuar</span>
          <span className="text-xs text-text-secondary">Seguir con la compra de tu paquete</span>
        </button>
      </div>
    </div>
  );
}

function BotonContinuar({
  onClick,
  cargando,
  deshabilitado,
  children,
}: {
  onClick: () => void;
  cargando: boolean;
  deshabilitado?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={cargando || deshabilitado}
      className="mt-6 w-full rounded-full bg-accent-electric px-5 py-3 text-sm font-semibold text-surface-deep transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {cargando ? "Guardando..." : children}
    </button>
  );
}

function BotonAtras({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-6 rounded-full border border-white/15 px-5 py-3 text-sm font-semibold text-text-primary transition hover:border-white/30"
    >
      Atrás
    </button>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="mb-4 block">
      <span className="mb-1.5 block text-xs font-semibold text-text-secondary">{label}</span>
      {children}
    </label>
  );
}

const inputClase =
  "w-full rounded-lg border border-border-translucent bg-surface px-3 py-2.5 text-sm text-text-primary outline-none transition focus:border-accent-electric";

function PasoPlan({
  estado,
  nombrePlan,
  precioMensual,
  precioAnual,
  precio,
  cargando,
  onCambiarCiclo,
  onContinuar,
}: {
  estado: EstadoBorrador;
  nombrePlan: string;
  precioMensual: number;
  precioAnual: number;
  precio: number;
  cargando: boolean;
  onCambiarCiclo: (c: Ciclo) => void;
  onContinuar: () => void;
}) {
  return (
    <div>
      <Titulo eyebrow="Paso 1 de 6">Confirma tu plan</Titulo>
      <p className="mt-2 text-sm text-text-secondary">
        Elegiste <strong className="text-text-primary">{nombrePlan}</strong>. Puedes cambiar el
        ciclo de cobro antes de continuar.
      </p>
      <div className="mt-5 inline-flex rounded-full border border-border-translucent bg-surface p-1">
        <button
          type="button"
          onClick={() => onCambiarCiclo("mensual")}
          className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
            estado.ciclo === "mensual" ? "bg-accent-electric text-surface-deep" : "text-text-secondary"
          }`}
        >
          Mensual · ${dinero(precioMensual)}
        </button>
        <button
          type="button"
          onClick={() => onCambiarCiclo("anual")}
          className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
            estado.ciclo === "anual" ? "bg-accent-electric text-surface-deep" : "text-text-secondary"
          }`}
        >
          Anual · ${dinero(precioAnual)} (2 meses gratis)
        </button>
      </div>
      <p className="mt-4 text-2xl font-extrabold text-text-primary">
        ${dinero(precio)}
        <span className="text-sm font-medium text-text-muted">{estado.ciclo === "mensual" ? "/mes" : "/año"}</span>
      </p>
      <BotonContinuar onClick={onContinuar} cargando={cargando}>
        Continuar
      </BotonContinuar>
    </div>
  );
}

// Último paso del wizard (reemplaza el antiguo "Método de pago", punto en
// curso — prueba gratis de 10 días, concepto "Asistente V"): nunca pide
// tarjeta aquí. El checklist de 3 puntos es el contrato completo con el
// visitante — qué pasa hoy, qué pasa el día 7 (recordatorio, nunca
// bloqueante) y qué pasa el día 10 (cobro automático si ya agregó tarjeta,
// pausa si no) — para que decida con la información completa por delante,
// sin sorpresas más adelante.
function PasoActivarPrueba({
  estado,
  nombrePlan,
  precio,
  cargando,
  recaptchaToken,
  onRecaptchaToken,
  onRecaptchaExpire,
  onAtras,
  onContinuar,
}: {
  estado: EstadoBorrador;
  nombrePlan: string;
  precio: number;
  cargando: boolean;
  recaptchaToken: string | null;
  onRecaptchaToken: (token: string) => void;
  onRecaptchaExpire: () => void;
  onAtras: () => void;
  onContinuar: () => void;
}) {
  const sufijoCiclo = estado.ciclo === "mensual" ? "/mes" : "/año";
  return (
    <div>
      <Titulo eyebrow="Paso 6 de 6">Activa tu prueba gratis</Titulo>

      <div className="mt-4 flex items-center gap-3 rounded-2xl border border-accent-electric/30 bg-accent-electric/5 p-4">
        <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-accent-electric text-sm font-bold text-surface-deep">
          V
        </span>
        <p className="text-sm leading-relaxed text-text-secondary">
          Soy V, de Clarvo. Vas a entrar a <span className="text-text-primary">{nombrePlan}</span> con{" "}
          <span className="font-semibold text-text-primary">10 días completos, gratis</span> — sin pedirte tarjeta
          hoy.
        </p>
      </div>

      <ul className="mt-5 flex flex-col gap-2.5 text-left text-sm text-text-secondary">
        <li className="flex items-start gap-2">
          <IconoCheckLista />
          Hoy: acceso completo a {nombrePlan}, sin tarjeta.
        </li>
        <li className="flex items-start gap-2">
          <IconoCheckLista />
          Día 7: te recuerdo agregar tu método de pago — puedes posponerlo cuantas veces quieras.
        </li>
        <li className="flex items-start gap-2">
          <IconoCheckLista />
          Día 10: si ya la agregaste, cobramos ${dinero(precio)}
          {sufijoCiclo} y sigues sin interrupciones. Si no, pausamos el acceso hasta que decidas.
        </li>
      </ul>

      <RecaptchaWidget onToken={onRecaptchaToken} onExpire={onRecaptchaExpire} />

      <div className="mt-6 flex gap-3">
        <BotonAtras onClick={onAtras} />
        <div className="flex-1">
          <BotonContinuar onClick={onContinuar} cargando={cargando} deshabilitado={!recaptchaToken}>
            Activar mi prueba gratis
          </BotonContinuar>
        </div>
      </div>
    </div>
  );
}

function IconoCheckLista() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mt-0.5 h-3.5 w-3.5 flex-none text-accent-success"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      aria-hidden="true"
    >
      <polyline points="20 6 9 17 4 12" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Último paso del wizard para contratación directa (modoFlujo==="pago",
// tarjetas de plan de PricingSection) — camino original con Stripe,
// intacto, sin tocar.
function PasoPago({
  estado,
  nombrePlan,
  precio,
  cargando,
  recaptchaToken,
  onRecaptchaToken,
  onRecaptchaExpire,
  onAtras,
  onContinuar,
}: {
  estado: EstadoBorrador;
  nombrePlan: string;
  precio: number;
  cargando: boolean;
  recaptchaToken: string | null;
  onRecaptchaToken: (token: string) => void;
  onRecaptchaExpire: () => void;
  onAtras: () => void;
  onContinuar: () => void;
}) {
  return (
    <div>
      <Titulo eyebrow="Paso 6 de 6">Método de pago</Titulo>
      <p className="mt-2 text-sm text-text-secondary">
        {nombrePlan} · ${dinero(precio)}
        {estado.ciclo === "mensual" ? "/mes" : "/año"}
      </p>
      <div className="mt-5 rounded-xl border border-accent-electric/30 bg-accent-electric/5 p-4 text-sm text-text-secondary">
        Vas a pagar en una página segura de Stripe. Puedes pagar con tarjeta (se activa al instante) o con
        OXXO/SPEI (tu cuenta se activa en cuanto se confirme el pago, normalmente de minutos a un par de días).
      </div>

      <RecaptchaWidget onToken={onRecaptchaToken} onExpire={onRecaptchaExpire} />

      <div className="mt-6 flex gap-3">
        <BotonAtras onClick={onAtras} />
        <div className="flex-1">
          <BotonContinuar onClick={onContinuar} cargando={cargando} deshabilitado={!recaptchaToken}>
            Pagar ${dinero(precio)} y continuar
          </BotonContinuar>
        </div>
      </div>
    </div>
  );
}

function PasoEmpresa({
  estado,
  slugEstado,
  cargando,
  onCambiarNombre,
  onCambiarSlug,
  onCambiarCorreo,
  onAtras,
  onContinuar,
}: {
  estado: EstadoBorrador;
  slugEstado: "idle" | "revisando" | "disponible" | "tomado";
  cargando: boolean;
  onCambiarNombre: (v: string) => void;
  onCambiarSlug: (v: string) => void;
  onCambiarCorreo: (v: string) => void;
  onAtras: () => void;
  onContinuar: () => void;
}) {
  const puedeContinuar =
    estado.nombreEmpresa.trim().length > 0 &&
    estado.slug.trim().length > 0 &&
    slugEstado !== "tomado" &&
    estado.contactoEmail.includes("@");

  return (
    <div>
      <Titulo eyebrow="Paso 2 de 6">Datos de tu empresa</Titulo>
      <p className="mt-2 text-sm text-text-secondary">Con esto creamos tu espacio dedicado — tu propia base de datos y URL.</p>

      <div className="mt-5">
        <Campo label="Nombre de la empresa">
          <input
            className={inputClase}
            value={estado.nombreEmpresa}
            onChange={(e) => onCambiarNombre(e.target.value)}
            placeholder="Mi Negocio S.A. de C.V."
          />
        </Campo>

        <Campo label="Tu URL en Clarvo">
          <input
            className={inputClase}
            value={estado.slug}
            onChange={(e) => onCambiarSlug(e.target.value)}
            placeholder="mi-negocio"
          />
          <span
            className={`mt-1.5 block text-xs ${
              slugEstado === "tomado" ? "text-red-300" : slugEstado === "disponible" ? "text-accent-success" : "text-text-muted"
            }`}
          >
            {estado.slug
              ? slugEstado === "revisando"
                ? `Revisando clarvo.mx/${estado.slug}...`
                : slugEstado === "tomado"
                  ? `clarvo.mx/${estado.slug} ya está en uso — elige otro.`
                  : `clarvo.mx/${estado.slug} — disponible`
              : "Se genera a partir del nombre"}
          </span>
        </Campo>

        <Campo label="Correo de contacto">
          <input
            type="email"
            className={inputClase}
            value={estado.contactoEmail}
            onChange={(e) => onCambiarCorreo(e.target.value)}
            placeholder="tu@empresa.com"
          />
          <span className="mt-1.5 block text-xs leading-relaxed text-text-muted">
            Aquí llegan las aclaraciones que te envíen tus clientes, y nosotros lo usamos para avisarte de
            mantenimientos y promociones. Lo puedes cambiar cuando quieras desde tu cuenta admin.
          </span>
        </Campo>
      </div>

      <div className="flex gap-3">
        <BotonAtras onClick={onAtras} />
        <div className="flex-1">
          <button
            type="button"
            onClick={onContinuar}
            disabled={cargando || !puedeContinuar}
            className="mt-6 w-full rounded-full bg-accent-electric px-5 py-3 text-sm font-semibold text-surface-deep transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {cargando ? "Guardando..." : "Continuar"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Arquitectura A ("Registrar venta" por giro de negocio, punto en curso):
// decide qué ensamble de campos arma el modal de venta en /admin (ver
// aplicarVisibilidadInventarioEnVentas() en frontend/admin.js, mismo
// repo portalFac). "No estoy seguro / decidir después" nunca bloquea el
// wizard — deja giroNegocio vacío, que el backend interpreta como
// 'producto' (el modal actual, sin ningún cambio). El admin puede
// cambiarlo después desde el asistente de ayuda de /admin.
function PasoGiro({
  estado,
  cargando,
  onElegirGiro,
  onAtras,
  onContinuar,
}: {
  estado: EstadoBorrador;
  cargando: boolean;
  onElegirGiro: (v: string) => void;
  onAtras: () => void;
  onContinuar: () => void;
}) {
  return (
    <div>
      <Titulo eyebrow="Paso 3 de 6">¿Cuál es el giro de tu negocio?</Titulo>
      <p className="mt-2 text-sm text-text-secondary">
        Así preparamos "Registrar venta" con los campos que de verdad usas — lo puedes cambiar después desde tu panel
        admin.
      </p>

      <div className="mt-5 space-y-2">
        {GIROS_NEGOCIO.map((giro) => {
          const activo = estado.giroNegocio === giro.valor;
          return (
            <button
              key={giro.valor}
              type="button"
              onClick={() => onElegirGiro(giro.valor)}
              className={`block w-full rounded-lg border px-4 py-3 text-left transition ${
                activo
                  ? "border-accent-electric bg-accent-electric/10"
                  : "border-border-translucent bg-surface hover:border-accent-electric/50"
              }`}
            >
              <span className="block text-sm font-semibold text-text-primary">{giro.etiqueta}</span>
              <span className="mt-0.5 block text-xs text-text-muted">{giro.ejemplos}</span>
            </button>
          );
        })}

        {/* Arquitectura A (punto en curso, dic 2026): opción explícita de
            primera clase para quien no identifica su giro — antes solo
            existía como un link de texto chico ("No estoy seguro / decidir
            después"), decisión del usuario de subirla a tarjeta igual de
            visible que las demás. Mapea al mismo giro 'producto' ("Vista
            clásica") que ya usa /admin internamente — nunca un giro nuevo,
            es literalmente el comportamiento de siempre sin adaptar nada. */}
        <button
          type="button"
          onClick={() => onElegirGiro("producto")}
          className={`block w-full rounded-lg border border-dashed px-4 py-3 text-left transition ${
            estado.giroNegocio === "producto"
              ? "border-accent-electric bg-accent-electric/10"
              : "border-border-translucent bg-surface hover:border-accent-electric/50"
          }`}
        >
          <span className="block text-sm font-semibold text-text-primary">Punto de venta genérico</span>
          <span className="mt-0.5 block text-xs text-text-muted">
            ¿No identificas tu giro? Empieza con la vista clásica de CLARVO — la puedes cambiar después desde tu panel admin.
          </span>
        </button>
      </div>

      <div className="flex gap-3">
        <BotonAtras onClick={onAtras} />
        <div className="flex-1">
          <BotonContinuar onClick={onContinuar} cargando={cargando}>
            Continuar
          </BotonContinuar>
        </div>
      </div>
    </div>
  );
}

function PasoConfig({
  estado,
  cargando,
  onCambiarNombreComercial,
  onCambiarZona,
  onAtras,
  onContinuar,
}: {
  estado: EstadoBorrador;
  cargando: boolean;
  onCambiarNombreComercial: (v: string) => void;
  onCambiarZona: (v: string) => void;
  onAtras: () => void;
  onContinuar: () => void;
}) {
  return (
    <div>
      <Titulo eyebrow="Paso 4 de 6">Configura tu panel admin</Titulo>
      <p className="mt-2 text-sm text-text-secondary">
        Esto es lo primero que vas a ajustar dentro de tu propio /admin — lo puedes cambiar después.
      </p>

      <div className="mt-5">
        <Campo label="Nombre comercial (lo verán tus clientes)">
          <input
            className={inputClase}
            value={estado.nombreComercial}
            onChange={(e) => onCambiarNombreComercial(e.target.value)}
            placeholder="Mi Negocio"
          />
        </Campo>

        <Campo label="Zona horaria">
          <select className={inputClase} value={estado.zonaHoraria} onChange={(e) => onCambiarZona(e.target.value)}>
            {ZONAS.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </Campo>

        <Campo label="Moneda">
          <input className={inputClase} value="MXN — Peso mexicano" disabled />
        </Campo>
      </div>

      <div className="flex gap-3">
        <BotonAtras onClick={onAtras} />
        <div className="flex-1">
          <BotonContinuar onClick={onContinuar} cargando={cargando}>
            Continuar
          </BotonContinuar>
        </div>
      </div>
    </div>
  );
}

function PasoCredenciales({
  estado,
  cargando,
  onCambiarNombreAdmin,
  onCambiarCorreoAdmin,
  onCambiarPassword,
  onCambiarPassword2,
  onAtras,
  onContinuar,
}: {
  estado: EstadoBorrador;
  cargando: boolean;
  onCambiarNombreAdmin: (v: string) => void;
  onCambiarCorreoAdmin: (v: string) => void;
  onCambiarPassword: (v: string) => void;
  onCambiarPassword2: (v: string) => void;
  onAtras: () => void;
  onContinuar: () => void;
}) {
  // Mismas 4 reglas que control/utils/credencialesAdmin.js:validarPasswordAdmin()
  // — antes el frontend solo pedía 8 caracteres (el resto lo descubría el
  // usuario hasta que el backend lo rechazaba). Propuesta 3 del Artifact de
  // validación en vivo (confirmada por el usuario): barra de 4 segmentos +
  // checklist compacta con palomita cian, en vez del placeholder estático.
  const REGLAS_PASSWORD = [
    { clave: "len", etiqueta: "8+ caracteres", cumple: (p: string) => p.length >= 8 },
    { clave: "num", etiqueta: "Un número", cumple: (p: string) => /[0-9]/.test(p) },
    { clave: "low", etiqueta: "Minúscula", cumple: (p: string) => /[a-z]/.test(p) },
    { clave: "up", etiqueta: "Mayúscula", cumple: (p: string) => /[A-Z]/.test(p) },
  ];
  const reglasPassword = REGLAS_PASSWORD.map((r) => ({ ...r, ok: r.cumple(estado.adminPassword) }));
  const passwordValida = reglasPassword.every((r) => r.ok);

  const puedeContinuar =
    estado.adminNombre.trim().length >= 3 &&
    estado.adminEmail.includes("@") &&
    passwordValida &&
    estado.adminPassword2.length >= 8;

  return (
    <div>
      <Titulo eyebrow="Paso 5 de 6">Usuario y contraseña del admin</Titulo>
      <p className="mt-2 text-sm text-text-secondary">Con esto vas a entrar a tu /admin en cuanto esté listo.</p>

      <div className="mt-5">
        <Campo label="Nombre completo">
          <input
            type="text"
            className={inputClase}
            value={estado.adminNombre}
            onChange={(e) => onCambiarNombreAdmin(e.target.value)}
            placeholder="María Fernanda Torres López"
            autoComplete="name"
          />
        </Campo>
        <Campo label="Correo del administrador">
          <input
            type="email"
            className={inputClase}
            value={estado.adminEmail || estado.contactoEmail}
            onChange={(e) => onCambiarCorreoAdmin(e.target.value)}
            placeholder="admin@empresa.com"
          />
        </Campo>
        <Campo label="Contraseña">
          <input
            type="password"
            className={inputClase}
            value={estado.adminPassword}
            onChange={(e) => onCambiarPassword(e.target.value)}
            placeholder="Mínimo 8 caracteres, con número, minúscula y mayúscula"
          />
        </Campo>
        {estado.adminPassword && (
          <div className="-mt-2.5 mb-4">
            <div className="flex gap-1">
              {reglasPassword.map((r) => (
                <span
                  key={r.clave}
                  className={`h-1 flex-1 rounded-full transition-colors ${r.ok ? "bg-accent-electric" : "bg-border-translucent"}`}
                />
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1.5">
              {reglasPassword.map((r) => (
                <span
                  key={r.clave}
                  className={`flex items-center gap-1.5 text-xs transition-colors ${r.ok ? "text-text-primary" : "text-text-muted"}`}
                >
                  <span
                    className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      r.ok ? "border-accent-electric bg-accent-electric" : "border-border-translucent"
                    }`}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className={`h-2 w-2 text-surface-deep transition-transform ${r.ok ? "scale-100 opacity-100" : "scale-50 opacity-0"}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M20 6L9 17l-5-5" />
                    </svg>
                  </span>
                  {r.etiqueta}
                </span>
              ))}
            </div>
          </div>
        )}
        <Campo label="Confirmar contraseña">
          <input
            type="password"
            className={inputClase}
            value={estado.adminPassword2}
            onChange={(e) => onCambiarPassword2(e.target.value)}
            placeholder="Repite la contraseña"
          />
        </Campo>
      </div>

      <div className="flex gap-3">
        <BotonAtras onClick={onAtras} />
        <div className="flex-1">
          <button
            type="button"
            onClick={onContinuar}
            disabled={cargando || !puedeContinuar}
            className="mt-6 w-full rounded-full bg-accent-electric px-5 py-3 text-sm font-semibold text-surface-deep transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {cargando ? "Guardando..." : "Guardar y continuar"}
          </button>
        </div>
      </div>
    </div>
  );
}

function PasoCompletado({
  estado,
  nombrePlan,
  precio,
  resultado,
  esPrueba,
  pagoInfo,
  onCerrar,
}: {
  estado: EstadoBorrador;
  nombrePlan: string;
  precio: number;
  resultado: ResultadoActivacion | null;
  esPrueba: boolean;
  pagoInfo: EstadoPago | null;
  onCerrar: () => void;
}) {
  // Prueba gratis de 10 días recién activada (Asistente V) — nunca pasó
  // por Stripe, así que pagoInfo siempre es null aquí; esPrueba es la
  // única señal. "V se despide" hasta el recordatorio del día 7.
  if (resultado && esPrueba) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full border border-accent-electric/40 bg-accent-electric/10">
          <span className="text-lg font-bold text-accent-electric">V</span>
        </div>
        <h2 className="font-display text-xl font-bold text-text-primary">¡Tu prueba ya está activa!</h2>
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">
          {nombrePlan} para <span className="text-text-primary">clarvo.mx/{resultado.slug}</span> — Día 1 de 10.
          {estado.adminEmail || estado.contactoEmail ? (
            <>
              {" "}Te enviamos tus accesos a{" "}
              <span className="text-text-primary">{estado.adminEmail || estado.contactoEmail}</span>.
            </>
          ) : (
            " Revisa tu correo para tus accesos."
          )}
        </p>
        <div className="mt-4 rounded-xl bg-surface px-4 py-3 text-xs leading-relaxed text-text-secondary">
          Nos vemos el día 7 para recordarte agregar tu método de pago — hasta entonces, usa tu panel sin
          interrupciones ni tarjeta de por medio.
        </div>
        <a
          href={resultado.urlAdmin}
          className="mt-6 block w-full rounded-full bg-accent-electric px-5 py-3 text-sm font-semibold text-surface-deep transition hover:brightness-110"
        >
          Entrar a mi panel
        </a>
        {resultado.urlPortal && (
          <a
            href={resultado.urlPortal}
            className="mt-3 block w-full rounded-full border border-white/15 px-5 py-3 text-sm font-semibold text-text-primary transition hover:border-white/30"
          >
            Ver portal de clientes
          </a>
        )}
        <button
          type="button"
          onClick={onCerrar}
          className="mt-3 w-full text-xs font-semibold text-text-muted transition hover:text-text-secondary"
        >
          Cerrar
        </button>
      </div>
    );
  }

  // Rechazado: el único caso que necesita que el visitante vuelva a
  // intentar algo — no hay nada que esperar, el pago ya falló de verdad.
  if (pagoInfo?.pagoEstado === "fallido" && !resultado) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full border border-red-400/40 bg-red-400/10">
          <svg viewBox="0 0 24 24" className="h-6 w-6 text-red-300" fill="none" stroke="currentColor" strokeWidth="2.4">
            <circle cx="12" cy="12" r="9" />
            <line x1="15" y1="9" x2="9" y2="15" />
            <line x1="9" y1="9" x2="15" y2="15" />
          </svg>
        </div>
        <h2 className="font-display text-xl font-bold text-text-primary">Tu pago no se pudo procesar</h2>
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">
          No te cobramos nada. Verifica los datos de tu tarjeta o elige otro método e intenta de nuevo — todo lo
          que ya llenaste sigue guardado.
        </p>
        <button
          type="button"
          onClick={onCerrar}
          className="mt-6 w-full rounded-full bg-accent-electric px-5 py-3 text-sm font-semibold text-surface-deep transition hover:brightness-110"
        >
          Entendido
        </button>
      </div>
    );
  }

  // Activado (pago ya confirmado, por tarjeta al instante o por
  // OXXO/SPEI ya liquidado): mismo diseño de siempre.
  if (resultado) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full border border-accent-success/40 bg-accent-success/10">
          <svg viewBox="0 0 24 24" className="h-6 w-6 text-accent-success" fill="none" stroke="currentColor" strokeWidth="2.6">
            <polyline points="20 6 9 17 4 12" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <h2 className="font-display text-xl font-bold text-text-primary">Tu cuenta ya está activa</h2>
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">
          {nombrePlan} para <span className="text-text-primary">clarvo.mx/{resultado.slug}</span>.
          {estado.adminEmail || estado.contactoEmail ? (
            <>
              {" "}Te enviamos tus accesos a{" "}
              <span className="text-text-primary">{estado.adminEmail || estado.contactoEmail}</span>.
            </>
          ) : (
            // Caso "vengo de pagar antes de que el borrador fuera accesible"
            // (ver resume-effect arriba): no tenemos el correo en memoria
            // aquí, pero sí es real que el correo se mandó — evita
            // interpolar un campo vacío ("a .").
            " Revisa tu correo para tus accesos."
          )}
        </p>
        <a
          href={resultado.urlAdmin}
          className="mt-6 block w-full rounded-full bg-accent-electric px-5 py-3 text-sm font-semibold text-surface-deep transition hover:brightness-110"
        >
          Entrar a mi panel
        </a>
        {resultado.urlPortal && (
          <a
            href={resultado.urlPortal}
            className="mt-3 block w-full rounded-full border border-white/15 px-5 py-3 text-sm font-semibold text-text-primary transition hover:border-white/30"
          >
            Ver portal de clientes
          </a>
        )}
        <button
          type="button"
          onClick={onCerrar}
          className="mt-3 w-full text-xs font-semibold text-text-muted transition hover:text-text-secondary"
        >
          Cerrar
        </button>
      </div>
    );
  }

  // Pendiente (OXXO/SPEI esperando confirmación, o tarjeta cuyo webhook
  // todavía no llega) — ángulo de neuroventas "compromiso + anclaje":
  // recalca lo que YA se hizo y traduce el precio a un número chico
  // diario, en vez de solo pedir paciencia.
  const metodo = pagoInfo?.metodoPago;
  const precioDia = Math.round(precio / (estado.ciclo === "mensual" ? 30 : 365));

  return (
    <div className="text-center">
      <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full border border-amber-400/40 bg-amber-400/10">
        <svg viewBox="0 0 24 24" className="h-6 w-6 text-amber-300" fill="none" stroke="currentColor" strokeWidth="2.2">
          <circle cx="12" cy="12" r="9" />
          <polyline points="12 7 12 12 15 15" />
        </svg>
      </div>
      <h2 className="font-display text-xl font-bold text-text-primary">Casi listo, falta confirmar tu pago</h2>

      <ul className="mt-4 flex flex-col gap-1.5 text-left text-sm text-text-secondary">
        <li className="flex items-center gap-2">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 flex-none text-accent-success" fill="none" stroke="currentColor" strokeWidth="3">
            <polyline points="20 6 9 17 4 12" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Empresa configurada
        </li>
        <li className="flex items-center gap-2">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 flex-none text-accent-success" fill="none" stroke="currentColor" strokeWidth="3">
            <polyline points="20 6 9 17 4 12" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Administrador listo
        </li>
      </ul>

      <div className="mt-4 flex items-baseline justify-between rounded-xl bg-surface px-4 py-3">
        <span className="text-xs text-text-muted">Equivale a</span>
        <span className="text-lg font-bold text-accent-electric">${dinero(precioDia)} MXN / día</span>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-text-secondary">
        {metodo === "oxxo"
          ? "Paga tu ficha OXXO antes de que venza — tu cuenta se activa sola en cuanto se confirme."
          : metodo === "spei"
            ? "En cuanto tu banco confirme la transferencia SPEI, tu cuenta se activa sola."
            : "Estamos confirmando tu pago con Stripe — esto normalmente toma unos segundos."}{" "}
        Te avisamos por correo a <span className="text-text-primary">{estado.adminEmail || estado.contactoEmail}</span>.
      </p>

      <button
        type="button"
        onClick={onCerrar}
        className="mt-6 w-full rounded-full border border-white/15 px-5 py-3 text-sm font-semibold text-text-primary transition hover:border-white/30"
      >
        Cerrar (puedes volver cuando quieras)
      </button>
    </div>
  );
}
