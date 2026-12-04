import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { optimizar, validarHoja, type ModoCorte, type PiezaEntrada, type PrimerCorte } from './index'

const HOJA = [{ tipo: 'ENTERA' as const, largo: 2750, ancho: 1830, costoMedias: 2 }]

const pedidos = fc
  .array(
    fc.record({
      largo: fc.integer({ min: 100, max: 1500 }),
      ancho: fc.integer({ min: 100, max: 800 }),
      cantidad: fc.integer({ min: 1, max: 4 }),
    }),
    { minLength: 1, maxLength: 8 },
  )
  .map((filas): PiezaEntrada[] =>
    filas.map((f, i) => ({ ...f, id: `p${i}`, puedeRotar: true, bordes: {} })),
  )

const PRIMEROS: PrimerCorte[] = ['VERTICAL', 'HORIZONTAL']

describe('retazo mayor', () => {
  it('es un sobrante que sale de la propia secuencia de cortes', () => {
    const [hoja] = optimizar(
      [{ id: 'a', largo: 800, ancho: 400, cantidad: 1, puedeRotar: false, bordes: {} }],
      // La media cara evita que se deriven medias y baje el tamaño de la hoja.
      [...HOJA, { tipo: 'MEDIA_ANCHA', largo: 2750, ancho: 1830, costoMedias: 3 }],
    ).hojas

    // Primer corte horizontal en 402: abajo queda una tira completa.
    expect(hoja.cortes[0]).toMatchObject({ orientacion: 'H', posicion: 402 })
    expect(hoja.retazoMayor).toEqual({ w: hoja.largo - 10, h: hoja.ancho - 10 - 404 })
  })
})

describe('orden de los cortes', () => {
  it.each(PRIMEROS)('respeta el primer corte %s cuando es posible', (primerCorte) => {
    const orientacion = primerCorte === 'VERTICAL' ? 'V' : 'H'
    const resultado = optimizar(
      [{ id: 'a', largo: 800, ancho: 400, cantidad: 4, puedeRotar: false, bordes: {} }],
      HOJA,
      { primerCorte },
    )
    for (const hoja of resultado.hojas) expect(hoja.cortes[0]?.orientacion).toBe(orientacion)
  })

  it.each(PRIMEROS)('en dos etapas los cortes %s recorren toda la hoja', (primerCorte) => {
    const orientacion = primerCorte === 'VERTICAL' ? 'V' : 'H'
    fc.assert(
      fc.property(pedidos, (piezas) => {
        const { hojas } = optimizar(piezas, HOJA, { modoCorte: 'DOS_ETAPAS', primerCorte })
        for (const hoja of hojas) {
          const total = orientacion === 'V' ? hoja.ancho - 10 : hoja.largo - 10
          for (const corte of hoja.cortes.filter((c) => c.orientacion === orientacion)) {
            expect([corte.desde, corte.hasta]).toEqual([0, total])
          }
        }
      }),
      { numRuns: 40 },
    )
  })
})

describe('kerf con decimales', () => {
  it.each(['GUILLOTINA_LIBRE', 'DOS_ETAPAS'] satisfies ModoCorte[])(
    'produce hojas válidas (%s)',
    (modoCorte) => {
      fc.assert(
        fc.property(pedidos, fc.constantFrom(3.2, 2.8, 4.4, 0.1), (piezas, kerf) => {
          for (const hoja of optimizar(piezas, HOJA, { modoCorte, kerf }).hojas) {
            expect(validarHoja(hoja, { kerf, refilado_mm: 5 }).errores).toEqual([])
          }
        }),
        { numRuns: 60 },
      )
    },
  )
})
