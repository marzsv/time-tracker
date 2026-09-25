# Entry con IA: descripción formal y one-liner copiable

## Descripción

Dentro del formulario de entry —hoy el camino manual y el de edición, ver
`registro_por_texto_libre.md` para el registro principal— el usuario puede
escribir una nota vaga de lo que estuvo haciendo y pedirle a la IA que genere,
en una sola llamada:

1. **Una descripción formal** en inglés (1–3 oraciones), destinada a la
   "Descripción ampliada" del entry.
2. **Un one-liner** en inglés (una sola oración, ≤ 200 caracteres), destinado a
   la "Descripción breve" del entry y pensado para pegarse tal cual en el
   sistema de time-tracking que revisa el empleador para hacer los pagos.
   Cuando el ticket seleccionado tiene clave Jira, el one-liner **siempre**
   abre con `CLAVE: ` (p. ej. `CNG-1683: …`): el prefijo lo antepone el código,
   no el modelo, así que el formato está garantizado. El título del ticket se
   envía al modelo para que la oración sea específica y no vaga; en tickets
   manuales sin clave no se antepone nada.

El one-liner siempre ofrece un botón **Copiar** al portapapeles: en la tarjeta
de sugerencia antes de guardar, y junto a cada entry ya guardado en la lista
del día.

## Historia de usuario

> Como consultor que registra sus horas, quiero escribir una nota rápida de lo
> que hice y obtener una versión formal y un one-liner listos, para no redactar
> dos veces lo mismo y poder pegar el one-liner en el sistema de mi empleador.

## Flujo

1. El usuario selecciona el ticket y escribe una nota vaga en el campo **Nota
   para la IA**, propio del asistente. La nota nunca vive en las descripciones
   del entry: en el formulario de edición esas llegan precargadas con los
   textos guardados, y redactar desde ellas describiría el trabajo anterior en
   vez de la nota de hoy. El campo no viaja con el submit ni se guarda.
2. Pulsa **✦ Generar descripción formal + one-liner**. El cliente envía solo
   la nota, el id del ticket y la fecha del entry; el servidor relee de la base la
   clave y el título del ticket, junto con los entries de los últimos 5 días
   registrados en **ese mismo ticket** (su descripción formal y su one-liner
   ya guardados), y todo eso se envía al modelo como contexto. Al volver la
   respuesta, el código antepone la clave al one-liner (quitándola primero si
   el modelo la incluyó, para no duplicarla).
3. Se muestra una tarjeta con ambos textos:
   - La descripción formal.
   - El one-liner con su botón **Copiar** (confirma con "Copiado ✓").
4. **Usar en el entry** vuelca el one-liner en la descripción breve y la formal
   en la ampliada; **Descartar** cierra la tarjeta sin tocar nada. La nota se
   conserva en su campo, así que regenerar vuelve a partir de ella y no de la
   salida anterior de la IA.
5. Tras guardar, cada entry de la lista del día muestra **Copiar** junto a su
   descripción breve, para recuperar el one-liner en cualquier momento.

## Reglas

- Dentro del formulario, el borrador es la única forma de redactar un entry con
  IA: no hay reescritura por campo. Para registrar el día entero de una vez
  existe el composer de texto libre (`registro_por_texto_libre.md`), que redacta
  ambos textos de cada tarea con las mismas reglas y comparte con esta función
  el prefijado de la clave y el recorte del one-liner (`src/lib/one-liner.ts`). Su salida va en inglés estadounidense y sin guiones dobles (em
  dashes ni `--`); se puntúa con comas, dos puntos u oraciones separadas.
- La IA nunca escribe en la base de datos: solo propone; el usuario decide.
- Se preservan identificadores técnicos y referencias a tickets tal cual; el
  modelo no inventa trabajo no descrito y evita frases vagas ("various fixes",
  "made improvements").
- Los entries recientes del mismo ticket (ventana de 5 días antes de la fecha
  del entry, el día mismo excluido) son **solo contexto de continuidad**: dan
  terminología consistente y evitan repetir la misma redacción dos días
  seguidos, pero los textos generados describen únicamente la nota de hoy;
  nunca se atribuye a hoy trabajo de días anteriores. Sin ticket seleccionado
  o sin entries recientes, el prompt queda como antes.
- El one-liner (ya con la clave antepuesta) se recorta en el último espacio
  dentro del límite de 200 caracteres de la descripción breve si se excede.
- Sin `ANTHROPIC_API_KEY` la función degrada con un mensaje claro; el resto del
  formulario sigue funcionando.

## Caminos tristes

- **Fallo de red / API**: se muestra "No se pudo contactar al servicio de IA" y
  el texto original queda intacto.
- **Respuesta rechazada (refusal)**: "El modelo declinó redactar este texto."
- **Respuesta truncada (max_tokens)**: se trata como error; nunca se muestra
  medio borrador como si estuviera terminado.
- **Respuesta vacía**: se trata como error.
- **Nota vacía**: el botón de generar permanece deshabilitado.

## Pruebas

- Unitarias del generador (`src/server/ai/entry-draft.test.ts`): borrador
  correcto, contexto del ticket, contexto de entries previos del ticket,
  recorte del one-liner, entradas vacías y los cuatro caminos tristes.
- De la consulta (`src/server/entries.test.ts`): la ventana de entries previos
  respeta el ticket, el rango de fechas y el orden (más reciente primero).
- De componente (`entry-draft-assistant.test.tsx`): render de ambos textos,
  aplicar al formulario, copiar al portapapeles, error visible y botón
  deshabilitado sin fuente.
- Manual contra el API real: `npm run ai:check -- "texto vago" draft`.
