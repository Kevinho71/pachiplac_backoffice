import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { EsquemaCorte } from '@pachiplac/shared'

import { PrismaService } from '../../prisma/prisma.service'
import { ProductosService } from '../../productos/productos.service'
import { VentasService } from '../../ventas/ventas.service'
import { DIR_BACKEND, urlDePruebas } from './base'

process.env.DATABASE_URL = urlDePruebas().toString()

const prisma = new PrismaService()
const productos = new ProductosService(prisma)
const ventas = new VentasService(prisma)

let sucursal: number
let otraSucursal: number
let lamina: number
let cinta: number

/** Media hoja con una pieza de 800 × 400 y cinta en un lado largo. */
function esquema(): EsquemaCorte {
  return {
    version: 2,
    kerf_mm: 4,
    refilado_mm: 5,
    modo: 'GUILLOTINA_LIBRE',
    secciones: [
      {
        producto_id: lamina,
        hoja_entera: { largo_mm: 2750, ancho_mm: 1830 },
        hojas: [
          {
            tipo: 'MEDIA_ANCHA',
            largo_mm: 2750,
            ancho_mm: 915,
            piezas: [
              {
                id: 'p1',
                x: 0,
                y: 0,
                w: 800,
                h: 400,
                rotada: false,
                puede_rotar: true,
                bordes: { sup: 'Blanco', inf: null, izq: null, der: null },
              },
            ],
            cortes: [
              { n: 1, orientacion: 'H', posicion: 402, desde: 0, hasta: 2740 },
              { n: 2, orientacion: 'V', posicion: 802, desde: 0, hasta: 402 },
            ],
          },
        ],
      },
    ],
    cinta: { total_m: 0, por_color: {} },
  }
}

const crearVenta = (extra: { saldo?: string; conEsquema?: boolean } = {}) =>
  ventas.crear(sucursal, {
    metodo_pago: 'Efectivo',
    es_factura: false,
    entregado: false,
    ...(extra.saldo === undefined ? {} : { saldo: extra.saldo }),
    ...(extra.conEsquema === false ? {} : { esquema: esquema() }),
    items: [{ producto_id: lamina, cantidad: '1.00' }],
  })

beforeAll(async () => {
  await prisma.$connect()
  const [primera, segunda] = await prisma.sucursal.findMany({ orderBy: { id: 'asc' } })
  sucursal = primera.id
  otraSucursal = segunda.id
  cinta = (await prisma.producto.findFirstOrThrow({
    where: { sucursalId: sucursal, esCintaColocada: true },
  })).id
  lamina = (
    await productos.crear(sucursal, {
      categoria: 'LAMINA',
      nombre: 'Melamina de prueba',
      unidad_venta: 'MEDIA',
      precio_inicial: '150.00',
      lamina: { tipo: 'melamina', espesor_mm: 18, largo_mm: 2750, ancho_mm: 1830 },
    })
  ).id
})

afterAll(async () => {
  await prisma.$disconnect()
})

describe('migración de la cinta colocada', () => {
  it('marca el producto que antes se reconocía por el nombre', async () => {
    const url = urlDePruebas()
    const cliente = new Client({ connectionString: url.toString() })
    await cliente.connect()
    const sql = (carpeta: string) =>
      readFileSync(`${DIR_BACKEND}prisma/migrations/${carpeta}/migration.sql`, 'utf8')
    try {
      // Esquema aparte con los datos tal como estaban antes de la migración.
      await cliente.query('CREATE SCHEMA previo; SET search_path TO previo')
      await cliente.query(sql('20261109021235_init').replaceAll('"public".', ''))
      await cliente.query(`
        INSERT INTO sucursales (nombre, ciudad) VALUES ('A', 'A');
        INSERT INTO productos (sucursal_id, categoria, nombre, unidad_venta)
        VALUES (1, 'CINTA', 'Cinta de canto COLOCADA', 'METRO'),
               (1, 'CINTA', 'Cinta de canto suelta', 'METRO')`)
      await cliente.query(sql('20261204000000_producto_es_cinta_colocada'))
      const { rows } = await cliente.query<{ es_cinta_colocada: boolean }>(
        'SELECT es_cinta_colocada FROM productos ORDER BY id',
      )
      expect(rows.map((fila) => fila.es_cinta_colocada)).toEqual([true, false])
    } finally {
      await cliente.query('DROP SCHEMA IF EXISTS previo CASCADE')
      await cliente.end()
    }
  })
})

