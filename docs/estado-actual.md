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

## Refactorización de diciembre de 2026

Cinco ramas encadenadas, en este orden:

| Rama | Contenido |
|---|---|
| `fix/esquema-media-hoja-y-cortes` | Cobro de media hoja al reabrir, cortes de recorte, "no rotar" |
| `refactor/contrato-esquema` | Tipos y cálculos del esquema solo en `packages/shared` |
| `refactor/motor-cortes` | Retazos y orden de cortes salen de la secuencia; sin límite por tiempo |
| `fix/backend-ventas` | Validación de esquemas, `VentasService` dividido, cinta colocada por columna |
| `refactor/front-esquema-venta` | Editor de ventas unificado y separado del editor libre |

## Defectos

Corregidos en esas ramas: los diez detectados en el análisis inicial (media hoja, cortes
incompletos, "no rotar", backend sin validar, cinta por nombre, numeración concurrente, recálculo
al quitar secciones, elección de media, resultados no reproducibles, retazo incoherente) y los
hallados después (resultado guardado tras editar las piezas, secciones repetidas de un material,
lámina cobrada al quitar una sección del borrador).

### Decisiones tomadas, por confirmar

- Si el nuevo total de un esquema queda por debajo de lo ya cobrado, el cambio se rechaza.
- Se quitó la opción "Tiempo de búsqueda" del editor (la búsqueda completa tarda ~1 s con 400
  piezas en el equipo de desarrollo). La especificación §6 todavía menciona `tiempoMaxMs`.

### Datos anteriores

- El esquema JSON pasa a versión 2. Las secciones de versión 1 se pueden abrir y se aceptan sin
  cambios; para modificarlas hay que reoptimizarlas. Conservan sus cortes incompletos.
- Las ventas de media hoja re-guardadas con el defecto de cobro deben revisarse a mano.

### Sin verificar

- La migración `20261204000000_producto_es_cinta_colocada` no se aplicó a ninguna base real.
  Hay que aplicarla (`prisma migrate deploy`) **antes** de desplegar este código; el flujo de
  despliegue no la ejecuta.
- El bloqueo `FOR UPDATE` y las pantallas de venta no se probaron con base de datos ni navegador.
- El orden de los cortes no lo revisó todavía quien opera la sierra.

## Pendiente

- `DOS_ETAPAS` gasta bastante más material que `GUILLOTINA_LIBRE` en pedidos de medidas variadas
  (93 contra 46 medias en una prueba aleatoria de 400 piezas): cada tira admite un solo ancho.
- Reemplazar los fixtures por trabajos reales del dueño.
- Mover piezas entre hojas y fijar posiciones.
- Pruebas de integración contra PostgreSQL.
- Eliminar los contratos sin uso de `packages/shared/src/dto` (los de venta ya están marcados
  `@deprecated`).
- Despliegue AWS e importación por foto.
