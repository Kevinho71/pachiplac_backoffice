import { describe, expect, it } from 'vitest'

import {
  bordesAOptimizador,
  esquemaCorteSchema,
  validarSeccion,
  type EsquemaCorte,
} from '@pachiplac/shared'
import { optimizar, type PiezaEntrada } from '@pachiplac/optimizer'

import type { OpcionesEditor } from '@/features/editor/editor.types'
import { construirEsquemaDeSeccion, reabrirSeccion } from './esquemaVenta'

const MATERIAL = { largo_mm: 2750, ancho_mm: 1830 }

const OPCIONES: OpcionesEditor = {
  material: 'Melamina',
  hojaLargoMm: 2750,
  hojaAnchoMm: 1830,
  kerf: 4,
  refiladoMm: 5,
  modoCorte: 'GUILLOTINA_LIBRE',
  primerCorte: 'AUTO',
  semilla: 1,
}

function pieza(extra: Partial<PiezaEntrada> = {}): PiezaEntrada {
  return { id: 'p', largo: 1200, ancho: 800, cantidad: 2, puedeRotar: true, bordes: {}, ...extra }
}

function optimizarEn(piezas: PiezaEntrada[], largo: number, ancho: number) {
  return optimizar(piezas, [{ tipo: 'ENTERA', largo, ancho, costoMedias: 2 }], {
    semilla: 1,
  })
}

/** Optimiza, guarda como lo hace la venta y pasa por el contrato (JSON). */
function guardar(piezas: PiezaEntrada[], opciones = OPCIONES): EsquemaCorte {
  const resultado = optimizarEn(piezas, opciones.hojaLargoMm, opciones.hojaAnchoMm)
  const esquema = construirEsquemaDeSeccion(resultado, opciones, 1)
  return esquemaCorteSchema.parse(JSON.parse(JSON.stringify(esquema)))
}

/** Esquema como se guardaba antes: sin `hoja_entera` ni `puede_rotar`. */
function comoVersion1(esquema: EsquemaCorte): EsquemaCorte {
  return {
    ...esquema,
    version: 1,
    secciones: esquema.secciones.map(({ producto_id, hojas }) => ({
      producto_id,
      hojas: hojas.map((hoja) => ({
        ...hoja,
        piezas: hoja.piezas.map(({ puede_rotar: _, ...resto }) => resto),
      })),
    })),
  }
}

describe('reabrir un esquema guardado', () => {
  it.each([
    ['versión actual', (e: EsquemaCorte) => e],
    ['versión 1', comoVersion1],
  ])('un trabajo de media hoja sigue costando 1 media (%s)', (_, convertir) => {
    const guardado = convertir(guardar([pieza()]))
    expect(guardado.secciones[0].hojas.map((h) => h.tipo)).toEqual(['MEDIA_ANCHA'])

    const { piezas, hojaEntera } = reabrirSeccion(guardado.secciones[0], MATERIAL)

    expect(hojaEntera).toEqual(MATERIAL)
    const entradas = piezas.map((p) => ({ ...p, bordes: bordesAOptimizador(p.bordes) }))
    expect(optimizarEn(entradas, hojaEntera!.largo_mm, hojaEntera!.ancho_mm).totalMedias).toBe(1)
  })

  it('conserva una hoja con medidas distintas a las del material', () => {
    const guardado = guardar([pieza()], { ...OPCIONES, hojaLargoMm: 2440, hojaAnchoMm: 2000 })

    const { hojaEntera } = reabrirSeccion(guardado.secciones[0], MATERIAL)

    expect(hojaEntera).toEqual({ largo_mm: 2440, ancho_mm: 2000 })
  })

  it('deduce la hoja entera de una media de versión 1 sin datos del material', () => {
    const guardado = comoVersion1(guardar([pieza()]))

    expect(reabrirSeccion(guardado.secciones[0]).hojaEntera).toEqual(MATERIAL)
  })

  it('conserva la prohibición de rotar', () => {
    const guardado = guardar([pieza({ puedeRotar: false })])

    const { piezas } = reabrirSeccion(guardado.secciones[0], MATERIAL)

    expect(piezas).toMatchObject([{ largo: 1200, ancho: 800, cantidad: 2, puedeRotar: false }])
  })
})

describe('validación de lo que se guarda', () => {
  const PEDIDO = [
    pieza({ id: 'a', cantidad: 5 }),
    pieza({ id: 'b', largo: 700, ancho: 350, cantidad: 9, puedeRotar: false }),
    pieza({ id: 'c', largo: 2740, ancho: 300, cantidad: 1 }),
  ]

  it.each([
    ['GUILLOTINA_LIBRE', 4],
    ['GUILLOTINA_LIBRE', 3.2],
    ['DOS_ETAPAS', 4],
  ] as const)('acepta lo que produce el editor (%s, kerf %s)', (modoCorte, kerf) => {
    const opciones = { ...OPCIONES, modoCorte, kerf }
    const resultado = optimizar(
      PEDIDO,
      [{ tipo: 'ENTERA', largo: 2750, ancho: 1830, costoMedias: 2 }],
      { modoCorte, kerf },
    )
    const guardado = construirEsquemaDeSeccion(resultado, opciones, 1)

    expect(validarSeccion(guardado.secciones[0], guardado)).toEqual([])
  })

  it('rechaza una hoja entera declarada como media', () => {
    const guardado = guardar([pieza({ cantidad: 6 })])
    guardado.secciones[0].hojas[0].tipo = 'MEDIA_ANCHA'

    expect(validarSeccion(guardado.secciones[0], guardado).join()).toMatch(/no corresponden/)
  })

  it('rechaza una secuencia a la que le faltan cortes', () => {
    const guardado = guardar([pieza()])
    guardado.secciones[0].hojas[0].cortes = []

    expect(validarSeccion(guardado.secciones[0], guardado)).not.toEqual([])
  })
})
