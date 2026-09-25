# Registro de horas e invoices

## Descripción

Aplicación personal para llevar el registro de horas trabajadas y generar las invoices que se presentan al cliente.

El trabajo se organiza jerárquicamente: un **cliente** contrata servicios, ese trabajo se reparte en **proyectos** (las marcas: cnet, zdnet, pcmag, extremetech, mashable, askmen), cada proyecto agrupa **epics**, y cada epic contiene **tickets** (issues). El registro diario se hace mediante **entries**: cada entry asocia un ticket con una fecha, una cantidad de horas y una descripción del trabajo realizado.

Al cierre de cada periodo se genera una **invoice** que agrega las horas del periodo y las multiplica por la tarifa acordada.

---

## User stories

### Registro diario
> Como consultor, quiero registrar las horas que trabajé en cada ticket durante el día, para tener un respaldo detallado de mi trabajo al momento de facturar.

### Alta de tickets
> Como consultor, quiero dar de alta tickets manualmente o importándolos desde uno o varios XML exportados de Jira, para no tener que transcribir a mano los tickets que ya existen en el sistema del cliente.

### Generación de invoice
> Como consultor, quiero generar un PDF de invoice a partir de las horas registradas en un periodo, para presentárselo al cliente sin calcular totales a mano.

### Mejora de descripciones
> Como consultor cuya lengua materna es el español, quiero reescribir las descripciones de mi trabajo en inglés formal, para que el entregable al cliente tenga un tono profesional consistente.

### Pronóstico de ingresos
> Como consultor, quiero ver cuántas horas se esperan de cada mes y cuánto representan a mi tarifa, para saber con qué ingreso puedo contar sin sacar la cuenta a mano cada vez.

---

## Modelo conceptual

### Issuer (emisor)
Datos de quien emite las invoices. Es único en el sistema y se configura una sola vez.

| Campo | Descripción |
|---|---|
| `name` | Nombre completo del emisor |
| `addressLine` | Dirección |
| `postalCode` | Código postal |
| `city` | Ciudad |
| `state` | Departamento / estado |
| `country` | País |
| `email` | Correo de contacto |
| `phone` | Teléfono de contacto |

### Client
El cliente al que se le factura.

| Campo | Descripción |
|---|---|
| `name` | Razón social |
| `addressLines` | Dirección, puede ocupar varias líneas |
| `city` | Ciudad |
| `country` | País |
| `taxId` | Identificador fiscal (RUC u equivalente) |
| `hourlyRate` | Tarifa por hora acordada |
| `currency` | Moneda de la tarifa |
| `paymentLagMonths` | Meses entre el mes trabajado y el mes en que se cobra. Por defecto **0**. Ver `desfase_de_cobro.md` |

> En v1 existe un único cliente (Coderfull, S.A.). Se modela como entidad —y no como configuración— para que dar de alta un segundo cliente sea agregar una pantalla y no migrar `Project` e `Invoice`. La interfaz de v1 no muestra selector de cliente: asume el único existente.

### Project
Una marca o línea de trabajo dentro del cliente.

| Campo | Descripción |
|---|---|
| `client` | Cliente al que pertenece |
| `name` | Nombre visible (ej. "CNET") |
| `code` | Identificador corto (ej. "cnet") |
| `isActive` | Si sigue recibiendo trabajo nuevo |

### Epic
Agrupación de tickets dentro de un proyecto.

| Campo | Descripción |
|---|---|
| `project` | Proyecto al que pertenece |
| `name` | Nombre del epic |
| `jiraKey` | Clave del epic en Jira, si vino de una importación |

### Ticket
Unidad de trabajo. Siempre pertenece a un epic.

| Campo | Descripción |
|---|---|
| `epic` | Epic al que pertenece |
| `title` | Título del ticket, tal cual viene de Jira (incluye el prefijo de marca) |
| `jiraKey` | Clave en Jira (ej. "CNG-1683"), si aplica |
| `source` | Origen: `manual` o `jira` |
| `status` | Estado libre, informativo |
| `issueType` | Tipo de issue en Jira (ej. "Tarea") |
| `priority` | Prioridad en Jira (ej. "P1") |
| `assignee` | Persona asignada en Jira |
| `url` | Enlace al ticket en Jira |
| `components` | Componentes del ticket en Jira (puede haber varios). Informativo: su significado lo decide cada proyecto de Jira, así que no determina el proyecto destino |

