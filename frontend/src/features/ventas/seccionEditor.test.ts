import { beforeEach, describe, expect, it } from 'vitest'

import { optimizar } from '@pachiplac/optimizer'

import { crearEditorStore, resultadoVigente } from '@/features/editor/editor.store'
import { construirEsquemaDeSeccion, reemplazarSeccion } from './esquemaVenta'
import { useVentaDraft } from './ventaDraft.store'

const PIEZA = {
  id: 'p',
  etiqueta: '',
  largo: 800,
  ancho: 400,
  cantidad: 1,
  puedeRotar: true,
  bordes: { sup: null, inf: null, izq: null, der: null },
}

function seccion(productoId: number, kerf = 4) {
  const editor = crearEditorStore([])
  const opciones = { ...editor.getState().opciones, kerf }
  const resultado = optimizar(
    [{ ...PIEZA, bordes: {} }],
    [{ tipo: 'ENTERA', largo: 2750, ancho: 1830, costoMedias: 2 }],
    { kerf },
  )
  return construirEsquemaDeSeccion(resultado, opciones, productoId)
}

describe('resultadoVigente', () => {
  function calculado() {
    const state = crearEditorStore([PIEZA]).getState()
    const { piezas, opciones } = state
    const resultado = optimizar([], [{ tipo: 'ENTERA', largo: 2750, ancho: 1830, costoMedias: 2 }])
    return {
      piezas,
      opciones,
      resultado: { resultado, piezas, opciones, calculadoEn: new Date() },
    }
  }

  it('deja de valer al cambiar piezas u opciones de corte', () => {
    const estado = calculado()
    expect(resultadoVigente(estado)).toBe(true)
    expect(resultadoVigente({ ...estado, piezas: [...estado.piezas] })).toBe(false)
    expect(resultadoVigente({ ...estado, opciones: { ...estado.opciones, kerf: 3 } })).toBe(false)
  })

  it('sigue valiendo si solo cambia el nombre del material', () => {
    const estado = calculado()
    const opciones = { ...estado.opciones, material: 'Otro rótulo' }
    expect(resultadoVigente({ ...estado, opciones })).toBe(true)
  })
})

describe('reemplazarSeccion', () => {
  const base = () => reemplazarSeccion(seccion(1), -1, seccion(1, 3))!

  it('agrega una sección conservando la sierra de cada una', () => {
    expect(base().secciones.map((s) => s.kerf_mm)).toEqual([4, 3])
  })

  it('reemplaza solo la sección indicada aunque compartan material', () => {
    const nuevo = reemplazarSeccion(base(), 1, seccion(1, 2))!
    expect(nuevo.secciones.map((s) => s.kerf_mm)).toEqual([4, 2])
  })
})

describe('borrador de venta', () => {
  const draft = () => useVentaDraft.getState()
  const guardar = (id: string, medias: number) =>
    draft().upsertSeccion({
      id,
      producto_id: 1,
      material: 'M',
      largo_mm: 2750,
      ancho_mm: 1830,
      total_medias: medias,
      esquema: seccion(1),
    })

  beforeEach(() => {
    draft().reset()
    draft().addItem({
      producto_id: 1,
      nombre: 'M',
      categoria: 'LAMINA',
      unidad_venta: 'MEDIA',
      cantidad: '0.00',
      precio_unitario: '1.00',
      stock: null,
    })
  })

  it('la cantidad de lámina suma las secciones y baja al quitarlas', () => {
    guardar('a', 2)
    guardar('b', 1)
    expect(draft().items[0].cantidad).toBe('3.00')

    draft().removeSeccion('a')
    expect(draft().items[0].cantidad).toBe('1.00')

    draft().removeSeccion('b')
    expect(draft().items).toEqual([])
  })
})
