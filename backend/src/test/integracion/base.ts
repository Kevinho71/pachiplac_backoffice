/**
 * Base de datos de las pruebas de integración. Se recrea en cada corrida, por eso
 * solo se acepta un servidor local y un nombre terminado en `_test`.
 */
import { readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'

import { parse } from 'dotenv'

// La configuración de integración vive en la raíz del repositorio.
export const DIR_BACKEND = resolve('backend') + sep

export function urlDePruebas(): URL {
  const definida = process.env.TEST_DATABASE_URL
  const url = new URL(
    definida ?? parse(readFileSync(`${DIR_BACKEND}.env`)).DATABASE_URL ?? '',
  )
  if (!definida) url.pathname = `${url.pathname}_test`
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.endsWith('_test')) {
    throw new Error('Las pruebas de integración solo corren contra una base local "*_test"')
  }
  return url
}
