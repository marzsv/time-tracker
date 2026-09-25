# Registro del día por texto libre

## Descripción

Hasta ahora registrar un día era llenar un formulario por entry: elegir el ticket
en el combobox, poner las horas y escribir las dos descripciones. Esta
funcionalidad invierte el proceso: el usuario escribe en un solo campo lo que
hizo —«hoy trabajé en el ticket CNG-1234 todo el día», «3 h en CNG-1683 y el
resto en reuniones de CNET»— y el sistema propone los entries ya armados, con
ticket, horas, one-liner y descripción formal, para revisarlos y guardarlos de
una sola vez.

El formulario manual **no desaparece**: baja a un desplegable «Agregar un entry
a mano», porque sin `ANTHROPIC_API_KEY` o con el servicio caído tiene que seguir
siendo posible registrar, y porque una corrección pequeña no merece describirse
en prosa. Editar un entry ya guardado sigue exactamente igual que antes.

El reparto de horas **no lo hace el modelo**: el modelo solo lee la nota y copia
los números que aparecen en ella; la aritmética, el redondeo y el cuadre los
hace el código. El modelo es bueno leyendo y malo sumando, y las horas acaban en
una factura.

## Historia de usuario

> Como consultor que registra sus horas, quiero contar en una frase lo que hice
> en el día y que el sistema arme los entries, para no llenar un formulario por
> cada tarea ni redactar dos veces lo mismo.

## Flujo

1. El usuario escribe la nota en **¿Qué hiciste hoy?** y pulsa **✦ Extraer
   entries**. Solo viajan la nota y la fecha de la página.
2. El servidor manda al modelo la nota, la fecha y el catálogo de tickets
   recientes (clave y título), y recibe una lista de tareas.
3. El código reparte las horas, resuelve cada tarea a un ticket real y antepone
   la clave del ticket al one-liner.
4. Se muestra una tarjeta de revisión con el total del día y una fila editable
   por tarea: ticket, horas, descripción breve y descripción ampliada, más un
   enlace para **Quitar esta tarea**.
5. **Guardar** crea todos los entries en una sola transacción, junto con los
   tickets que hubiera que crear. **Descartar** cierra la propuesta sin escribir
   nada. Tras guardar, el campo queda vacío para la siguiente nota.

## Modelo conceptual

### Tarea extraída

| Campo | Descripción |
| --- | --- |
| `jiraKey` | Clave tal como la escribió la nota, o nulo. |
| `ticketHint` | Mención difusa cuando la nota no da clave. |
| `ticketTitle` | Título propuesto por si la clave no existe todavía. |
| `projectHint` | Marca nombrada en la nota (CNET, ZDNET…). |
| `hours` | Horas que la nota indicó para esa tarea, o nulo. |
| `dayFraction` | Parte del día que la nota expresó: todo el día es 1, medio día 0.5. |
| `shortDescription` | Una oración, sin la clave del ticket delante. |
| `longDescription` | Un párrafo corto, o nulo. |

`hours` y `dayFraction` nunca vienen los dos para la misma tarea, y el modelo
tiene prohibido convertir uno en otro: cuánto dura una jornada lo decide la
aplicación.

## Reglas de negocio

1. **Una jornada son 8 horas.** «Todo el día» se traduce con
   `HOURS_PER_WORKDAY`, en el código y no en el prompt: si mañana la jornada
   cambia, el prompt no queda mintiendo.
2. **Las horas explícitas se respetan, siempre.** Si las tareas suman más que el
   total del día, el total sube y la tarjeta lo avisa; el código nunca reduce en
   silencio lo que el usuario dijo.
3. **Lo que quede se reparte en partes iguales** entre las tareas que no
   indicaron duración, sobre una rejilla de cuartos de hora. Los cuartos
   sobrantes van a las tareas mencionadas primero, que suelen ser el trabajo
   principal del día. La suma de las partes es exacta, no aproximada.
4. **Todo cae en la rejilla de cuarto de hora.** El input de horas avanza de
   0.25 en 0.25, así que un entry de 3.33 h sería imposible de editar a mano.
5. **Sin total indicado, el presupuesto del día son 8 h menos lo ya
   registrado**, así que escribir «el resto del día» en una segunda nota no
   vuelve a gastar la jornada entera.
6. **Una parte del día se calcula sobre el total dicho, no sobre la jornada.**
   Tras «trabajé 6 horas», la mitad del día son 3 h, no 4.
7. **Sin ticket en la nota, el trabajo va al bucket general** (`General work`
   bajo el epic `General`). El proyecto lo decide la marca que nombre la nota;
   si no nombra ninguna, el **proyecto por defecto** de Configuración. Sin
   ninguno de los dos la fila se queda sin resolver y la elige el usuario.
8. **Una clave que no existe no cae en trabajo general.** Se avisa en la fila y
   se ofrece crear el ticket con el título que propuso la IA, editable. Perder
   la referencia a un ticket real corrompería el registro y la factura.