### Entry
Registro de trabajo de un día sobre un ticket.

| Campo | Descripción |
|---|---|
| `ticket` | Ticket trabajado |
| `date` | Fecha del trabajo |
| `hours` | Horas dedicadas. Por defecto **8** |
| `shortDescription` | Descripción breve del trabajo (requerida) |
| `longDescription` | Descripción ampliada (opcional) |
| `invoice` | Invoice que ya cobró este entry, si existe |

### Invoice
Documento que se le presenta al cliente.

| Campo | Descripción |
|---|---|
| `number` | Correlativo con formato `INV-00010` |
| `client` | Cliente facturado |
| `periodStart` / `periodEnd` | Rango de fechas cubierto |
| `periodLabel` | Etiqueta legible del periodo (ej. "Mar 2025") |
| `purchaseOrder` | Número de orden de compra del cliente |
| `issuedAt` | Fecha de emisión |
| `hourlyRate` | Tarifa aplicada (se congela al emitir) |
| `totalHours` | Suma de horas de los entries incluidos |
| `totalAmount` | `totalHours` × `hourlyRate` |
| `status` | `draft` o `issued` |

### Settings (configuración)
Preferencias de uso de la aplicación. Es única en el sistema; mientras no se guarde nada, rigen los valores por defecto.

| Campo | Descripción |
|---|---|
| `worksWeekends` | Si se trabaja sábado y domingo. Por defecto **no** |

---

## Reglas de negocio

1. **Horas por defecto.** Un entry nuevo se crea con 8 horas; el usuario puede modificarlo.
2. **Múltiples entries por día.** Un mismo día admite varios entries sobre distintos tickets. Lo habitual es que sumen 8 horas.
3. **El total diario se advierte, no se bloquea.** Si los entries de un día no suman 8 horas, la aplicación lo señala visualmente pero permite guardar. Hay días legítimos de más o menos horas.
4. **Un ticket siempre pertenece a un epic.** No existen tickets huérfanos. Si una importación trae un ticket sin epic asociado, se le asigna el epic `General` del proyecto.
4.1. **El proyecto destino de una importación se deduce, no se adivina.** La deducción es por ticket, por lo que un lote puede mezclar marcas y cada ticket llega a su proyecto. Se consultan dos fuentes, en orden:

1. El campo **`Brand`** del ticket en Jira, que nombra la marca explícitamente. Es un multiselect, así que puede traer varias.
2. El **prefijo de marca del summary**, cuando el campo `Brand` viene vacío o nombra una marca desconocida. No todos los proyectos de Jira definen ese campo. Un summary puede apilar prefijos (ej. `WP | ZDNET | …`, donde `WP` es la plataforma): se evalúa cada segmento inicial en orden.

