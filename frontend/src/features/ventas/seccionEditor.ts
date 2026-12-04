import { ESQUEMA_VERSION, type EsquemaCorte, type MedidasHoja } from '@pachiplac/shared'

import { editorVenta, resultadoVigente } from '@/features/editor/editor.store'
import { construirEsquemaDeSeccion, reabrirSeccion } from './esquemaVenta'

interface SeccionACargar {
  /** Esquema que contiene la sección a reeditar; `null` si es nueva. */
  esquema: EsquemaCorte | null
  indice: number
  nombre: string
  material: MedidasHoja
}

/** Carga en el editor de ventas una sección nueva o guardada y la optimiza. */
export function cargarSeccion({ esquema, indice, nombre, material }: SeccionACargar): void {
  const seccion = esquema?.secciones[indice]
  const { piezas, hojaEntera } = seccion
    ? reabrirSeccion(seccion, material)
    : { piezas: [], hojaEntera: material }
  const { largo_mm, ancho_mm } = hojaEntera ?? material
  const guardado = seccion ? esquema : null

  editorVenta.getState().cargar(piezas, {
    material: nombre,
    hojaLargoMm: largo_mm,
    hojaAnchoMm: ancho_mm,
    kerf: seccion?.kerf_mm ?? guardado?.kerf_mm ?? 4,
    refiladoMm: seccion?.refilado_mm ?? guardado?.refilado_mm ?? 5,
    modoCorte: guardado?.modo ?? 'GUILLOTINA_LIBRE',
    primerCorte: 'AUTO',
  })
  if (piezas.length > 0) void editorVenta.getState().optimizar()
}

export type SeccionTomada =
  { error: string } | { error: null; esquema: EsquemaCorte; totalMedias: number; material: string }

/** Toma el resultado del editor como esquema de una sección, si se puede guardar. */
export function tomarSeccion(productoId: number): SeccionTomada {
  const estado = editorVenta.getState()
  const calculo = estado.resultado
  if (!calculo || calculo.resultado.hojas.length === 0) {
    return { error: 'Optimizá el pedido antes de usar el esquema.' }
  }
  if (!resultadoVigente(estado)) {
    return { error: 'Cambiaste piezas u opciones: volvé a optimizar antes de guardar.' }
  }
  if (calculo.resultado.noCaben.length > 0) {
    return {
      error: 'Hay piezas que no caben en la hoja. Ajustá las medidas o la hoja antes de guardar.',
    }
  }
  const esquema = construirEsquemaDeSeccion(calculo.resultado, calculo.opciones, productoId)
  return {
    error: null,
    esquema: { ...esquema, version: ESQUEMA_VERSION },
    totalMedias: calculo.resultado.totalMedias,
    material: estado.opciones.material.trim(),
  }
}
