import type { MedidasHoja, SeccionEsquema } from './esquema'
import { validarHoja } from './guillotina'

/** Medidas que debe tener una hoja según su tipo y la hoja entera de la sección. */
function medidasDeTipo(
  tipo: SeccionEsquema['hojas'][number]['tipo'],
  entera: MedidasHoja,
): MedidasHoja {
  if (tipo === 'MEDIA_LARGA') {
    return { largo_mm: Math.floor(entera.largo_mm / 2), ancho_mm: entera.ancho_mm }
  }
  if (tipo === 'MEDIA_ANCHA') {
    return { largo_mm: entera.largo_mm, ancho_mm: Math.floor(entera.ancho_mm / 2) }
  }
  return entera
}

/**
 * Errores de una sección que se va a guardar: el tipo de cada hoja (que fija el
 * precio) debe corresponder a sus medidas y la hoja debe poder cortarse con la
 * secuencia indicada. Requiere el formato de la versión 2.
 */
export function validarSeccion(
  seccion: SeccionEsquema,
  porDefecto: { kerf_mm: number; refilado_mm: number },
): string[] {
  const entera = seccion.hoja_entera
  if (!entera) return ['El esquema es de una versión anterior: volvé a optimizarlo']
  if (seccion.hojas.length === 0) return ['La sección no tiene hojas']

  const kerf = seccion.kerf_mm ?? porDefecto.kerf_mm
  const refilado_mm = seccion.refilado_mm ?? porDefecto.refilado_mm

  return seccion.hojas.flatMap((hoja, indice) => {
    const nombre = `Hoja ${indice + 1}`
    const esperadas = medidasDeTipo(hoja.tipo, entera)
    if (hoja.largo_mm !== esperadas.largo_mm || hoja.ancho_mm !== esperadas.ancho_mm) {
      return [`${nombre}: las medidas no corresponden al tipo ${hoja.tipo}`]
    }
    if (hoja.piezas.length === 0) return [`${nombre}: no tiene piezas`]

    const { errores } = validarHoja(
      {
        largo: hoja.largo_mm,
        ancho: hoja.ancho_mm,
        piezas: hoja.piezas.map((p) => ({ idPieza: p.id, x: p.x, y: p.y, w: p.w, h: p.h })),
        cortes: hoja.cortes,
      },
      { kerf, refilado_mm, exigirSecuencia: true },
    )
    return errores.map((error) => `${nombre}: ${error}`)
  })
}
