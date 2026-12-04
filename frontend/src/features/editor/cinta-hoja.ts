import type { HojaResultado } from '@pachiplac/optimizer'
import { cintaDePiezas, type MetrosCinta } from '@pachiplac/shared'

/**
 * Metros de cinta de una hoja ya optimizada. Se recalcula desde las piezas
 * colocadas, con la misma función compartida que usa el backend.
 */
export function metrosDeHoja(hoja: HojaResultado): MetrosCinta {
  return cintaDePiezas(hoja.piezas)
}

/** Colores de cinta presentes en una hoja, en orden de aparición. */
export function coloresDeHoja(hoja: HojaResultado): string[] {
  const colores = new Set<string>()
  for (const pieza of hoja.piezas) {
    for (const color of Object.values(pieza.bordes)) {
      if (color) colores.add(color)
    }
  }
  return [...colores]
}
