import type { ReactNode } from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { editorVenta, EditorStoreContext } from '@/features/editor/editor.store'
import { OpcionesPanel } from '@/features/editor/components/OpcionesPanel'
import { PiezasTable } from '@/features/editor/components/PiezasTable'
import { ResultadoPanel } from '@/features/editor/components/ResultadoPanel'
import { ResumenPanel } from '@/features/editor/components/ResumenPanel'

/** Editor de cortes de una sección de venta, con el encabezado de cada pantalla. */
export function EditorDeSeccion({
  encabezado,
  error,
}: {
  encabezado: ReactNode
  error: string | null
}) {
  return (
    <EditorStoreContext.Provider value={editorVenta}>
      <div>
        <div className="no-print mb-6 flex flex-wrap items-end justify-between gap-3">
          {encabezado}
        </div>

        {error ? (
          <Alert variant="destructive" className="no-print mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="no-print space-y-6">
          <ResumenPanel />
          <div className="grid gap-6 xl:grid-cols-[340px_minmax(0,1fr)] xl:items-start">
            <div className="min-w-0 xl:sticky xl:top-20">
              <OpcionesPanel />
            </div>
            <div className="min-w-0 space-y-6">
              <PiezasTable />
              <ResultadoPanel />
            </div>
          </div>
        </div>
      </div>
    </EditorStoreContext.Provider>
  )
}
