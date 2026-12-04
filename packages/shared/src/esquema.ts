import { z } from 'zod'

import { calcularMetrosCinta, type MetrosCinta } from './cinta'
import { LADOS, type Bordes, type Lado } from './lados'

/**
 * Contratos del **esquema de cortes** que se guarda en `ventas.esquema` (sección 8
 * de la especificación). Es un JSON de instantánea, distinto del resultado en memoria
 * del optimizador (sección 6.1), pero coherente con él: los nombres de los tipos de
 * hoja y del modo de corte coinciden, y se incluyen conversores en ambos sentidos.
 */

/**
 * Versión 2: cada sección guarda `hoja_entera` y cada pieza `puede_rotar`. Ambos
 * son opcionales para seguir leyendo los esquemas de la versión 1.
 */
export const ESQUEMA_VERSION = 2

export const TIPO_HOJA = ['ENTERA', 'MEDIA_LARGA', 'MEDIA_ANCHA'] as const
export type TipoHoja = (typeof TIPO_HOJA)[number]

export const MODO_CORTE = ['DOS_ETAPAS', 'GUILLOTINA_LIBRE'] as const
export type ModoCorte = (typeof MODO_CORTE)[number]

export const ORIENTACION_CORTE = ['V', 'H'] as const
export type OrientacionCorte = (typeof ORIENTACION_CORTE)[number]

/**
 * Bordes en el JSON persistido: los cuatro lados siempre presentes, `null` cuando
 * ese lado no lleva cinta. Se distingue del `Bordes` del optimizador (lados ausentes).
 */
export const bordesEsquemaSchema = z.object({
  sup: z.string().nullable(),
  inf: z.string().nullable(),
  izq: z.string().nullable(),
  der: z.string().nullable(),
})
export type BordesEsquema = z.infer<typeof bordesEsquemaSchema>

/** Convierte los bordes del optimizador (lado ausente = sin cinta) al formato del JSON. */
export function bordesDesdeOptimizador(bordes: Bordes): BordesEsquema {
  return {
    sup: bordes.sup ?? null,
    inf: bordes.inf ?? null,
    izq: bordes.izq ?? null,
    der: bordes.der ?? null,
  }
}

/** Convierte el formato del JSON al `Bordes` parcial que espera el optimizador. */
export function bordesAOptimizador(bordes: BordesEsquema): Bordes {
  const resultado: Bordes = {}
  for (const lado of LADOS) {
    const color = bordes[lado]
    if (color) {
      resultado[lado] = color
    }
  }
  return resultado
}

export const corteEsquemaSchema = z.object({
  /** Orden de ejecución, empezando en 1. */
  n: z.number().int().positive(),
  orientacion: z.enum(ORIENTACION_CORTE),
  /** Línea central del corte, en mm desde el borde de la superficie útil. */
  posicion: z.number().nonnegative(),
  desde: z.number().nonnegative(),
  hasta: z.number().nonnegative(),
})
export type CorteEsquema = z.infer<typeof corteEsquemaSchema>

export const piezaEsquemaSchema = z.object({
  id: z.string().min(1),
  etiqueta: z.string().optional(),
  /** mm, esquina superior izquierda de la superficie útil. */
  x: z.number().nonnegative(),
  y: z.number().nonnegative(),
  /** Dimensiones ya orientadas. */
  w: z.number().positive(),
  h: z.number().positive(),
  rotada: z.boolean(),
  /** Si el dueño permitió intercambiar largo ↔ ancho al optimizar. */
  puede_rotar: z.boolean().optional(),
  bordes: bordesEsquemaSchema,
})
export type PiezaEsquema = z.infer<typeof piezaEsquemaSchema>

export const hojaEsquemaSchema = z.object({
  tipo: z.enum(TIPO_HOJA),
  largo_mm: z.number().positive(),
  ancho_mm: z.number().positive(),
  piezas: z.array(piezaEsquemaSchema),
  cortes: z.array(corteEsquemaSchema),
})
export type HojaEsquema = z.infer<typeof hojaEsquemaSchema>

export const medidasHojaSchema = z.object({
  largo_mm: z.number().positive(),
  ancho_mm: z.number().positive(),
})
export type MedidasHoja = z.infer<typeof medidasHojaSchema>

export const seccionEsquemaSchema = z.object({
  producto_id: z.number().int().positive(),
  /** Hoja entera sobre la que se optimizó, aunque solo se hayan usado medias. */
  hoja_entera: medidasHojaSchema.optional(),
  /** Sierra y refilado de esta sección; si faltan valen los del esquema. */
  kerf_mm: z.number().nonnegative().optional(),
  refilado_mm: z.number().nonnegative().optional(),
  hojas: z.array(hojaEsquemaSchema),
})
export type SeccionEsquema = z.infer<typeof seccionEsquemaSchema>

