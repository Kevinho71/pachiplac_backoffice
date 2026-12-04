# Estado actual y plan de refactorización

Fecha de análisis: 2026-12-03, rama `development` (commit `4c897d6`).
Línea base: 126 pruebas en 19 archivos, `typecheck` y `lint` sin errores.

## Documentos

| Documento | Estado |
|---|---|
| [`../README.md`](../README.md) | Vigente: puesta en marcha y convenciones |
| [`especificaciones.md`](especificaciones.md) | Vigente: reglas de negocio y diseño |
| `estado-actual.md` | Vigente: estado, defectos y plan |
| [`deprecated/`](deprecated/) | Reemplazados; solo como historial |

## Estado por fase

| Fase | Estado |
|---|---|
| 0 Base, 3 Catálogo e inventario, 4 Ventas, 5 Ingresos extra | Implementadas (ver defectos abajo) |
| 1 Optimizador | Implementado; faltan trabajos reales del dueño (los fixtures son provisionales) |
| 2 Editor | Implementado; falta mover piezas entre hojas y fijar posiciones |
| 6 PWA, CI y AWS | PWA y CI listos; falta ejecutar el despliegue |
| 7 Importación por foto | Pendiente |

## Defectos

### Corregidos en `fix/esquema-media-hoja-y-cortes`

1. Reabrir un esquema de media hoja duplicaba las medias cobradas.
2. La secuencia de cortes no recortaba el sobrante (una pieza sola daba 0 cortes).
3. Al reabrir un esquema se perdía la prohibición de rotar.

El JSON del esquema pasa a versión 2 (`hoja_entera` por sección, `puede_rotar` por pieza). Las
ventas guardadas en versión 1 conservan su secuencia de cortes incompleta hasta reoptimizarlas, no
recuperan `puede_rotar`, y si ya se re-guardaron con el defecto 1 hay que revisarlas a mano.

### Vistos en el código, sin prueba que los reproduzca

4. El backend no usa `@pachiplac/optimizer`: acepta posiciones y tipo de hoja enviados por el
   cliente sin validar la guillotina (la especificación §6 pide validar y recalcular).
5. La cinta colocada se identifica por el nombre del producto; renombrarlo rompe el cobro.
6. El número de nota es `max + 1`: dos altas simultáneas chocan con la restricción única.
7. `actualizarEsquema` no quita ni ajusta la lámina de una sección eliminada, y si el nuevo total
   queda por debajo de lo pagado, la diferencia se pierde (saldo 0).
8. `bajarAMedia` se queda con la última media que sirve, no con la de mayor retazo.
9. La búsqueda se corta por tiempo, así que la misma semilla puede dar resultados distintos en
   equipos distintos.
10. El retazo mayor sale de los huecos del empaquetado y los cortes se reconstruyen aparte; pueden
    no coincidir. Falta comprobar también que `DOS_ETAPAS` y `primerCorte` se respeten en la
    secuencia.

## Deuda de diseño

- Metros de cinta desde piezas colocadas: repetido en backend y en varios puntos del frontend.
- Total de medias: repetido en backend y frontend.
- Tipos de hoja, modo y corte: definidos en `shared` y en `optimizer`.
- `EsquemaVentaPage` y `EditarEsquemaVentaPage` comparten casi toda la lógica y la vista.
- El editor libre y el de ventas comparten un mismo store global.
- Editar piezas u opciones no invalida el resultado ya calculado: se puede guardar un esquema
  que no corresponde a lo que se ve en la tabla.
- `VentasService` (unas 600 líneas) mezcla precios, recálculo, numeración, impresión y mapeo.
- Varios contratos de `packages/shared/src/dto` no se usan en backend ni frontend.

## Plan propuesto

Cada etapa en su rama, con PR contra `development`.

1. **Hecho:** corregir los defectos 1 a 3.
2. **Contrato único:** tipos y funciones de esquema (construir, reconstruir, cinta, medias) en
   `packages/shared`.
3. **Motor:** el empaquetado produce el árbol de cortes y de él salen secuencia y retazo; búsqueda
   acotada por número de intentos.
4. **Backend:** validar el esquema con el optimizador, dividir `VentasService` y corregir los
   defectos 5 a 7 (el 5 requiere migración).
5. **Frontend:** un solo flujo de edición de esquema y estado separado del editor libre.
