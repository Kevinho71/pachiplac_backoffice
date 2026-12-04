# Motor de corte: falencias y observaciones

Fecha: 2026-12-04. Alcance: `packages/optimizer`, el validador de `packages/shared` y cómo los
usan el editor y el backend.

Cada punto indica su origen: **medido** (se ejecutó el motor), **código** (se ve al leerlo) o
**taller** (depende de cómo se corta en la práctica y hay que confirmarlo).

## Cómo funciona, en corto

1. Prueba una lista fija de órdenes de piezas (por área, lados y 8 mezclas con semilla).
2. Cada orden se empaqueta en guillotina libre (rectángulos libres) o en dos etapas (tiras).
3. Cada hoja entera intenta bajar a media.
4. Elige por menor costo en medias, luego mayor retazo, luego menos cortes.
5. La secuencia de cortes y el retazo se calculan a partir de las piezas ya ubicadas.

## Mediciones

80 pedidos aleatorios de 4 a 39 piezas (150–1199 × 100–699 mm), hoja 2750 × 1830, kerf 4,
refilado 5. La cota por área es un mínimo teórico que en general no se puede alcanzar.

| | Guillotina libre | Dos etapas |
|---|---|---|
| Medias hojas gastadas | 257 | 451 |
| Cota por área | 235 | 235 |
| Exceso sobre la cota | 9 % | 92 % |
| Cortes por pieza | 1,98 | 1,97 |
| Pedidos donde otra semilla (de 5) cambia el costo | 1 de 80 | 17 de 80 |

Tiempo en guillotina libre, equipo de desarrollo: 20 piezas 60 ms, 150 piezas 0,4 s,
400 piezas 1,4 s, 1000 piezas 5 s.

## A. Pueden afectar al taller o al cobro

Conviene resolverlos o confirmarlos antes de producción.

### A1. El refilado no figura en la secuencia de cortes (medido)

La secuencia empieza sobre la superficie ya refilada: no incluye los cortes de los bordes de la
hoja, y las posiciones se miden desde el borde refilado. Quien mida desde el borde de fábrica
quedará corrido 5 mm.
**Propuesta:** listar el refilado como cortes previos o rotular claramente el origen de medida.

### A2. La media hoja no descuenta el corte que la divide (código, taller)

Una media se calcula como la mitad exacta (1830 → 915). Al partir una hoja con una sierra de
4 mm quedan unos 913 mm. Una pieza de 905 (el máximo que el motor admite en esa media) entra si
solo se refila el borde de fábrica, pero no si se refilan también los bordes recién cortados.
**Confirmar:** cómo se preparan las medias y de cuánto salen.

### A3. El backend confía en los parámetros del cliente (código)

Comprueba que cada hoja sea cortable con el kerf y refilado **que envía el navegador**; un kerf 0
pasa la validación. Tampoco compara la hoja entera con las medidas del material, ni sabe qué
piezas se pidieron, así que no detecta piezas faltantes.
**Propuesta:** fijar kerf y refilado mínimos por sucursal y contrastar `hoja_entera` con la
lámina, permitiendo excepciones explícitas.

### A4. La hoja impresa no indica medidas de corte (código)

El dibujo muestra cada corte con su número, pero no la distancia en mm a la que va. Quien corta
debe deducirla de las medidas de las piezas.
**Propuesta:** añadir una lista numerada: orientación, medida y sobre qué tablero se hace.

### A5. El orden de los cortes no está pensado para la sierra (código, taller)

En guillotina libre se elige la división más equilibrada por área y se recorre cada parte hasta
el final. Es ejecutable, pero puede obligar a girar el tablero muchas veces o a apartar partes.
**Confirmar** con una hoja impresa qué orden prefiere quien corta.

### A6. No hay comparación con trabajos reales (código)

Los 7 casos de `__fixtures__/trabajos-reales.ts` son provisionales. No se puede afirmar que el
motor iguale o mejore a SketchCut.
**Propuesta:** cargar de 5 a 10 trabajos ya cortados, con las medias que gastaron.

## B. Aprovechamiento de material

### B1. Dos etapas gasta mucho más (medido)

Cada tira admite un solo ancho. Con anchos variados casi cada pieza abre su propia tira.
Reordenar el reparto de tiras entre hojas se probó y no mejoró.
**Propuesta:** permitir piezas más angostas dentro de una tira (un corte más por pieza). Es una
decisión de taller. Hasta entonces, usar guillotina libre por defecto.

### B2. La búsqueda es corta y heurística (medido, código)

Los intentos son fijos y no hay mejora iterativa. No garantiza el óptimo, y en dos etapas la
semilla cambia el costo en 17 de 80 pedidos.
**Propuesta:** más mezclas en dos etapas, o búsqueda local sobre el mejor resultado.

### B3. Decisiones locales al empaquetar (código)

- Una hoja nueva se elige mirando solo la primera pieza que no entró.
- En esa hoja se usa la primera orientación que cabe, no la que deja mejor sobrante.
- Dos etapas solo intenta la hoja actual; no vuelve a las anteriores.

### B4. La bajada a media es hoja por hoja (código)

Cada hoja entera intenta caber sola en una media. No redistribuye piezas entre dos hojas poco
usadas para ahorrar una.

## C. Retazos

### C1. El "retazo mayor" puede ser inservible (medido)

Se elige por área, sin ancho mínimo: puede informarse una tira de 2740 × 2 mm.
**Propuesta:** ignorar sobrantes por debajo de una medida útil.

### C2. Solo se informa uno y no se reutiliza (código)

El resto de sobrantes se calcula pero se descarta. No hay inventario de retazos ni se pueden
usar como hojas disponibles (idea a futuro de la especificación).

## D. Funciones que faltan

- **Mover piezas entre hojas y fijar posiciones** (especificación §6.3).
- **Veta:** `tiene_veta` se guarda en el catálogo, pero el dibujo del esquema no la muestra
  (reglas R3 y R4). La rotación es libre por decisión del negocio (R16); quien necesite respetar
  la veta debe desmarcar "rotar" pieza por pieza.
- **Varios tamaños de hoja** del mismo material en un cálculo: el editor ofrece uno.
- **Progreso y cancelación** en pedidos grandes: corre en un Web Worker sin aviso de avance.

## E. Límites técnicos

- Acepta medidas y kerf decimales; la especificación habla de milímetros enteros. El editor
  redondea las piezas, no el kerf, así que puede haber posiciones de corte con decimales.
- Una pieza que supera la superficie útil se devuelve en `noCaben` (por ejemplo 2745 × 1825 con
  refilado 5). El editor impide guardar el esquema de venta en ese caso.
- Los esquemas de versión 1 conservan su secuencia incompleta hasta reoptimizarlos.

## Corregido en diciembre de 2026

| Falencia | Efecto |
|---|---|
| Reabrir un esquema de media hoja | Cobraba el doble |
| Secuencia sin recortes del sobrante | Una pieza sola daba 0 cortes |
| "No rotar" se perdía al reabrir | Podía rotar piezas con veta |
| Retazo calculado aparte de los cortes | No coincidían |
| Límite por tiempo | Resultado distinto según el equipo |
| Dos etapas con piezas grandes | Fallaba el cálculo entero |
| Cinta de piezas que no caben | Metros inflados |
| Backend sin validar la guillotina | Aceptaba esquemas incortables |

## Orden sugerido

1. Confirmar en el taller A1, A2 y A5, con hojas impresas.
2. A4 y A3.
3. A6, para medir antes de optimizar más.
4. B1, si se usa dos etapas; después C1.