export const cintaEsquemaSchema = z.object({
  total_m: z.number().nonnegative(),
  por_color: z.record(z.string(), z.number().nonnegative()),
})
export type CintaEsquema = z.infer<typeof cintaEsquemaSchema>

/** Pieza ya colocada: `w`/`h` orientadas y bordes en esa misma orientación. */
export interface PiezaOrientada {
  w: number
  h: number
  bordes: Partial<Record<Lado, string | null>>
}

/** Metros de cinta de un conjunto de piezas colocadas (de una hoja o de una venta). */
export function cintaDePiezas(piezas: readonly PiezaOrientada[]): MetrosCinta {
  return calcularMetrosCinta(
    piezas.map((pieza) => ({
      largo: pieza.w,
      ancho: pieza.h,
      cantidad: 1,
      bordes: bordesAOptimizador({
        sup: pieza.bordes.sup ?? null,
        inf: pieza.bordes.inf ?? null,
        izq: pieza.bordes.izq ?? null,
        der: pieza.bordes.der ?? null,
      }),
    })),
  )
}

export function cintaDeSecciones(secciones: readonly SeccionEsquema[]): MetrosCinta {
  return cintaDePiezas(secciones.flatMap((s) => s.hojas.flatMap((hoja) => hoja.piezas)))
}

/** Costo de un conjunto de hojas en medias (entera = 2, media = 1). */
export function mediasDeHojas(hojas: ReadonlyArray<{ tipo: TipoHoja }>): number {
  return hojas.reduce((total, hoja) => total + (hoja.tipo === 'ENTERA' ? 2 : 1), 0)
}

/**
 * Une las secciones de varios esquemas en el que se persiste, fijando en cada
 * una la sierra y el refilado con que se calculó.
 */
export function combinarEsquemas(esquemas: readonly EsquemaCorte[]): EsquemaCorte | null {
  const base = esquemas[0]
  if (!base) return null
  const secciones = esquemas.flatMap((esquema) =>
    esquema.secciones.map((seccion) => ({
      ...seccion,
      kerf_mm: seccion.kerf_mm ?? esquema.kerf_mm,
      refilado_mm: seccion.refilado_mm ?? esquema.refilado_mm,
    })),
  )
  return {
    version: ESQUEMA_VERSION,
    kerf_mm: base.kerf_mm,
    refilado_mm: base.refilado_mm,
    modo: base.modo,
    secciones,
    cinta: cintaAEsquema(cintaDeSecciones(secciones)),
  }
}

/**
 * Medidas de la hoja entera con la que hay que reoptimizar una sección. Las
 * hojas guardadas pueden ser medias, así que no sirven tal cual. En la versión 1
 * se toman de una hoja entera, del material si la media coincide con él o, en
 * último caso, duplicando la media.
 */
export function hojaEnteraDeSeccion(
  seccion: SeccionEsquema,
  material?: MedidasHoja,
): MedidasHoja | null {
  if (seccion.hoja_entera) return seccion.hoja_entera

  const entera = seccion.hojas.find((hoja) => hoja.tipo === 'ENTERA')
  if (entera) return { largo_mm: entera.largo_mm, ancho_mm: entera.ancho_mm }

  const media = seccion.hojas[0]
  if (!media) return material ?? null

  const aLoLargo = media.tipo === 'MEDIA_LARGA'
  if (material) {
    const largo = aLoLargo ? Math.floor(material.largo_mm / 2) : material.largo_mm
    const ancho = aLoLargo ? material.ancho_mm : Math.floor(material.ancho_mm / 2)
    if (media.largo_mm === largo && media.ancho_mm === ancho) return material
  }

  return {
    largo_mm: aLoLargo ? media.largo_mm * 2 : media.largo_mm,
    ancho_mm: aLoLargo ? media.ancho_mm : media.ancho_mm * 2,
  }
}

/** Convierte el cálculo de cinta del optimizador al formato persistido. */
export function cintaAEsquema(metros: MetrosCinta): CintaEsquema {
  return { total_m: metros.total, por_color: metros.porColor }
}

/** Convierte el formato persistido al cálculo de cinta que usa el optimizador. */
export function cintaDesdeEsquema(cinta: CintaEsquema): MetrosCinta {
  return { total: cinta.total_m, porColor: cinta.por_color }
}

export const esquemaCorteSchema = z.object({
  version: z.number().int().positive(),
  kerf_mm: z.number().nonnegative(),
  refilado_mm: z.number().nonnegative(),
  modo: z.enum(MODO_CORTE),
  secciones: z.array(seccionEsquemaSchema),
  cinta: cintaEsquemaSchema,
})
export type EsquemaCorte = z.infer<typeof esquemaCorteSchema>
