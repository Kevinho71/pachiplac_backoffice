import {
  aDecimal,
  comparar,
  dinero,
  esquemaCorteSchema,
  type CategoriaProducto,
  type Dinero,
  type EsquemaCorte,
  type UnidadVenta,
} from '@pachiplac/shared'

import { autorizaCorte, calcularCintaDeEsquema } from './ventas.helpers'
import type { ClienteVenta, VentaDetalle, VentaItemDetalle, VentaResumen } from './ventas.types'

/** Filas de Prisma tal como las lee el servicio y su traducción al contrato. */

export interface ProductoVenta {
  id: number
  nombre: string
  categoria: CategoriaProducto
  unidadVenta: UnidadVenta
  esCintaColocada: boolean
}

export interface VentaItemCrudo {
  id: number
  productoId: number
  cantidad: { toFixed(decimales: number): string }
  precioUnitario: { toFixed(decimales: number): string }
  producto: ProductoVenta
}

/** Convierte un `Decimal` de Prisma (o similar) al `Dinero` string del contrato. */
export function aDinero(valor: { toFixed(decimales: number): string }): Dinero {
  return dinero(valor.toFixed(2))
}

export interface VentaCruda {
  ordenVenta: number
  sucursalId: number
  numero: number
  clienteId: number | null
  fecha: Date
  montoTotal: { toFixed(decimales: number): string }
  saldo: { toFixed(decimales: number): string }
  metodoPago: string
  esFactura: boolean
  nroFactura: string | null
  entregado: boolean
  esquema: unknown
  cliente: { id: number; nombre: string; telefono: string | null } | null
  items: VentaItemCrudo[]
}

export function esquemaDe(valor: unknown): EsquemaCorte | null {
  if (valor === null || valor === undefined) return null
  const resultado = esquemaCorteSchema.safeParse(valor)
  return resultado.success ? resultado.data : null
}

export function aResumen(venta: VentaCruda): VentaResumen {
  const montoTotal = aDinero(venta.montoTotal)
  const saldo = aDinero(venta.saldo)
  const esquema = esquemaDe(venta.esquema)

  return {
    orden_venta: venta.ordenVenta,
    sucursal_id: venta.sucursalId,
    numero: venta.numero,
    cliente_id: venta.clienteId,
    cliente: aCliente(venta.cliente),
    fecha: venta.fecha.toISOString(),
    monto_total: montoTotal,
    saldo,
    pagado: dinero(aDecimal(montoTotal).minus(saldo)),
    cancelada: comparar(saldo, '0') === 0,
    metodo_pago: venta.metodoPago,
    es_factura: venta.esFactura,
    nro_factura: venta.nroFactura,
    entregado: venta.entregado,
    cantidad_items: venta.items.length,
    cinta_colocada_m: esquema ? calcularCintaDeEsquema(esquema).total : 0,
    tiene_esquema: esquema !== null,
    hojas_corte: esquema
      ? esquema.secciones.reduce((total, seccion) => total + seccion.hojas.length, 0)
      : 0,
    corte_autorizado: autorizaCorte(montoTotal, saldo),
  }
}

export function aDetalle(venta: VentaCruda): VentaDetalle {
  return {
    ...aResumen(venta),
    esquema: esquemaDe(venta.esquema),
    items: venta.items.map((item) => aItem(item)),
  }
}

function aItem(item: VentaItemCrudo): VentaItemDetalle {
  const cantidad = aDinero(item.cantidad)
  const precioUnitario = aDinero(item.precioUnitario)
  return {
    id: item.id,
    producto_id: item.productoId,
    producto_nombre: item.producto.nombre,
    categoria: item.producto.categoria,
    unidad_venta: item.producto.unidadVenta,
    cantidad,
    precio_unitario: precioUnitario,
    subtotal: dinero(aDecimal(cantidad).times(precioUnitario)),
  }
}

function aCliente(cliente: VentaCruda['cliente']): ClienteVenta | null {
  if (!cliente) return null
  return { id: cliente.id, nombre: cliente.nombre, telefono: cliente.telefono }
}
