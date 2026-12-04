import { buscarDivision, type Division, type RectPos } from '@pachiplac/shared'

import type { Corte, Retazo } from './types'

export { buscarDivision, esGuillotinable, type Division, type RectPos } from '@pachiplac/shared'

const EPS = 1e-6

/** Lados de un sub-tablero que ya fueron cortados (el resto es borde de hoja). */
interface LadosCortados {
  izq: boolean
  der: boolean
  sup: boolean
  inf: boolean
}

interface Recorte {
  lado: keyof LadosCortados
  orientacion: 'V' | 'H'
  posicion: number
  area: number
}

/**
 * Busca el sobrante más grande que todavía está unido al grupo de piezas. Junto a
 * un corte ya hecho queda medio kerf de separación; junto al borde de la hoja no
 * debe quedar nada.
 */
function mayorRecorte(
  region: RectPos,
  piezas: readonly RectPos[],
  cortados: LadosCortados,
  kerf: number,
  solo?: 'V' | 'H',
): Recorte | null {
  const mitad = kerf / 2
  const minX = Math.min(...piezas.map((p) => p.x))
  const minY = Math.min(...piezas.map((p) => p.y))
  const maxX = Math.max(...piezas.map((p) => p.x + p.w))
  const maxY = Math.max(...piezas.map((p) => p.y + p.h))

  const lados = [
    ['der', 'V', region.x + region.w - maxX, maxX + mitad, region.h],
    ['inf', 'H', region.y + region.h - maxY, maxY + mitad, region.w],
    ['izq', 'V', minX - region.x, minX - mitad, region.h],
    ['sup', 'H', minY - region.y, minY - mitad, region.w],
  ] as const

  let mejor: Recorte | null = null
  for (const [lado, orientacion, hueco, posicion, extension] of lados) {
    if ((solo && orientacion !== solo) || hueco <= (cortados[lado] ? mitad : 0) + EPS) continue
    const area = hueco * extension
    if (!mejor || area > mejor.area) mejor = { lado, orientacion, posicion, area }
  }
  return mejor
}

/** Sub-tablero que queda con las piezas después de un recorte. */
function recortar(region: RectPos, { lado, posicion }: Recorte): RectPos {
  const finX = region.x + region.w
  const finY = region.y + region.h
  // La línea central puede caer fuera de la hoja si el sobrante es menor que el kerf.
  switch (lado) {
    case 'der':
      return { ...region, w: Math.min(posicion, finX) - region.x }
    case 'inf':
      return { ...region, h: Math.min(posicion, finY) - region.y }
    case 'izq': {
      const x = Math.max(posicion, region.x)
      return { ...region, x, w: finX - x }
    }
    case 'sup': {
      const y = Math.max(posicion, region.y)
      return { ...region, y, h: finY - y }
    }
  }
}

/** Material que se desprende en un recorte, sin el kerf; `null` si es solo viruta. */
function sobranteDe(
  region: RectPos,
  { lado, posicion }: Recorte,
  cortados: LadosCortados,
  kerf: number,
): Retazo | null {
  const mitad = kerf / 2
  let x0 = region.x + (cortados.izq ? mitad : 0)
  let x1 = region.x + region.w - (cortados.der ? mitad : 0)
  let y0 = region.y + (cortados.sup ? mitad : 0)
  let y1 = region.y + region.h - (cortados.inf ? mitad : 0)
  if (lado === 'der') x0 = posicion + mitad
  if (lado === 'izq') x1 = posicion - mitad
  if (lado === 'inf') y0 = posicion + mitad
  if (lado === 'sup') y1 = posicion - mitad
  return x1 - x0 > EPS && y1 - y0 > EPS ? { w: x1 - x0, h: y1 - y0 } : null
}

/** Orientación que la sierra debe intentar primero. */
export interface Preferencia {
  orientacion: 'V' | 'H'
  /** `true`: solo en el primer corte; `false`: en cada sub-tablero (dos etapas). */
  soloPrimero: boolean
}

export interface PlanCortes {
  cortes: Corte[]
  /** Sobrantes que deja la secuencia. */
  retazos: Retazo[]
}

/**
 * Genera la secuencia numerada de cortes a partir de las piezas ya ubicadas, y
 * los sobrantes que deja. En cada sub-tablero se recorta el sobrante y se separan
 * los grupos de piezas, de modo que cada pieza termina a su medida y cada corte
 * va de lado a lado del sub-tablero que se está cortando.
 */
export function planificarCortes(
  piezas: readonly RectPos[],
  usable: { w: number; h: number },
  kerf: number,
  preferencia?: Preferencia,
): PlanCortes {
  const cortes: Corte[] = []
  const retazos: Retazo[] = []

  const anotar = (region: RectPos, orientacion: 'V' | 'H', posicion: number): void => {
    cortes.push({
      n: cortes.length + 1,
      orientacion,
      posicion,
      desde: orientacion === 'V' ? region.y : region.x,
      hasta: orientacion === 'V' ? region.y + region.h : region.x + region.w,
    })
  }

  const recorrer = (inicial: RectPos, grupo: readonly RectPos[], previos: LadosCortados): void => {
    if (grupo.length === 0) return

    let region = inicial
    const cortados = { ...previos }
    const preferida =
      preferencia && (!preferencia.soloPrimero || cortes.length === 0)
        ? preferencia.orientacion
        : undefined

    const recortarSobrantes = (solo?: 'V' | 'H'): void => {
      let recorte = mayorRecorte(region, grupo, cortados, kerf, solo)
      while (recorte) {
        const sobrante = sobranteDe(region, recorte, cortados, kerf)
        if (sobrante) retazos.push(sobrante)
        anotar(region, recorte.orientacion, recorte.posicion)
        region = recortar(region, recorte)
        cortados[recorte.lado] = true
        // "Solo el primer corte": a partir de aquí manda el mayor sobrante.
        if (preferencia?.soloPrimero) solo = undefined
        recorte = mayorRecorte(region, grupo, cortados, kerf, solo)
      }
    }
    const separar = (division: Division): void => {
      anotar(region, division.orientacion, division.posicion)
      const vertical = division.orientacion === 'V'
      recorrer(division.a, division.piezasA, { ...cortados, [vertical ? 'der' : 'inf']: true })
      recorrer(division.b, division.piezasB, { ...cortados, [vertical ? 'izq' : 'sup']: true })
    }

    if (preferida) {
      recortarSobrantes(preferida)
      // Si el recorte ya fue el primer corte, la preferencia quedó cumplida.
      const pendiente = !preferencia?.soloPrimero || cortes.length === 0
      const division = pendiente ? buscarDivision(region, grupo, kerf, preferida) : null
      if (division) return separar(division)
    }

    recortarSobrantes()
    if (grupo.length === 1) return
    const division = buscarDivision(region, grupo, kerf)
    if (!division) {
      throw new Error(
        'El conjunto de piezas no es guillotinable: no existe un corte que lo divida sin atravesar una pieza',
      )
    }
    separar(division)
  }

  recorrer({ x: 0, y: 0, w: usable.w, h: usable.h }, piezas, {
    izq: false,
    der: false,
    sup: false,
    inf: false,
  })
  return { cortes, retazos }
}

export function generarCortes(
  piezas: readonly RectPos[],
  usable: { w: number; h: number },
  kerf: number,
): Corte[] {
  return planificarCortes(piezas, usable, kerf).cortes
}