Gana el primer candidato que nombre un proyecto conocido. El campo `Brand` va primero porque lo declara Jira, mientras que el prefijo es solo una convención de escritura que a menudo empieza por la plataforma y no por la marca (`WP | Move Offer Group…`). Los **componentes no se usan para deducir el proyecto**: su significado lo decide cada proyecto de Jira (en uno son la marca, en otro un área funcional como `Demand` o `Platform`), así que no son una fuente fiable. Para los tickets en los que ninguna fuente coincide con un proyecto, el sistema no elige por su cuenta: se le pide al usuario el destino de cada uno de esos tickets, que no tienen por qué compartir proyecto.
5. **La tarifa se congela al emitir.** La invoice guarda la tarifa que estaba vigente al emitirse; cambiar la tarifa del cliente después no altera invoices ya emitidas.
6. **Correlativo secuencial.** El número de invoice se asigna automáticamente y no se reutiliza, ni siquiera si una invoice en borrador se elimina.
7. **Un entry se cobra una sola vez.** Una vez que un entry queda asociado a una invoice emitida, no puede incluirse en otra ni editarse.
8. **Una sola línea en la invoice.** El documento presenta el trabajo del periodo como un único concepto: "Consulting services provided in {periodLabel}", con la cantidad total de horas. El detalle por ticket es respaldo interno, no va en el PDF.
9. **La IA nunca sobrescribe sin revisión.** El texto mejorado se le presenta al usuario junto al original; el usuario decide si lo acepta.
10. **El periodo de facturación es un mes calendario.** Una invoice cubre del primer al último día de un mes. El usuario elige mes y año; el rango de fechas y la etiqueta legible (ej. "Mar 2025") se derivan de esa selección.
11. **Un mes se factura una sola vez por cliente.** No pueden coexistir dos invoices emitidas para el mismo cliente y el mismo mes.
12. **La semana laboral es configurable y por defecto va de lunes a viernes.** Con los fines de semana desactivados: "Día siguiente" salta del viernes al lunes (y "Día anterior", del lunes al viernes); el resumen semanal omite sábado y domingo; el calendario los pinta en gris; y la meta semanal es de 5 días completos. Al activarlos, la semana pasa a tener 7 días laborables y una meta de 7 días completos.
13. **El ajuste no oculta trabajo ya registrado.** Un sábado o domingo con horas sigue apareciendo en el resumen semanal, marcado como no laborable, y sus horas cuentan en los totales de la semana y en la facturación. La configuración decide qué se espera, no qué es válido: registrar horas en un día no laborable es legítimo y no se advierte como día incompleto.
14. **El pronóstico se calcula del calendario, no de lo registrado.** Un mes prevé un día completo (8 h) por cada día laborable suyo, valorado a la tarifa vigente del cliente. La semana laboral configurada es lo único que se descuenta: **feriados y vacaciones no están modelados**, así que la cifra es un techo, no una promesa. Lo ya registrado no altera el pronóstico; solo se compara contra él para mostrar el avance del mes en curso.
15. **El horizonte del pronóstico es de 12 meses, empezando por el mes en curso.** El mes en curso además se muestra como dato rápido en la vista del día. Cambiar la tarifa del cliente o la semana laboral recalcula el pronóstico completo, porque no se guarda: se deriva cada vez.
16. **Los meses flojos se señalan, no se dejan deducir.** Los montos mensuales caen en una franja estrecha (varían solo por cuántos días laborables trae cada mes), así que un gráfico de montos no basta para verlos. El pronóstico se presenta en dos vistas, cada una respondiendo una pregunta distinta:

    1. **Cuánto paga cada mes** — columnas sobre una escala que arranca en cero. Dice la verdad incómoda: los meses se parecen bastante entre sí.
    2. **Cuánto se aparta cada mes de uno promedio** — barras divergentes centradas en cero. Es donde el déficit se ve, porque la escala ya no está dominada por el monto absoluto.

    Además se nombra por escrito cuál es el mes más flojo y por cuánto, para que la información no dependa solo del color.
17. **El mes de cobro se deriva del cliente, no se guarda.** Cada monto proyectado o facturado nombra el mes en que se espera cobrarlo: mes trabajado más el desfase del cliente. La invoice sigue cubriendo el mes trabajado y su PDF no cambia. Detalle en `desfase_de_cobro.md`.

---

## Flujos

### Happy path — registrar el día

1. El usuario abre la vista del día.
2. Selecciona un ticket (buscando por clave o título).
3. El sistema propone 8 horas y, como descripción breve, el título del ticket sin el prefijo de marca. Si el usuario ya había escrito algo, no se sobrescribe.
4. Ajusta las horas y la descripción si corresponde, y opcionalmente escribe la ampliada.
5. Guarda. El entry aparece en la lista del día con el total acumulado actualizado.

### Happy path — importar tickets desde Jira

1. El usuario sube uno o varios archivos XML exportados desde Jira. Los archivos se leen como un solo lote: si un issue aparece en más de un archivo, se importa una sola vez (gana su primera aparición) y la vista previa indica cuántos repetidos se omitieron.
2. El sistema lo interpreta y **deduce el proyecto de cada ticket** a partir de su campo `Brand` en Jira y, si no lo trae, del prefijo de marca de su summary (`CNET | …` → proyecto CNET). Un lote puede mezclar marcas: cada ticket se agrupa bajo su proyecto.
3. Muestra una vista previa agrupada por proyecto destino: tickets nuevos, tickets ya existentes, epics que se crearían, y las personas asignadas presentes en los archivos. Si hay tickets cuya marca no coincide con ningún proyecto, forman un grupo aparte donde el usuario elige el proyecto de cada ticket por separado.
4. El usuario revisa los grupos, asigna proyecto a cada ticket sin marca reconocida (si los hay) y, si quiere, filtra por assignee para importar solo sus tickets. No se puede confirmar mientras queden tickets sin proyecto.
5. Confirma. Todos los grupos se escriben en una sola transacción: los tickets nuevos se crean y los existentes se actualizan sin duplicarse.

