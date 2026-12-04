import { execSync } from 'node:child_process'

import { Client } from 'pg'

import { DIR_BACKEND, urlDePruebas } from './base'

/** Recrea la base de pruebas y le aplica todas las migraciones y el seed. */
export default async function preparar(): Promise<void> {
  const url = urlDePruebas()
  const nombre = url.pathname.slice(1)
  const administracion = new URL(url)
  administracion.pathname = '/postgres'

  const cliente = new Client({ connectionString: administracion.toString() })
  await cliente.connect()
  await cliente.query(`DROP DATABASE IF EXISTS "${nombre}" WITH (FORCE)`)
  await cliente.query(`CREATE DATABASE "${nombre}"`)
  await cliente.end()

  const opciones = {
    cwd: DIR_BACKEND,
    env: { ...process.env, DATABASE_URL: url.toString() },
    stdio: 'pipe' as const,
  }
  execSync('npx prisma migrate deploy', opciones)
  execSync('npx prisma db seed', opciones)
}
