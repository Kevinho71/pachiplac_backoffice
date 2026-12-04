/**
 * Reglas de la sierra de panel. Las usan el optimizador para generar la secuencia
 * de cortes y el backend para validar los esquemas antes de guardarlos.
 */
import type { CorteEsquema } from './esquema'

function seSolapan(a: RectPos, b: RectPos): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

function contiene(contenedor: RectPos, interior: RectPos): boolean {
  return (
    interior.x >= contenedor.x &&
    interior.y >= contenedor.y &&
    interior.x + interior.w <= contenedor.x + contenedor.w &&
    interior.y + interior.h <= contenedor.y + contenedor.h
  )
}

export interface RectPos {
  x: number
  y: number
  w: number
  h: number
}

export interface Division {
  orientacion: 'V' | 'H'
  /** Coordenada de la línea de corte. */
  posicion: number
  desde: number
  hasta: number
  a: RectPos
  b: RectPos
  piezasA: RectPos[]
  piezasB: RectPos[]
}

const EPS = 1e-6
const TOL = 0.01

function separacionSuficiente(
  piezas: readonly RectPos[],
  orientacion: 'V' | 'H',
  c: number,
  kerf: number,
): boolean {
  const mitad = kerf / 2
  for (const p of piezas) {
    const inicio = orientacion === 'V' ? p.x : p.y
    const fin = orientacion === 'V' ? p.x + p.w : p.y + p.h
    if (fin <= c + EPS) {
      // Pieza a la izquierda/arriba del corte.
      if (c - fin < mitad - EPS) return false
    } else if (inicio >= c - EPS) {
      // Pieza a la derecha/abajo del corte.
      if (inicio - c < mitad - EPS) return false
    } else {
      // La línea atraviesa la pieza.
      return false
    }
  }
  return true
}

/**
 * Busca un corte de guillotina que divida las piezas del rectángulo `region`
 * en dos grupos no vacíos, dejando espacio para el kerf de la sierra.
 * Devuelve `null` si el conjunto no es cortable con sierra de panel.
 */
export function buscarDivision(
  region: RectPos,
  piezas: readonly RectPos[],
  kerf: number,
  solo?: 'V' | 'H',
): Division | null {
  if (piezas.length <= 1) return null

  let mejor: Division | null = null
  let mejorPuntaje = -Infinity

  const considerar = (orientacion: 'V' | 'H', c: number): void => {
    const inicioRegion = orientacion === 'V' ? region.x : region.y
    const finRegion = inicioRegion + (orientacion === 'V' ? region.w : region.h)
    if (!(c > inicioRegion + EPS && c < finRegion - EPS)) return
    if (!separacionSuficiente(piezas, orientacion, c, kerf)) return

    const a: RectPos =
      orientacion === 'V'
        ? { x: region.x, y: region.y, w: c - region.x, h: region.h }
        : { x: region.x, y: region.y, w: region.w, h: c - region.y }
    const b: RectPos =
      orientacion === 'V'
        ? { x: c, y: region.y, w: finRegion - c, h: region.h }
        : { x: region.x, y: c, w: region.w, h: finRegion - c }

    const piezasA: RectPos[] = []
    const piezasB: RectPos[] = []
    for (const p of piezas) {
      const centro = orientacion === 'V' ? p.x + p.w / 2 : p.y + p.h / 2
      if (centro < c) piezasA.push(p)
      else piezasB.push(p)
    }
    if (piezasA.length === 0 || piezasB.length === 0) return

    const puntaje = Math.min(a.w * a.h, b.w * b.h)
    const esMejor =
      puntaje > mejorPuntaje + EPS ||
      (Math.abs(puntaje - mejorPuntaje) <= EPS &&
        mejor !== null &&
        orientacion === 'V' &&
        mejor.orientacion === 'H') ||
      (Math.abs(puntaje - mejorPuntaje) <= EPS &&
        mejor !== null &&
        orientacion === mejor.orientacion &&
        c < mejor.posicion)

    if (!esMejor) return

    mejorPuntaje = puntaje
    mejor = {
      orientacion,
      posicion: c,
      desde: orientacion === 'V' ? region.y : region.x,
      hasta: orientacion === 'V' ? region.y + region.h : region.x + region.w,
      a,
      b,
      piezasA,
      piezasB,
    }
  }

  for (const p of piezas) {
    if (solo !== 'H') {
      considerar('V', p.x - kerf / 2)
      considerar('V', p.x + p.w + kerf / 2)
    }
    if (solo !== 'V') {
      considerar('H', p.y - kerf / 2)
      considerar('H', p.y + p.h + kerf / 2)
    }
  }

  return mejor
}

