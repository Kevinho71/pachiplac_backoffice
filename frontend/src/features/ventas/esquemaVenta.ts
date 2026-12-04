import {
  ESQUEMA_VERSION,
  LADOS,
  bordesAOptimizador,
  bordesDesdeOptimizador,
  cintaAEsquema,
  cintaDePiezas,
  combinarEsquemas,
  mediasDeHojas,
  hojaEnteraDeSeccion,
  rotarBordes,
  type EsquemaCorte,
  type HojaEsquema,
  type Lado,
  type MedidasHoja,
  type SeccionEsquema,
} from '@pachiplac/shared'
import type { HojaResultado, ResultadoOptimizacion } from '@pachiplac/optimizer'

import type { BordesEditor, OpcionesEditor, PiezaEditor } from '@/features/editor/editor.types'
import type { SeccionEsquemaDraft } from './tipos'

function bordesEditor(bordes: Partial<Record<Lado, string | null>>): BordesEditor {
  const resultado = {} as BordesEditor
  for (const lado of LADOS) {
    resultado[lado] = bordes[lado] ?? null
  }
  return resultado
}

/** Convierte el resultado en memoria del optimizador al JSON persistible (sección 8). */
export function construirEsquemaDeSeccion(
  resultado: ResultadoOptimizacion,
  opciones: OpcionesEditor,
  productoId: number,
): EsquemaCorte {
  return {
    version: ESQUEMA_VERSION,
    kerf_mm: opciones.kerf,
    refilado_mm: opciones.refiladoMm,
    modo: opciones.modoCorte,
    secciones: [
      {
        producto_id: productoId,
        kerf_mm: opciones.kerf,
        refilado_mm: opciones.refiladoMm,
        // Mismo redondeo con el que el editor entrega la hoja al optimizador.
        hoja_entera: {
          largo_mm: Math.round(opciones.hojaLargoMm),
          ancho_mm: Math.round(opciones.hojaAnchoMm),
        },
        hojas: resultado.hojas.map((hoja) => ({
          tipo: hoja.tipo,
          largo_mm: hoja.largo,
          ancho_mm: hoja.ancho,
          piezas: hoja.piezas.map((pieza) => ({
            id: pieza.idPieza,
            ...(pieza.etiqueta ? { etiqueta: pieza.etiqueta } : {}),
            x: pieza.x,
            y: pieza.y,
            w: pieza.w,
            h: pieza.h,
            rotada: pieza.rotada,
            puede_rotar: pieza.puedeRotar,
            bordes: bordesDesdeOptimizador(pieza.bordes),
          })),
          cortes: hoja.cortes,
        })),
      },
    ],
    cinta: cintaAEsquema(resultado.metrosCinta),
  }
}

/**
 * Reconstruye las piezas editables desde un esquema guardado. Cada copia se
 * agrupa por `id`; si estaba rotada se deshace la rotación (dimensiones y
 * bordes) para volver a la orientación original del dueño.
 */
function reconstruirPiezas(secciones: readonly SeccionEsquema[]): PiezaEditor[] {
  const porId = new Map<string, PiezaEditor>()

  for (const seccion of secciones) {
    for (const hoja of seccion.hojas) {
      for (const pieza of hoja.piezas) {
        const bordes = pieza.rotada
          ? rotarBordes(rotarBordes(rotarBordes(bordesAOptimizador(pieza.bordes))))
          : bordesAOptimizador(pieza.bordes)
        const existente = porId.get(pieza.id)
        if (existente) {
          existente.cantidad += 1
          continue
        }
        porId.set(pieza.id, {
          id: pieza.id,
          etiqueta: pieza.etiqueta ?? '',
          largo: pieza.rotada ? pieza.h : pieza.w,
          ancho: pieza.rotada ? pieza.w : pieza.h,
          cantidad: 1,
          // La versión 1 no lo guardaba.
          puedeRotar: pieza.puede_rotar ?? true,
          bordes: bordesEditor(bordes),
        })
      }
    }
  }

  return [...porId.values()]
}

/** Piezas y hoja entera con las que se vuelve a editar una sección guardada. */
export function reabrirSeccion(seccion: SeccionEsquema, material?: MedidasHoja) {
  return {
    piezas: reconstruirPiezas([seccion]),
    // `null` solo en una sección sin hojas y sin material.
    hojaEntera: hojaEnteraDeSeccion(seccion, material),
  }
}

/** Suma las secciones de una venta en un único JSON (el que se persiste). */
export function combinarSecciones(secciones: readonly SeccionEsquemaDraft[]): EsquemaCorte | null {
  return combinarEsquemas(secciones.map((seccion) => seccion.esquema))
}

/**
 * Devuelve el esquema de la venta con la sección `indice` reemplazada por la
 * recién optimizada, o agregada si `indice` es -1. Las demás conservan su
 * sierra y refilado.
 */
export function reemplazarSeccion(
  actual: EsquemaCorte | null,
  indice: number,
  nuevo: EsquemaCorte,
): EsquemaCorte | null {
  if (!actual) return combinarEsquemas([nuevo])
  const heredar = (seccion: SeccionEsquema): SeccionEsquema => ({
    ...seccion,
    kerf_mm: seccion.kerf_mm ?? actual.kerf_mm,
    refilado_mm: seccion.refilado_mm ?? actual.refilado_mm,
  })
  const secciones = actual.secciones.map(heredar)
  secciones.splice(indice < 0 ? secciones.length : indice, indice < 0 ? 0 : 1, ...nuevo.secciones)
  return combinarEsquemas([{ ...nuevo, modo: actual.modo, secciones }])
}

/** Adapta una hoja persistida al tipo que dibuja `EsquemaSvg`. */
export function hojaEsquemaParaSvg(hoja: HojaEsquema): HojaResultado {
  const areaPiezas = hoja.piezas.reduce((total, pieza) => total + pieza.w * pieza.h, 0)
  const areaHoja = hoja.largo_mm * hoja.ancho_mm
  return {
    tipo: hoja.tipo,
    largo: hoja.largo_mm,
    ancho: hoja.ancho_mm,
    piezas: hoja.piezas.map((pieza) => ({
      idPieza: pieza.id,
      ...(pieza.etiqueta ? { etiqueta: pieza.etiqueta } : {}),
      x: pieza.x,
      y: pieza.y,
      w: pieza.w,
      h: pieza.h,
      rotada: pieza.rotada,
      puedeRotar: pieza.puede_rotar ?? true,
      bordes: bordesAOptimizador(pieza.bordes),
    })),
    cortes: hoja.cortes,
    aprovechamiento: areaHoja > 0 ? areaPiezas / areaHoja : 0,
    retazoMayor: { w: 0, h: 0 },
  }
}

/** Metros de cinta de una hoja persistida, con la función compartida (5.9). */
export function cintaDeHojaEsquema(hoja: HojaEsquema) {
  return cintaDePiezas(hoja.piezas)
}

/** Total de medias hojas (costo) de un esquema, usado al rotular la sección. */
export function totalMediasDeEsquema(esquema: EsquemaCorte): number {
  return mediasDeHojas(esquema.secciones.flatMap((seccion) => seccion.hojas))
}
