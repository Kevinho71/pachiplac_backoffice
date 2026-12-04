import type { Dinero } from '@pachiplac/shared'

import type { Prisma } from '../generated/prisma/client'
import { aDinero } from './ventas.mapper'

/** Precio vigente de cada producto pedido; los que no tienen quedan fuera. */
export async function preciosVigentes(
  tx: Prisma.TransactionClient,
  productoIds: number[],
): Promise<Map<number, Dinero>> {
  const historial = await tx.precioHistorial.findMany({
    where: { productoId: { in: productoIds }, vigenteDesde: { lte: new Date() } },
    orderBy: { vigenteDesde: 'desc' },
  })
  const precios = new Map<number, Dinero>()
  for (const precio of historial) {
    if (!precios.has(precio.productoId)) precios.set(precio.productoId, aDinero(precio.precio))
  }
  return precios
}