/** Comprueba recursivamente si un conjunto de piezas es cortable por guillotina. */
export function esGuillotinable(
  piezas: readonly RectPos[],
  region: RectPos,
  kerf: number,
): boolean {
  if (piezas.length <= 1) return true
  const division = buscarDivision(region, piezas, kerf)
  if (!division) return false
  return (
    esGuillotinable(division.piezasA, division.a, kerf) &&
    esGuillotinable(division.piezasB, division.b, kerf)
  )
}

export interface OpcionesValidacion {
  /** Grosor de sierra con el que se comprueba que haya lugar para cortar. Por defecto 4 mm. */
  kerf?: number
  /** Refilado con el que se generó el esquema (0 si no se aplicó). Por defecto 0. */
  refilado_mm?: number
  /** Valida la secuencia aunque venga vacía (para esquemas que se van a guardar). */
  exigirSecuencia?: boolean
}

/** Lo mínimo de una hoja para validarla, venga del optimizador o del JSON. */
export interface HojaValidable {
  largo: number
  ancho: number
  piezas: ReadonlyArray<RectPos & { idPieza: string }>
  cortes: readonly CorteEsquema[]
}

export interface ResultadoValidacion {
  valido: boolean
  errores: string[]
}

function cerca(a: number, b: number): boolean {
  return Math.abs(a - b) <= TOL
}

/** Sub-tablero pendiente y cuáles de sus lados ya fueron cortados. */
interface Tablero extends RectPos {
  izq: boolean
  der: boolean
  sup: boolean
  inf: boolean
}

function validarSecuencia(
  cortes: readonly CorteEsquema[],
  usable: { w: number; h: number },
  piezas: readonly RectPos[],
  kerf: number,
): string[] {
  const errores: string[] = []
  const mitad = kerf / 2
  const regiones: Tablero[] = [
    { x: 0, y: 0, w: usable.w, h: usable.h, izq: false, der: false, sup: false, inf: false },
  ]
  const ordenados = [...cortes].sort((a, b) => a.n - b.n)

  for (let i = 0; i < ordenados.length; i++) {
    const corte = ordenados[i]
    if (corte.n !== i + 1) {
      errores.push(
        `La numeración de cortes no es consecutiva: se esperaba ${i + 1} y llegó ${corte.n}`,
      )
      return errores
    }

    const vertical = corte.orientacion === 'V'
    const limite = vertical ? usable.w : usable.h
    // Junto al borde de la hoja, la línea central puede caer hasta medio kerf afuera.
    if (
      corte.desde >= corte.hasta ||
      corte.posicion <= -mitad + (mitad ? 0 : EPS) ||
      corte.posicion >= limite + mitad - (mitad ? 0 : EPS)
    ) {
      errores.push(`Corte #${corte.n}: tramo o posición fuera de la hoja`)
      return errores
    }

    const indice = regiones.findIndex((r) => {
      const [desde, largo] = vertical ? [r.y, r.h] : [r.x, r.w]
      const [inicio, ancho] = vertical ? [r.x, r.w] : [r.y, r.h]
      const margenInicio = (vertical ? r.izq : r.sup) ? 0 : mitad
      const margenFin = (vertical ? r.der : r.inf) ? 0 : mitad
      return (
        cerca(desde, corte.desde) &&
        cerca(desde + largo, corte.hasta) &&
        corte.posicion > inicio - margenInicio + EPS &&
        corte.posicion < inicio + ancho + margenFin - EPS
      )
    })

    if (indice < 0) {
      errores.push(`Corte #${corte.n}: no recorre de lado a lado ningún sub-tablero pendiente`)
      return errores
    }

    const region = regiones[indice]
    regiones.splice(indice, 1)
    if (vertical) {
      const fin = region.x + region.w
      const x = Math.min(Math.max(corte.posicion, region.x), fin)
      regiones.push(
        { ...region, w: x - region.x, der: true },
        { ...region, x, w: fin - x, izq: true },
      )
    } else {
      const fin = region.y + region.h
      const y = Math.min(Math.max(corte.posicion, region.y), fin)
      regiones.push(
        { ...region, h: y - region.y, inf: true },
        { ...region, y, h: fin - y, sup: true },
      )
    }
  }

  for (const pieza of piezas) {
    const region = regiones.find((r) => contiene(r, pieza))
    if (!region) {
      errores.push(
        `La pieza en (${pieza.x}, ${pieza.y}) no queda aislada por la secuencia de cortes`,
      )
      return errores
    }
    const sobrantes = [
      [pieza.x - region.x, region.izq],
      [region.x + region.w - pieza.x - pieza.w, region.der],
      [pieza.y - region.y, region.sup],
      [region.y + region.h - pieza.y - pieza.h, region.inf],
    ] as const
    if (sobrantes.some(([hueco, cortado]) => hueco > (cortado ? mitad : 0) + TOL)) {
      errores.push(`La pieza en (${pieza.x}, ${pieza.y}) queda unida a un sobrante sin cortar`)
      return errores
    }
  }

  for (const region of regiones) {
    const dentro = piezas.filter((p) => contiene(region, p))
    if (dentro.length > 1) {
      errores.push(
        `La secuencia de cortes deja ${dentro.length} piezas sin separar en (${region.x}, ${region.y})`,
      )
      return errores
    }
  }

  return errores
}

