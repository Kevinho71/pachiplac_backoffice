import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'

import { aDecimal, comparar, dinero, type Dinero } from '@pachiplac/shared'

import { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import type {
  ActualizarEntregadoInput,
  ActualizarEsquemaInput,
  ActualizarSaldoInput,
  CrearVentaInput,
  ListarVentasQuery,
} from './dto'
import {
  autorizaCorte,
  calcularCintaDeEsquema,
  ajusteDeVenta,
  esquemaCanonico,
  montoConAjuste,
  saldoTrasAbono,
  totalDeItems,
} from './ventas.helpers'
import { exigirEsquemaValido, mediasPorProducto } from './ventas.esquema'
import {
  aDetalle,
  aDinero,
  aResumen,
  esquemaDe,
  type ProductoVenta,
  type VentaCruda,
  type VentaItemCrudo,
} from './ventas.mapper'
import { preciosVigentes } from './ventas.precios'
import type {
  DocumentoImpresion,
  SucursalImpresion,
  VentaDetalle,
  VentaResumen,
} from './ventas.types'

const CON_PRODUCTO = {
  cliente: { select: { id: true, nombre: true, telefono: true } },
  items: {
    include: {
      producto: {
        select: {
          id: true,
          nombre: true,
          categoria: true,
          unidadVenta: true,
          esCintaColocada: true,
        },
      },
    },
  },
} as const

const DATOS_PRODUCTO = CON_PRODUCTO.items.include.producto.select

const SIN_CINTA_COLOCADA =
  'La sucursal no tiene el producto de cinta colocada para cobrar la cinta del esquema'

/** Serializa las ventas de una sucursal: numeración y recálculos sin carreras. */
async function bloquearSucursal(tx: Prisma.TransactionClient, sucursalId: number): Promise<void> {
  await tx.$queryRaw`SELECT id FROM sucursales WHERE id = ${sucursalId} FOR UPDATE`
}

@Injectable()
export class VentasService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(sucursalId: number, filtros: ListarVentasQuery): Promise<VentaResumen[]> {
    const rangoFechas = {
      ...(filtros.desde ? { gte: new Date(`${filtros.desde}T00:00:00.000Z`) } : {}),
      ...(filtros.hasta ? { lte: new Date(`${filtros.hasta}T23:59:59.999Z`) } : {}),
    }

    const ventas = await this.prisma.venta.findMany({
      where: {
        sucursalId,
        ...(Object.keys(rangoFechas).length > 0 ? { fecha: rangoFechas } : {}),
        ...(filtros.esFactura ? { esFactura: filtros.esFactura === 'true' } : {}),
        ...(filtros.entregado ? { entregado: filtros.entregado === 'true' } : {}),
        ...(filtros.clienteId ? { clienteId: filtros.clienteId } : {}),
        ...(filtros.pendientes === 'true' ? { saldo: { gt: 0 } } : {}),
      },
      include: CON_PRODUCTO,
      orderBy: [{ fecha: 'desc' }, { ordenVenta: 'desc' }],
    })

    return ventas.map((venta) => aResumen(venta as VentaCruda))
  }

  async obtener(sucursalId: number, ordenVenta: number): Promise<VentaDetalle> {
    const venta = await this.prisma.venta.findFirst({
      where: { ordenVenta, sucursalId },
      include: CON_PRODUCTO,
    })

    if (!venta) {
      throw new NotFoundException('Venta no encontrada en la sucursal activa')
    }

    return aDetalle(venta)
  }

  /**
   * Crea la venta completa en una transacción: valida productos de la sucursal,
   * copia precios vigentes (R8), recalcula la cinta colocada desde el esquema
   * (secciones 5.9 y 8), asigna el número secuencial por sucursal y guarda saldo.
   */
  async crear(sucursalId: number, input: CrearVentaInput): Promise<VentaDetalle> {
    if (input.cliente_id) {
      const cliente = await this.prisma.cliente.findFirst({
        where: { id: input.cliente_id, sucursalId },
        select: { id: true },
      })
      if (!cliente) {
        throw new BadRequestException('El cliente no pertenece a la sucursal activa')
      }
    }

    const esquema = input.esquema ? esquemaCanonico(input.esquema) : null
    exigirEsquemaValido(esquema)
    const cintaColocadaM = calcularCintaDeEsquema(esquema).total
    const idsEsquema = esquema?.secciones.map((seccion) => seccion.producto_id) ?? []
    const idsProductos = [
      ...new Set([...input.items.map((item) => item.producto_id), ...idsEsquema]),
    ]
    const productos = await this.prisma.producto.findMany({
      where: { id: { in: idsProductos }, sucursalId },
      select: DATOS_PRODUCTO,
    })
    const productoPorId = new Map(productos.map((producto) => [producto.id, producto]))
    if (
      input.items.some((item) => !productoPorId.has(item.producto_id)) ||
      idsEsquema.some((id) => !productoPorId.has(id))
    ) {
      throw new BadRequestException(
        'Todos los ítems deben pertenecer al catálogo de la sucursal activa',
      )
    }

    const cintaColocada = cintaColocadaM > 0 ? await this.buscarCintaColocada(sucursalId) : null
    if (cintaColocadaM > 0 && !cintaColocada) {
      throw new BadRequestException(SIN_CINTA_COLOCADA)
    }

    const ordenVenta = await this.prisma.$transaction(async (tx) => {
      await bloquearSucursal(tx, sucursalId)
      const precioPorProducto = await preciosVigentes(tx, [
        ...idsProductos,
        ...(cintaColocada ? [cintaColocada.id] : []),
      ])

      const items = this.combinarItems(input.items).filter(
        (item) => item.producto_id !== cintaColocada?.id,
      )

      // Las hojas del esquema mandan sobre la cantidad de láminas vendidas.
      for (const [productoId, medias] of mediasPorProducto(esquema)) {
        if (productoPorId.get(productoId)?.categoria !== 'LAMINA' || medias <= 0) continue
        const item = { producto_id: productoId, cantidad: dinero(medias) }
        const indice = items.findIndex((actual) => actual.producto_id === productoId)
        if (indice >= 0) items[indice] = item
        else items.push(item)
      }

      if (cintaColocada && cintaColocadaM > 0) {
        items.push({ producto_id: cintaColocada.id, cantidad: dinero(cintaColocadaM) })
      }

      const itemsConPrecio = items.map((item) => {
        const precio = precioPorProducto.get(item.producto_id)
        if (!precio) {
          const producto = productoPorId.get(item.producto_id) ?? cintaColocada
          throw new BadRequestException(
            `El producto "${producto?.nombre ?? item.producto_id}" no tiene precio vigente`,
          )
        }
        return { ...item, precio_unitario: precio }
      })

      const totalItems = totalDeItems(itemsConPrecio)
      const montoTotal = input.monto_total ?? totalItems
      const saldo = input.saldo ?? montoTotal
      if (comparar(saldo, montoTotal) > 0) {
        throw new BadRequestException('El saldo no puede superar el monto total')
      }

      const ultima = await tx.venta.aggregate({
        where: { sucursalId },
        _max: { numero: true },
      })
      const numero = (ultima._max.numero ?? 0) + 1

      const creada = await tx.venta.create({
        data: {
          sucursalId,
          numero,
          clienteId: input.cliente_id ?? null,
          ...(input.fecha ? { fecha: new Date(input.fecha) } : {}),
          montoTotal,
          saldo,
          metodoPago: input.metodo_pago,
          esFactura: input.es_factura,
          nroFactura: input.es_factura ? (input.nro_factura ?? null) : null,
          entregado: input.entregado,
          ...(esquema ? { esquema } : {}),
          items: {
            create: itemsConPrecio.map((item) => ({
              productoId: item.producto_id,
              cantidad: item.cantidad,
              precioUnitario: item.precio_unitario,
            })),
          },
        },
        select: { ordenVenta: true },
      })

      return creada.ordenVenta
    })

    return this.obtener(sucursalId, ordenVenta)
  }

  async actualizarSaldo(
    sucursalId: number,
    ordenVenta: number,
    input: ActualizarSaldoInput,
  ): Promise<VentaDetalle> {
    const venta = await this.ventaBasica(sucursalId, ordenVenta)
    const saldoActual = aDinero(venta.saldo)
    const montoTotal = aDinero(venta.montoTotal)

    let nuevoSaldo: Dinero
    if (input.abono !== undefined) {
      const resultado = saldoTrasAbono(saldoActual, input.abono)
      if (resultado === null) {
        throw new BadRequestException('El abono no puede superar el saldo pendiente')
      }
      nuevoSaldo = resultado
    } else {
      nuevoSaldo = input.saldo ?? saldoActual
      if (comparar(nuevoSaldo, montoTotal) > 0) {
        throw new BadRequestException('El saldo no puede superar el monto total')
      }
    }

    await this.prisma.venta.update({
      where: { ordenVenta },
      data: { saldo: nuevoSaldo },
    })

    return this.obtener(sucursalId, ordenVenta)
  }

  async actualizarEntregado(
    sucursalId: number,
    ordenVenta: number,
    input: ActualizarEntregadoInput,
  ): Promise<VentaDetalle> {
    await this.ventaBasica(sucursalId, ordenVenta)
    await this.prisma.venta.update({
      where: { ordenVenta },
      data: { entregado: input.entregado },
    })
    return this.obtener(sucursalId, ordenVenta)
  }

  /**
   * Reemplaza el esquema guardado y recalcula todo en la misma transacción:
   * láminas, cinta colocada, monto total (respetando el descuento manual) y
   * saldo a partir de lo ya pagado.
   */
  async actualizarEsquema(
    sucursalId: number,
    ordenVenta: number,
    input: ActualizarEsquemaInput,
  ): Promise<VentaDetalle> {
    const esquema = input.esquema ? esquemaCanonico(input.esquema) : null
    const cintaM = calcularCintaDeEsquema(esquema).total
    const cintaColocada = cintaM > 0 ? await this.buscarCintaColocada(sucursalId) : null
    if (cintaM > 0 && !cintaColocada) {
      throw new BadRequestException(SIN_CINTA_COLOCADA)
    }

    await this.prisma.$transaction(async (tx) => {
      await bloquearSucursal(tx, sucursalId)
      const venta = await tx.venta.findFirst({
        where: { ordenVenta, sucursalId },
        include: CON_PRODUCTO,
      })
      if (!venta) {
        throw new NotFoundException('Venta no encontrada en la sucursal activa')
      }
      const cruda = venta as unknown as VentaCruda
      const anterior = esquemaDe(cruda.esquema)
      exigirEsquemaValido(esquema, anterior)

      const montoAnterior = aDinero(cruda.montoTotal)
      const pagado = dinero(aDecimal(montoAnterior).minus(aDinero(cruda.saldo)))
      const ajuste = ajusteDeVenta(montoAnterior, this.itemsDinero(cruda.items))

      const medias = mediasPorProducto(esquema)
      const idsSecciones = [...medias.keys()]
      const productos =
        idsSecciones.length > 0
          ? await tx.producto.findMany({
              where: { id: { in: idsSecciones }, sucursalId },
              select: DATOS_PRODUCTO,
            })
          : []
      if (productos.length !== idsSecciones.length) {
        throw new BadRequestException(
          'Todos los materiales del esquema deben pertenecer a la sucursal activa',
        )
      }

      // Cantidad que debe quedar en cada ítem gobernado por el esquema (0 = quitarlo).
      const cantidades = new Map<number, number>()
      for (const productoId of mediasPorProducto(anterior).keys()) cantidades.set(productoId, 0)
      for (const producto of productos) {
        if (producto.categoria === 'LAMINA') {
          cantidades.set(producto.id, medias.get(producto.id) ?? 0)
        }
      }
      const itemCinta = cruda.items.find((item) => item.producto.esCintaColocada)
      if (itemCinta) cantidades.set(itemCinta.productoId, 0)
      if (cintaColocada) cantidades.set(itemCinta?.productoId ?? cintaColocada.id, cintaM)

      for (const [productoId, cantidad] of cantidades) {
        await this.fijarCantidad(tx, cruda, ordenVenta, productoId, cantidad)
      }

      const itemsActuales = await tx.ventaItem.findMany({
        where: { ordenVenta },
        select: { cantidad: true, precioUnitario: true },
      })
      const totalItems = totalDeItems(
        itemsActuales.map((item) => ({
          cantidad: aDinero(item.cantidad),
          precio_unitario: aDinero(item.precioUnitario),
        })),
      )
      const montoTotal = montoConAjuste(totalItems, ajuste)
      if (comparar(pagado, montoTotal) > 0) {
        throw new BadRequestException(
          `El nuevo total (${montoTotal}) es menor a lo ya cobrado (${pagado}): ` +
            'ajustá el cobro antes de cambiar el esquema',
        )
      }

      await tx.venta.update({
        where: { ordenVenta },
        data: {
          esquema: esquema ?? Prisma.DbNull,
          montoTotal,
          saldo: dinero(aDecimal(montoTotal).minus(pagado)),
        },
      })
    })

    return this.obtener(sucursalId, ordenVenta)
  }

  /** Deja el ítem de un producto en `cantidad`; lo crea al precio vigente si falta. */
  private async fijarCantidad(
    tx: Prisma.TransactionClient,
    venta: VentaCruda,
    ordenVenta: number,
    productoId: number,
    cantidad: number,
  ): Promise<void> {
    const item = venta.items.find((actual) => actual.productoId === productoId)
    if (cantidad <= 0) {
      if (item) await tx.ventaItem.delete({ where: { id: item.id } })
      return
    }
    if (item) {
      await tx.ventaItem.update({ where: { id: item.id }, data: { cantidad: dinero(cantidad) } })
      return
    }
    const precio = (await preciosVigentes(tx, [productoId])).get(productoId)
    if (!precio) {
      throw new BadRequestException(
        'Un producto del esquema no tiene precio vigente para agregarlo a la venta',
      )
    }
    await tx.ventaItem.create({
      data: { ordenVenta, productoId, cantidad: dinero(cantidad), precioUnitario: precio },
    })
  }

  async documentoImpresion(
    sucursalId: number,
    ordenVenta: number,
    tipo: 'NOTA' | 'PEDIDO',
  ): Promise<DocumentoImpresion> {
    const venta = await this.obtener(sucursalId, ordenVenta)
    if (tipo === 'PEDIDO' && !venta.esquema) {
      throw new BadRequestException('La venta no tiene esquema de corte para imprimir el pedido')
    }

    const sucursal = await this.prisma.sucursal.findUnique({ where: { id: sucursalId } })
    if (!sucursal) {
      throw new NotFoundException('Sucursal no encontrada')
    }

    const autorizado = autorizaCorte(venta.monto_total, venta.saldo)
    const sucursalImpresion: SucursalImpresion = {
      id: sucursal.id,
      nombre: sucursal.nombre,
      ciudad: sucursal.ciudad,
      direccion: sucursal.direccion,
      telefono: sucursal.telefono,
    }

    return {
      tipo,
      autorizado,
      aviso: autorizado
        ? null
        : 'El saldo pendiente supera la mitad del total. Podés imprimir igual bajo tu criterio.',
      venta,
      sucursal: sucursalImpresion,
    }
  }

  private async ventaBasica(
    sucursalId: number,
    ordenVenta: number,
  ): Promise<{
    montoTotal: { toFixed(decimales: number): string }
    saldo: { toFixed(decimales: number): string }
  }> {
    const venta = await this.prisma.venta.findFirst({
      where: { ordenVenta, sucursalId },
      select: { montoTotal: true, saldo: true },
    })
    if (!venta) {
      throw new NotFoundException('Venta no encontrada en la sucursal activa')
    }
    return venta
  }

  private async buscarCintaColocada(sucursalId: number): Promise<ProductoVenta | null> {
    return this.prisma.producto.findFirst({
      where: { sucursalId, categoria: 'CINTA', esCintaColocada: true },
      select: DATOS_PRODUCTO,
      orderBy: [{ activo: 'desc' }, { id: 'asc' }],
    })
  }

  /** Une ítems repetidos del mismo producto y normaliza su cantidad. */
  private combinarItems(
    items: ReadonlyArray<{ producto_id: number; cantidad: string }>,
  ): Array<{ producto_id: number; cantidad: Dinero }> {
    const cantidades = new Map<number, Dinero>()
    for (const item of items) {
      const anterior = cantidades.get(item.producto_id)
      cantidades.set(
        item.producto_id,
        anterior ? dinero(aDecimal(anterior).plus(item.cantidad)) : dinero(item.cantidad),
      )
    }
    return [...cantidades].map(([producto_id, cantidad]) => ({ producto_id, cantidad }))
  }

  private itemsDinero(
    items: VentaItemCrudo[],
  ): Array<{ cantidad: Dinero; precio_unitario: Dinero }> {
    return items.map((item) => ({
      cantidad: aDinero(item.cantidad),
      precio_unitario: aDinero(item.precioUnitario),
    }))
  }
}
