/**
 * Preguntas grounded en market.md y CLARVO_Planes.md — nada de términos
 * comerciales (cancelación, cambios de plan, etc.) que no estén
 * confirmados en ninguna fuente todavía. Compartido entre FaqSection.astro
 * y el JSON-LD de FAQPage en index.astro para que el contenido visible y
 * los datos estructurados nunca se desincronicen (master prompt sección 17).
 */
export const faqs = [
  {
    q: "¿Qué es CLARVO?",
    a: "El sistema que te enseña a administrar mientras lo usas. Ventas, cobros, gastos, inventario y facturación en un solo lugar, en vez de Excel, WhatsApp y cuadernos sueltos.",
  },
  {
    q: "¿Sirve CLARVO para mi tipo de negocio?",
    a: "Sí. CLARVO está hecho para farmacias, salones de belleza y barberías (es el mismo giro), tiendas de abarrotes, organizadores de eventos, depósitos de bebidas, refaccionarias, ventas de materias primas y negocios de servicio — cada uno con lo que realmente necesita: caducidades y lotes en farmacia, agenda y comisiones en salón o barbería, cotización y anticipo en eventos, stock al día en abarrotes, créditos y reparto en bebidas, catálogo por pieza y modelo en refaccionaria, precios por volumen en venta de materias primas.",
  },
  {
    q: "¿Necesito instalar algo o comprar equipo?",
    a: "No. Tu celular, tablet o computadora ya son tu punto de venta — apuntas la cámara al código de barras y listo. Lectores externos e impresoras de ticket son opcionales, nunca obligatorios.",
  },
  {
    q: "¿Funciona sin internet?",
    a: "Sí, para ventas y gastos: el sistema los guarda y los sincroniza solo en cuanto vuelve la señal.",
  },
  {
    q: "¿Cuánto cuesta multi-caja o varios cajeros al mismo tiempo?",
    a: "Nada extra. Todos los paquetes incluyen multi-caja sin costo adicional y sin letra chica.",
  },
  {
    q: "¿Y si ninguno de los 4 planes encaja con mi negocio?",
    a: "Arma un plan a la medida — cuéntanos qué necesitas y te preparamos una propuesta personalizada.",
  },
];
