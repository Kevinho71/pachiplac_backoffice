import { BadRequestException } from '@nestjs/common'

import { validarSeccion, type EsquemaCorte } from '@pachiplac/shared'

import { totalMediasDeSeccion } from './ventas.helpers'

/**
 * Rechaza un esquema que no se pueda cortar o cuyas hojas no correspondan a su
 * tipo. Las secciones guardadas antes de la versión 2 se aceptan solo si llegan
 * sin cambios en sus hojas.
 */
export function exigirEsquemaValido(
  esquema: EsquemaCorte | null,
  anterior: EsquemaCorte | null = null,
): void {
  const huella = (seccion: EsquemaCorte['secciones'][number]): string =>
    JSON.stringify([seccion.producto_id, seccion.hojas])
  const guardadas = new Set(
    anterior?.secciones.filter((seccion) => !seccion.hoja_entera).map(huella),
  )

  for (const seccion of esquema?.secciones ?? []) {
    if (!seccion.hoja_entera && guardadas.has(huella(seccion))) continue
    const errores = validarSeccion(seccion, esquema as EsquemaCorte)
    if (errores.length > 0) {
      throw new BadRequestException(`Esquema de corte inválido. ${errores[0]}`)
    }
  }
}

/** Medias que consume cada material, sumando todas sus secciones. */
export function mediasPorProducto(esquema: EsquemaCorte | null): Map<number, number> {
  const medias = new Map<number, number>()
  for (const seccion of esquema?.secciones ?? []) {
    medias.set(
      seccion.producto_id,
      (medias.get(seccion.producto_id) ?? 0) + totalMediasDeSeccion(seccion),
    )
  }
  return medias
}