/**
 * Valida que una hoja de corte sea ejecutable con sierra de panel:
 * piezas dentro de la superficie útil, sin solapes, cortable por guillotina y,
 * si se incluye la secuencia de cortes, que cada corte recorra de lado a lado
 * el sub-tablero donde se ejecuta.
 */
export function validarHoja(
  hoja: HojaValidable,
  opciones: OpcionesValidacion = {},
): ResultadoValidacion {
  const kerf = opciones.kerf ?? 4
  const refilado = opciones.refilado_mm ?? 0
  const errores: string[] = []

  if (!(hoja.largo > 0) || !(hoja.ancho > 0)) {
    return { valido: false, errores: ['La hoja no tiene medidas válidas'] }
  }

  const usable = { w: hoja.largo - 2 * refilado, h: hoja.ancho - 2 * refilado }
  if (usable.w <= 0 || usable.h <= 0) {
    return { valido: false, errores: ['El refilado no deja superficie útil en la hoja'] }
  }

  for (const pieza of hoja.piezas) {
    if (!(pieza.w > 0) || !(pieza.h > 0)) {
      errores.push(`Pieza ${pieza.idPieza}: dimensiones inválidas (${pieza.w} × ${pieza.h})`)
      continue
    }
    if (
      pieza.x < -EPS ||
      pieza.y < -EPS ||
      pieza.x + pieza.w > usable.w + TOL ||
      pieza.y + pieza.h > usable.h + TOL
    ) {
      errores.push(`Pieza ${pieza.idPieza}: se sale de la superficie útil de la hoja`)
    }
  }

  for (let i = 0; i < hoja.piezas.length; i++) {
    for (let j = i + 1; j < hoja.piezas.length; j++) {
      if (seSolapan(hoja.piezas[i], hoja.piezas[j])) {
        errores.push(
          `Las piezas ${hoja.piezas[i]?.idPieza} y ${hoja.piezas[j]?.idPieza} se solapan`,
        )
      }
    }
  }

  if (errores.length > 0) return { valido: false, errores }

  if (!esGuillotinable(hoja.piezas, { x: 0, y: 0, w: usable.w, h: usable.h }, kerf)) {
    errores.push(
      'El esquema no es cortable por guillotina (hay un corte que atravesaría una pieza)',
    )
  }

  if (hoja.cortes.length > 0 || opciones.exigirSecuencia) {
    errores.push(...validarSecuencia(hoja.cortes, usable, hoja.piezas, kerf))
  }

  return { valido: errores.length === 0, errores }
}
