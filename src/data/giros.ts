/**
 * Catálogo único de giros de negocio — compartido entre el wizard de
 * onboarding (OnboardingModal.tsx, campo giroNegocio) y el sitio público
 * (HeroSection, GirosSection). Una sola fuente evita que el marketing y el
 * formulario real de alta se desincronicen (ver observación: el wizard ya
 * preguntaba el giro desde el 24-dic-2026 pero el sitio nunca lo reflejaba).
 *
 * "salon" cubre explícitamente salón de belleza Y barbería — mismo giro,
 * mismas herramientas (agenda + comisión por persona + cobro), a pedido del
 * usuario tras ver que la etiqueta original solo decía "Salón de belleza".
 */
export interface GiroInfo {
  valor: string;
  /** Etiqueta larga — onboarding y encabezados de tarjeta. */
  etiqueta: string;
  /** Ejemplos de negocios dentro del giro — subtexto del onboarding. */
  ejemplos: string;
  /** Etiqueta corta para el selector del Hero (una o dos palabras). */
  pill: string;
  /** Titular del Hero cuando este giro está activo. */
  heroHeadline: string;
  heroHeadlineAccent: string;
  heroSub: string;
  /** Texto de la insignia junto a la maqueta 3D del Hero. */
  heroHighlight: string;
  /** Pregunta de dolor específica — sección "Hecho para tu giro". */
  painQuestion: string;
  /** Resultado concreto que resuelve ese dolor. */
  painFix: string;
  icon: "Briefcase" | "Pill" | "ShoppingBasket" | "PartyPopper" | "Scissors" | "Beer";
}

export const giros: GiroInfo[] = [
  {
    valor: "servicio",
    etiqueta: "Servicio base",
    ejemplos: "Consultorías, clases, talleres, trámites",
    pill: "Servicio",
    heroHeadline: "Tu negocio de servicios,",
    heroHeadlineAccent: "bajo control.",
    heroSub: "Citas, cobros y clientes en un solo lugar — sin perder el hilo de quién te debe y cuándo.",
    heroHighlight: "4 citas confirmadas para mañana",
    painQuestion: "¿Se te olvida quién ya pagó la consulta o el taller?",
    painFix: "Cobros y citas ligados al cliente, siempre a la vista.",
    icon: "Briefcase",
  },
  {
    valor: "farmacia",
    etiqueta: "Farmacia",
    ejemplos: "Farmacias, boticas, droguerías",
    pill: "Farmacia",
    heroHeadline: "Tu farmacia,",
    heroHeadlineAccent: "bajo control.",
    heroSub: "Caducidades, lotes y recetas sin perderles la pista. Ventas de mostrador, cobros y reportes en un solo lugar.",
    heroHighlight: "3 lotes caducan en 15 días",
    painQuestion: "¿Se te caducan medicamentos sin darte cuenta?",
    painFix: "Alertas de lote y caducidad, automáticas.",
    icon: "Pill",
  },
  {
    valor: "abarrotes",
    etiqueta: "Abarrotes",
    ejemplos: "Tiendas de conveniencia, misceláneas, minisúper",
    pill: "Abarrotes",
    heroHeadline: "Tu tienda de abarrotes,",
    heroHeadlineAccent: "bajo control.",
    heroSub: "Sabe qué se está acabando antes de que el cliente lo pida. Ventas, stock y gastos, sin cuaderno.",
    heroHighlight: "Refresco 600ml: quedan 4 piezas",
    painQuestion: "¿Te enteras que se acabó algo hasta que el cliente lo pide?",
    painFix: "Stock al día, avisa antes de quedarte sin producto.",
    icon: "ShoppingBasket",
  },
  {
    valor: "eventos",
    etiqueta: "Organizador de eventos",
    ejemplos: "Bodas, XV años, banquetes, renta de mobiliario",
    pill: "Eventos",
    heroHeadline: "Tu negocio de eventos,",
    heroHeadlineAccent: "bajo control.",
    heroSub: "Cotiza, cobra el anticipo y da seguimiento al saldo — sin perder el hilo en WhatsApp.",
    heroHighlight: "Saldo pendiente: boda 14 feb",
    painQuestion: "¿Cotizas por WhatsApp y pierdes el hilo del anticipo?",
    painFix: "Cotización, anticipo y saldo, con fecha y cliente.",
    icon: "PartyPopper",
  },
  {
    valor: "salon",
    etiqueta: "Salón de belleza y barbería",
    ejemplos: "Estéticas, barberías, spas, manicure",
    pill: "Salón / Barbería",
    heroHeadline: "Tu salón o barbería,",
    heroHeadlineAccent: "bajo control.",
    heroSub: "Agenda, comisión por estilista o barbero y cobro, juntos — sin importar si es salón o barbería, es el mismo giro.",
    heroHighlight: "Comisión de la semana: $2,340",
    painQuestion: "¿Se te traspapelan las citas y comisiones del mes?",
    painFix: "Agenda, comisión por persona y cobro, en un solo lugar.",
    icon: "Scissors",
  },
  {
    valor: "bebidas",
    etiqueta: "Vendedor de bebidas",
    ejemplos: "Depósitos, cervecerías, distribuidoras, vinaterías",
    pill: "Bebidas",
    heroHeadline: "Tu depósito de bebidas,",
    heroHeadlineAccent: "bajo control.",
    heroSub: "Controla inventario, reparto y cobros a crédito sin perder cuentas en el camino.",
    heroHighlight: "3 clientes con crédito vencido",
    painQuestion: "¿Pierdes la cuenta de quién te debe del reparto?",
    painFix: "Créditos, reparto y cobros, siempre al día.",
    icon: "Beer",
  },
];
