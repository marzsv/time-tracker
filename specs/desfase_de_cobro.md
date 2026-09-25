# Desfase de cobro

## Descripción

El cliente no paga el mes en que se trabaja: lo devengado en un mes se cobra uno o más meses después (hoy, uno: lo de agosto entra en septiembre). Hasta ahora la aplicación solo conocía el **mes trabajado** —la fecha de cada entry y el periodo de cada invoice— y todo lo que muestra en dinero se lee como si se cobrara ese mismo mes.

Esta funcionalidad introduce el **desfase de cobro** como una condición comercial del cliente y lo usa para nombrar, en cada monto que la aplicación proyecta o factura, **el mes en que ese dinero entra**. No registra pagos ni conciliaciones: dice cuándo se *espera* cobrar, no si ya se cobró.

## User story

> Como consultor, quiero que el pronóstico y las invoices me digan en qué mes voy a cobrar cada monto, para planificar mi flujo de caja con el calendario real de pagos y no con el mes en que trabajé.

## Modelo conceptual

### Client

Se agrega un campo al cliente. Es una condición comercial, igual que la tarifa, y por eso vive ahí y no en `Settings` (que son preferencias de uso de la interfaz).

| Campo | Descripción |
|---|---|
| `paymentLagMonths` | Meses entre el mes trabajado y el mes en que se cobra. Entero entre 0 y 12. Por defecto **0**: la aplicación no asume que el cliente paga tarde |

### Mes de cobro (derivado)

El **mes de cobro** de un periodo es `mes trabajado + paymentLagMonths`, en meses calendario. Diciembre con desfase 1 se cobra en enero del año siguiente.

No se guarda en ningún lado. La invoice sigue cubriendo el mes trabajado —es lo que el cliente lee en el documento— y el mes de cobro se calcula cada vez que se muestra. Cambiar el desfase actualiza toda la interfaz de inmediato, incluso para invoices ya emitidas, porque el desfase describe cómo paga el cliente, no un dato del documento.

## Reglas de negocio

1. **El desfase es del cliente, no de la aplicación.** Se configura en la pantalla del cliente junto a la tarifa y la moneda. Con un segundo cliente, cada uno tendría el suyo.
2. **La invoice no cambia.** Ni su periodo, ni su etiqueta, ni el PDF mencionan el desfase. "Consulting services provided in Aug 2026" sigue siendo el documento de agosto.
3. **El mes de cobro se deriva, nunca se congela.** A diferencia de la tarifa, que se congela al emitir, el mes de cobro se recalcula con el desfase vigente. La razón: la tarifa es un acuerdo por periodo que puede cambiar; el desfase es la mecánica de pago del cliente y aplica igual a todo lo que se le facturó.
4. **Con desfase 0 la interfaz no habla de cobro.** Si el cliente paga el mismo mes, no hay nada que aclarar: el pronóstico y las invoices se ven como hasta ahora.
5. **Una invoice anulada no tiene mes de cobro.** Nunca fue ingreso.

## Dónde se ve

### Cliente (`/client`)

Pantalla nueva, gemela de "Emisor". Edita al único cliente de v1: razón social, identificador fiscal, dirección, ciudad, país, tarifa por hora, moneda y **desfase de cobro (meses)**. La tarifa se edita en la moneda del cliente (30.00), no en centavos. Guardar aplica a lo que venga; las invoices emitidas conservan su tarifa.

### Pronóstico (`/forecast`)

Con desfase mayor que cero la página ofrece **dos lecturas** de los mismos 12 meses, con un conmutador "Por mes trabajado / Por mes de cobro" que recuerda la elección en el navegador (como el ojo que oculta los montos). Con desfase cero solo existe la primera.

**Por mes trabajado** — la vista de siempre, con el mes de cobro añadido como texto:

- El subtítulo explica la regla: "El cliente paga un mes después: lo de Agosto de 2026 entra en Septiembre de 2026".
- El dato rápido del mes en curso indica en qué mes se cobra.
- Cada fila de la lista de meses termina con "cobro en {mes}".
- Los tooltips de ambas gráficas añaden "Se cobra en {mes}".
- La frase del mes más flojo indica cuándo se siente en la caja: febrero, con menos días laborables, se cobra en marzo.

Los montos, el promedio y los meses flojos no cambian: se corre la etiqueta, no el dinero.

**Por mes de cobro** — responde "¿cuánto me entra cada mes?". El eje es el mes en que el dinero llega; cada mes lo financia el mes trabajado `desfase` meses antes. La diferencia importante es **de dónde sale la cifra**, porque los primeros meses de la serie ya se trabajaron y no hay por qué proyectarlos:

