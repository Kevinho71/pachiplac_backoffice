import type {
  Bordes,
  CorteEsquema,
  Lado,
  ModoCorte,
  TipoHoja,
} from '@pachiplac/shared'

export type { Bordes, Lado, ModoCorte, TipoHoja }

/**
 * Corte de sierra, igual al que se persiste: `n` es el orden de ejecución,
 * `posicion` la línea central desde el borde de la superficie útil y
 * `desde`/`hasta` el tramo que recorre, todo en mm.
 */
export type Corte = CorteEsquema

/** Pieza pedida por el cliente (contrato 6.1). Medidas en mm. */
export interface PiezaEntrada {
  id: string
  etiqueta?: string
  /** Medida en el sentido de la veta (horizontal). */
  largo: number
  ancho: number
  /** Cuántas piezas iguales se necesitan. */
  cantidad: number
  /** Rotación = intercambiar largo ↔ ancho. */
  puedeRotar: boolean
  /** Color de cinta por lado, o ausente si ese lado no lleva cinta. */
  bordes: Bordes
}

export interface HojaDisponible {
  tipo: TipoHoja
  /** mm */
  largo: number
  /** mm */
  ancho: number
  /** 2 para hoja entera, 1 para media hoja. */
  costoMedias: number
}

export type PrimerCorte = 'VERTICAL' | 'HORIZONTAL' | 'AUTO'

export interface OpcionesOptimizacion {
  /** Grosor de la sierra, mm. Por defecto 4. */
  kerf: number
  /** Margen que se recorta de cada lado de la hoja, mm. Por defecto 5 (0 = sin refilar). */
  refilado_mm: number
  modoCorte: ModoCorte
  primerCorte: PrimerCorte
  /** Presupuesto de búsqueda, ms. */
  tiempoMaxMs: number
  /** Semilla para que la búsqueda aleatoria sea reproducible. */
  semilla?: number
}

/** Pieza ya ubicada en una hoja, en coordenadas de la superficie útil. */
export interface PiezaColocada {
  idPieza: string
  etiqueta?: string
  /** mm desde el borde izquierdo de la superficie útil. */
  x: number
  /** mm desde el borde superior de la superficie útil. */
  y: number
  /** Dimensiones ya orientadas. */
  w: number
  h: number
  rotada: boolean
  /** Copiado de la pieza pedida, para poder reoptimizar el resultado. */
  puedeRotar: boolean
  /** Bordes ya rotados a la orientación colocada. */
  bordes: Bordes
}

export interface Retazo {
  w: number
  h: number
}

export interface HojaResultado {
  tipo: TipoHoja
  largo: number
  ancho: number
  piezas: PiezaColocada[]
  cortes: Corte[]
  /** Área de piezas / área útil de la hoja, 0..1. */
  aprovechamiento: number
  /** Sobrante rectangular más grande que queda en la hoja. */
  retazoMayor: Retazo
}

export interface ResultadoOptimizacion {
  hojas: HojaResultado[]
  /** Costo total en medias hojas (entera = 2, media = 1). */
  totalMedias: number
  metrosCinta: {
    total: number
    porColor: Record<string, number>
  }
  /** ids de piezas que no caben en ninguna hoja disponible. */
  noCaben: string[]
}