**Cómo se resuelve el epic.** El export trae dos datos distintos: `<parent>` con la clave del epic (`CNG-1404`) y el custom field de epic link con su nombre (`CNET | Launch Issues`). El sistema usa la clave para identificarlo y el nombre para mostrarlo. Si un epic ya existía solo por nombre, la importación le completa la clave.

### Happy path — generar la invoice

1. El usuario elige el mes a facturar.
2. El sistema muestra los entries del mes sin facturar, el total de horas y el monto calculado.
3. El usuario completa el número de orden de compra y la fecha de emisión.
4. Genera la invoice en estado borrador y previsualiza el PDF.
5. Confirma la emisión. La invoice pasa a `issued`, se le asigna el correlativo y sus entries quedan bloqueados.

### Happy path — mejorar una descripción con IA

1. El usuario escribe la descripción en español o en inglés informal.
2. Solicita la mejora, indicando si quiere reescritura formal, traducción al inglés, o ambas.
3. El sistema muestra el texto propuesto junto al original.
4. El usuario acepta, descarta, o edita antes de aceptar.

---

## Sad paths

| Escenario | Comportamiento esperado |
|---|---|
| Se registra un entry con 0 o menos horas | Se rechaza con un mensaje claro |
| Se registran más de 24 horas en un mismo día | Se rechaza: es un error de captura |
| Se intenta editar un entry ya facturado | Se bloquea, indicando en qué invoice quedó incluido |
| El XML de Jira está corrupto o no tiene el formato esperado | La importación se aborta completa —ningún archivo del lote se escribe—, se indica cuál archivo falló y se explica qué se esperaba |
| El XML trae tickets ya existentes | Se actualizan en lugar de duplicarse; la vista previa lo indica antes de confirmar |
| Se genera una invoice para un periodo sin entries | Se impide, indicando que no hay trabajo que facturar |
| Se genera una invoice de un mes ya facturado | Se impide y se indica el número de la invoice existente |
| El servicio de IA no responde o falla | La descripción original se conserva intacta; se informa el error y se permite reintentar |
| Falta configurar los datos del emisor al generar una invoice | Se impide la emisión y se dirige al usuario a completarlos |

---

## Contenido del PDF

El documento reproduce la estructura ya en uso:

- **Encabezado:** título "Invoice" y número correlativo.
- **Bloque del emisor:** nombre, dirección, código postal y ciudad, departamento, país, email, teléfono.
- **Bloque de metadatos:** periodo, número de orden de compra, fecha de emisión.
- **Bloque "Bill To":** razón social del cliente, dirección completa, ciudad, país e identificador fiscal.
- **Tabla de conceptos:** columnas Item, Quantity, Rate, Amount, con una única fila.
- **Total** al pie.

---

## Enfoque de pruebas

**Cálculo y reglas de negocio**
- El total de una invoice es la suma de horas de sus entries por la tarifa congelada.
- El correlativo avanza y no se reutiliza tras eliminar un borrador.
- Un entry facturado no admite edición ni reasignación a otra invoice.
- Un día con horas fuera de lo esperado se marca pero se guarda; uno con horas inválidas se rechaza.

**Importación de Jira**
- Un XML válido con tickets nuevos los crea con su clave, título y epic.
- Un XML con tickets ya existentes los actualiza sin duplicar.
- Un XML malformado no deja registros parciales.

**Generación del PDF**
- Todos los campos del emisor, del cliente y del periodo aparecen en el documento.
- Los montos se formatean como moneda con dos decimales y separador de miles.

**Integración con IA**
- Una falla del servicio deja intacto el texto original.
- El texto propuesto se presenta para revisión y nunca se guarda automáticamente.

---

## Fuera de alcance (v1)

- Autenticación y multiusuario: la aplicación corre localmente para un solo usuario.
- Múltiples monedas dentro de una misma invoice.
- Registro de pagos y conciliación. (El *mes esperado* de cobro sí está modelado; ver `desfase_de_cobro.md`.)
- Sincronización bidireccional con Jira (la importación es unidireccional).
- Reportes analíticos más allá de los totales por periodo.