| Mes trabajado | Fuente | Cifra |
|---|---|---|
| Ya terminó y tiene invoice viva (borrador o emitida) | **Facturado** | El total de la invoice; se nombra su correlativo, o "invoice en borrador" |
| Ya terminó y no tiene invoice | **Registrado** | Horas registradas × tarifa vigente, marcado "sin invoice" |
| Es el mes en curso | **En curso** | Horas registradas hasta hoy + un día completo por cada día laborable que falta del mes |
| Aún no llegó | **Pronóstico** | El techo del calendario, igual que en la otra vista |

Lo que se muestra:

- Dos datos rápidos con los dos próximos cobros ("Cobro · Agosto de 2026 — $4,800 — Julio de 2026 · INV-00012 · 160 h") y un tercero con el total a 12 meses, indicando cuántos meses son cifras reales.
- Una gráfica de columnas por mes de cobro. El color dice qué tan segura es la cifra, no qué mes es: azul para lo ya trabajado (facturado o registrado), ámbar para el mes en curso, gris para el pronóstico. La leyenda nombra los tres.
- La lista de meses con una etiqueta por fuente y la misma explicación de la cifra que usan los datos rápidos y el tooltip.

Aquí el mes flojo aparece donde duele: la columna corta de febrero se ve en marzo.

### Invoices (`/invoices` y detalle)

- En el listado, cada invoice viva (borrador o emitida) muestra "cobro en {mes}" junto a las horas y entries.
- En el detalle, el resumen incluye "Cobro esperado: {mes}". Para una invoice anulada muestra "—".

## Flujos

### Happy path — configurar el desfase

1. El usuario abre "Cliente".
2. Cambia "Desfase de cobro (meses)" a 1 y guarda.
3. Pronóstico, listado y detalle de invoices pasan a nombrar el mes de cobro.

### Happy path — leer el pronóstico en clave de caja

1. El usuario abre "Pronóstico" el 27 de agosto y elige "Por mes de cobro".
2. Ve que en agosto le entra la invoice de julio (cifra real), que en septiembre le entra agosto (152 h registradas + 2 días por trabajar) y que de octubre en adelante es pronóstico.
3. La elección queda recordada: la próxima visita abre en esa vista.

## Sad paths

| Situación | Comportamiento esperado |
|---|---|
| Se guarda un desfase negativo o con decimales | Se rechaza con mensaje; el desfase es un entero de meses ≥ 0 |
| Se guarda un desfase mayor que 12 | Se rechaza: un año de atraso ya es inaudito; más es un error de tipeo |
| Se guarda una tarifa de 0 o vacía | Se rechaza |
| Se guarda una moneda que no es un código de 3 letras | Se rechaza; el código se normaliza a mayúsculas antes de validar |
| No hay cliente (base sin seed) | La pantalla "Cliente" muestra el formulario vacío y al guardar lo crea |

## Enfoque de pruebas

- Con desfase 1 y hoy 27 de agosto, la serie de caja empieza en agosto financiado por julio; septiembre lo financia agosto en curso; octubre en adelante es pronóstico; enero de 2027 lo financia diciembre de 2026.
- Un mes trabajado con invoice viva toma el total de la invoice; sin invoice, las horas registradas × tarifa; ausente de los datos, cuenta como sin horas.
- El mes en curso suma las horas registradas más 8 h por cada día laborable posterior a hoy (el 27 de agosto de 2026 quedan 2: viernes 28 y lunes 31; el último día del mes quedan 0).
- El conmutador abre en "Por mes trabajado", cambia y recuerda la elección, ignora un valor guardado desconocido y sigue funcionando si el almacenamiento del navegador falla.
- La gráfica pinta una columna por mes con el color de su fuente y etiqueta el eje con el mes de cobro.

- Agosto con desfase 1 se cobra en septiembre; diciembre con desfase 1 se cobra en enero del año siguiente; desfase 0 devuelve el mismo mes.
- El mes de cobro cubre un mes calendario completo, como cualquier periodo.
- El pronóstico de un mes lleva la etiqueta de su mes de cobro, y coincide con la del mes trabajado cuando el desfase es 0.
- Guardar el cliente crea la fila la primera vez y luego la actualiza sin duplicarla; el desfase se persiste.
- Se rechazan desfases negativos, fraccionarios y mayores al máximo, tarifas no positivas y monedas mal formadas.

## Fuera de alcance

- Registrar pagos reales (`paidAt`), detectar atrasos o conciliar con el banco.
- Plazos en días (net-30, net-45): la aplicación razona en meses calendario y el caso real es exactamente "un mes".
- Un eje por mes de cobro en la gráfica de facturación histórica (`/invoices`).
- Descontar feriados o vacaciones de la proyección del mes en curso.