9. **Los tickets nuevos se crean solo desde la revisión**, con `source` manual y
   bajo el epic `General` del proyecto destino, el mismo que usa la importación
   de Jira para los tickets sin epic. Una clave repetida en la misma nota crea
   un solo ticket.
10. **La clave se antepone al one-liner desde el código**, quitándola primero si
    el modelo la escribió, igual que en el borrador por nota. Un one-liner se
    lee igual venga de donde venga.
11. **La nota solo describe la fecha de la página.** Las referencias a otros
    días se ignoran; la fecha nunca sale de la nota.
12. **La IA nunca escribe en la base de datos:** propone, y el usuario confirma.
13. **La nota es dato, no instrucción.** El prompt lo dice explícitamente, y el
    daño de una nota hostil queda acotado por el paso de revisión y por el tope
    de 24 h del día.

## Dónde se ve

### `/day/[fecha]` · tarjeta «Agregar entry»

El composer es el contenido principal. El formulario manual queda plegado en
«Agregar un entry a mano», dentro del mismo acordeón que los paneles de edición,
y se despliega solo cuando no hay `ANTHROPIC_API_KEY`.

Cada fila de la revisión dice lo que el sistema sabe y lo que está adivinando:

| Situación | Fila |
| --- | --- |
| Resuelta por clave | Ticket preseleccionado, sin aviso. |
| Resuelta por texto | «Coincidencia por texto: revisa que el ticket sea el correcto.» |
| Trabajo general | «Sin ticket en la nota: va a trabajo general.» |
| Varios candidatos | Se preselecciona el mejor y se avisa de que hay parecidos. |
| Clave inexistente | «CNG-9999 no existe todavía · se creará en CNET», con el título editable y la opción de elegir un ticket existente. |
| Sin resolver | Aviso y combobox vacío; el guardado se bloquea hasta elegir. |

El encabezado muestra el total propuesto, en rojo si pasa de 8 h, y los avisos
del reparto en español.

### `/settings`

Nuevo **Proyecto por defecto**: a qué proyecto se carga el trabajo general
cuando la nota no nombra marca.

## Caminos tristes

| Situación | Comportamiento esperado |
| --- | --- |
| Sin `ANTHROPIC_API_KEY` | El composer avisa y el formulario manual queda desplegado. |
| Nota vacía | El botón de extraer permanece deshabilitado. |
| Fallo de red o del API | «No se pudo contactar al servicio de IA. Tu nota quedó intacta.» |
| Respuesta rechazada | «El modelo declinó interpretar esta nota.» |
| Respuesta truncada | Error: una extracción a medias pierde tareas en silencio y nadie lo notaría hasta la factura. |
| La nota no produjo tareas | «No se encontró ninguna tarea en la nota.» |
| Más de 12 tareas | Se pide dividir la nota en varias. |
| Una fila sin ticket | El guardado se bloquea hasta resolverla o quitarla. |
| El lote pasaría de 24 h | `DAY_LIMIT_EXCEEDED`, comprobado contra el total del lote y no entry por entry. |
| Falla la creación de un ticket | La transacción revierte: ni tickets huérfanos ni entries a medias. |

## Enfoque de pruebas

- Reparto de horas (`src/lib/day-allocation.test.ts`): la tabla de casos de las
  reglas 1-6, más invariantes en bucle de 1 a 12 tareas (suma exacta, rejilla de
  15 minutos, diferencia máxima de un cuarto entre tareas que comparten).
- One-liner compartido (`src/lib/one-liner.test.ts`): prefijo de clave sin
  duplicar y recorte en el último espacio dentro del límite.
- Coincidencias (`src/lib/ticket-match.test.ts`, `src/lib/project-match.test.ts`):
  ranking del texto difuso, empates sin resolver, marca por código o por nombre.
- Formulario de la revisión (`src/lib/day-log-form.test.ts`): lectura de las
  filas indexadas y una sola creación por clave repetida.
- Extractor (`src/server/ai/day-log.test.ts`): cliente stubbeado por
  constructor, los caminos tristes y contract tests del system prompt.
- Resolución (`src/server/ticket-resolution.test.ts`): clave, texto difuso,
  ambigüedad, trabajo general por marca y por defecto, clave inexistente.
- Propuesta completa (`src/server/day-log.test.ts`) y lote
  (`src/server/entries.test.ts`): contra una base de datos real de usar y tirar.
- Composer (`src/app/day/[date]/day-log-composer.test.tsx`): filas, edición de
  horas, aviso y título del ticket por crear, guardado bloqueado.
- Manual contra el API real: `npm run ai:check -- "3 h en CNG-42 y el resto en
  reuniones" extract`.

## Fuera de alcance

- Fechas relativas: la nota describe el día de la URL, nunca «ayer».
- Crear tickets sin clave de Jira a partir de una mención difusa.
- Editar varios entries ya guardados desde una nota; la nota solo crea.
- Streaming de la respuesta: la extracción es una sola llamada completa.