describe('esquema de Prisma', () => {
  it('coincide con las migraciones (migrate dev no propone cambios)', () => {
    const sql = execSync(
      'npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script',
      { cwd: DIR_BACKEND, env: process.env, encoding: 'utf8', stdio: 'pipe' },
    )

    expect(sql).toContain('This is an empty migration')
  })

  it('deja que la base calcule el costo unitario de una compra', async () => {
    const compra = await prisma.compra.create({
      data: { sucursalId: sucursal, productoId: lamina, cantidad: 4, costoTotal: '100.00' },
    })

    expect(compra.costoUnitario?.toFixed(2)).toBe('25.00')
    // Otras pruebas miran el stock de esta lámina.
    await prisma.compra.delete({ where: { id: compra.id } })
  })
})

describe('ventas contra PostgreSQL', () => {
  it('cobra media hoja y la cinta, con subtotales y stock calculados', async () => {
    const venta = await crearVenta()

    expect(venta.items.map((i) => [i.producto_id, i.cantidad, i.subtotal])).toEqual([
      [lamina, '1.00', '150.00'],
      [cinta, '0.80', '2.40'],
    ])
    expect(venta.monto_total).toBe('152.40')

    const [fila] = await prisma.$queryRaw<Array<{ stock: unknown }>>`
      SELECT stock FROM stock WHERE producto_id = ${lamina}`
    expect(Number(fila.stock)).toBe(-1)
  })

  it('numera sin choques las altas simultáneas', async () => {
    const creadas = await Promise.all(Array.from({ length: 8 }, () => crearVenta()))

    const numeros = creadas.map((v) => v.numero).sort((a, b) => a - b)
    expect(numeros).toEqual(Array.from({ length: 8 }, (_, i) => numeros[0] + i))
  })

  it('sigue cobrando la cinta aunque se renombre el producto', async () => {
    await prisma.producto.update({ where: { id: cinta }, data: { nombre: 'Canto puesto' } })

    const venta = await crearVenta()

    expect(venta.items.map((i) => i.producto_id)).toContain(cinta)
  })

  it('quita lámina y cinta al eliminar el esquema de una venta sin cobros', async () => {
    const venta = await crearVenta()

    const editada = await ventas.actualizarEsquema(sucursal, venta.orden_venta, { esquema: null })

    expect(editada.items).toEqual([])
    expect([editada.monto_total, editada.saldo]).toEqual(['0.00', '0.00'])
  })

  it('deshace todo si el nuevo total es menor a lo cobrado', async () => {
    const venta = await crearVenta({ saldo: '0.00' })

    await expect(
      ventas.actualizarEsquema(sucursal, venta.orden_venta, { esquema: null }),
    ).rejects.toThrow(/menor a lo ya cobrado/)

    const intacta = await ventas.obtener(sucursal, venta.orden_venta)
    expect(intacta.items).toHaveLength(2)
    expect(intacta.esquema).not.toBeNull()
  })

  it('reedita un esquema leído desde la base', async () => {
    const venta = await crearVenta()

    const editada = await ventas.actualizarEsquema(sucursal, venta.orden_venta, {
      esquema: venta.esquema,
    })

    expect(editada.monto_total).toBe(venta.monto_total)
    expect(editada.items).toHaveLength(2)
  })

  it('no muestra ventas de otra sucursal', async () => {
    const venta = await crearVenta({ conEsquema: false })

    await expect(ventas.obtener(otraSucursal, venta.orden_venta)).rejects.toThrow(
      /no encontrada/,
    )
  })
})
