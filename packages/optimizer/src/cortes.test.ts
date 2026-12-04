import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { optimizar, validarHoja, type HojaResultado, type ModoCorte } from './index'

const HOJA = [{ tipo: 'ENTERA' as const, largo: 2750, ancho: 1830, costoMedias: 2 }]
const MODOS: ModoCorte[] = ['GUILLOTINA_LIBRE', 'DOS_ETAPAS']

/**
 * Simula la sierra: parte la superficie útil con cada corte y devuelve las
 * piezas que no quedan a su medida exacta (siguen unidas a un sobrante).
 */
function sinLiberar(hoja: HojaResultado, kerf: number, refilado: number): string[] {
  let tableros = [{ x0: 0, y0: 0, x1: hoja.largo - 2 * refilado, y1: hoja.ancho - 2 * refilado }]
  for (const corte of [...hoja.cortes].sort((a, b) => a.n - b.n)) {
    const [antes, despues] = [corte.posicion - kerf / 2, corte.posicion + kerf / 2]
    tableros = tableros.flatMap((t) => {
      const vertical = corte.orientacion === 'V'
      const [desde, hasta] = vertical ? [t.y0, t.y1] : [t.x0, t.x1]
      const [inicio, fin] = vertical ? [t.x0, t.x1] : [t.y0, t.y1]
      // El tramo se mide hasta la línea central de los cortes anteriores.
      if (corte.desde > desde || corte.hasta < hasta) return [t]
      if (despues <= inicio || antes >= fin) return [t]
      const partes = vertical
        ? [
            { ...t, x1: antes },
            { ...t, x0: despues },
          ]
        : [
            { ...t, y1: antes },
            { ...t, y0: despues },
          ]
      return partes.filter((p) => p.x1 > p.x0 && p.y1 > p.y0)
    })
  }
  return hoja.piezas
    .filter(
      (p) =>
        !tableros.some(
          (t) => t.x0 === p.x && t.y0 === p.y && t.x1 === p.x + p.w && t.y1 === p.y + p.h,
        ),
    )
    .map((p) => `${p.idPieza} ${p.w}×${p.h} en (${p.x}, ${p.y})`)
}

describe('secuencia de cortes completa', () => {
  it.each(MODOS)('libera una pieza sola del sobrante (%s)', (modoCorte) => {
    const [hoja] = optimizar(
      [{ id: 'a', largo: 800, ancho: 400, cantidad: 1, puedeRotar: false, bordes: {} }],
      HOJA,
      { modoCorte },
    ).hojas

    expect(hoja.cortes).toHaveLength(2)
    expect(sinLiberar(hoja, 4, 5)).toEqual([])
  })

  it('no agrega cortes cuando la pieza ocupa toda la superficie útil', () => {
    const [hoja] = optimizar(
      [{ id: 'a', largo: 2740, ancho: 1820, cantidad: 1, puedeRotar: false, bordes: {} }],
      HOJA,
    ).hojas

    expect(hoja.cortes).toEqual([])
  })

  it('libera una pieza cuyo sobrante es más angosto que la sierra', () => {
    const [hoja] = optimizar(
      [{ id: 'a', largo: 2739, ancho: 1820, cantidad: 1, puedeRotar: false, bordes: {} }],
      HOJA,
    ).hojas

    expect(hoja.cortes).toHaveLength(1)
    expect(sinLiberar(hoja, 4, 5)).toEqual([])
    expect(validarHoja(hoja, { kerf: 4, refilado_mm: 5 }).errores).toEqual([])
  })

  it('deja cada pieza a su medida en pedidos aleatorios', () => {
    const medida = fc.record({
      largo: fc.integer({ min: 100, max: 1800 }),
      ancho: fc.integer({ min: 100, max: 1200 }),
      cantidad: fc.integer({ min: 1, max: 3 }),
    })
    fc.assert(
      fc.property(
        fc.array(medida, { minLength: 1, maxLength: 8 }),
        fc.constantFrom(...MODOS),
        (filas, modoCorte) => {
          const piezas = filas.map((f, i) => ({
            ...f,
            id: `p${i}`,
            puedeRotar: true,
            bordes: {},
          }))
          for (const hoja of optimizar(piezas, HOJA, { modoCorte, tiempoMaxMs: 100 }).hojas) {
            expect(sinLiberar(hoja, 4, 5)).toEqual([])
            expect(validarHoja(hoja, { kerf: 4, refilado_mm: 5 }).errores).toEqual([])
          }
        },
      ),
      { numRuns: 60 },
    )
  })
})
