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

describe('piezas grandes', () => {
  const grandes = fc
    .array(
      fc.record({
        largo: fc.integer({ min: 50, max: 2740 }),
        ancho: fc.integer({ min: 50, max: 1800 }),
        cantidad: fc.integer({ min: 1, max: 5 }),
        puedeRotar: fc.boolean(),
      }),
      { minLength: 1, maxLength: 6 },
    )
    .map((filas): PiezaEntrada[] => filas.map((f, i) => ({ ...f, id: `p${i}`, bordes: {} })))

  it('dos etapas no falla cuando una tira posible no entra en ninguna hoja', () => {
    const resultado = optimizar(
      [{ id: 'a', largo: 2000, ancho: 500, cantidad: 5, puedeRotar: true, bordes: {} }],
      HOJA,
      { modoCorte: 'DOS_ETAPAS', primerCorte: 'HORIZONTAL' },
    )

    expect(resultado.hojas.flatMap((hoja) => hoja.piezas)).toHaveLength(5)
  })

  it.each(['VERTICAL', 'HORIZONTAL', 'AUTO'] satisfies PrimerCorte[])(
    'dos etapas coloca o descarta cada pieza (%s)',
    (primerCorte) => {
      fc.assert(
        fc.property(grandes, (piezas) => {
          const resultado = optimizar(piezas, HOJA, { modoCorte: 'DOS_ETAPAS', primerCorte })
          const pedidas = piezas.filter((p) => !resultado.noCaben.includes(p.id))
          expect(resultado.hojas.flatMap((hoja) => hoja.piezas)).toHaveLength(
            pedidas.reduce((total, p) => total + p.cantidad, 0),
          )
        }),
        { numRuns: 150 },
      )
    },
  )
})

describe('cinta de piezas que no caben', () => {
  it('no se cuenta en los metros', () => {
    const resultado = optimizar(
      [
        { id: 'a', largo: 800, ancho: 400, cantidad: 1, puedeRotar: false, bordes: { sup: 'B' } },
        { id: 'z', largo: 5000, ancho: 400, cantidad: 1, puedeRotar: false, bordes: { sup: 'B' } },
      ],
      HOJA,
    )

    expect(resultado.noCaben).toEqual(['z'])
    expect(resultado.metrosCinta).toEqual({ total: 0.8, porColor: { B: 0.8 } })
  })
})
