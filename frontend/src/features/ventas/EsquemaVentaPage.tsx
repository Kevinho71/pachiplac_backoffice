import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Check, Loader2 } from 'lucide-react'
import { useStore } from 'zustand'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { editorVenta } from '@/features/editor/editor.store'
import { useProductos } from '@/features/catalogo/useCatalogo'
import { cargarSeccion, tomarSeccion } from './seccionEditor'
import { EditorDeSeccion } from './EditorDeSeccion'
import { useVentaDraft } from './ventaDraft.store'

export function EsquemaVentaPage() {
  const navigate = useNavigate()
  const draft = useVentaDraft()
  const editor = draft.editor
  const estado = useStore(editorVenta, (state) => state.estado)
  const productos = useProductos({ activo: true })
  const cargado = useRef<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!editor || cargado.current === editor.key) return
    cargado.current = editor.key
    cargarSeccion({
      esquema: editor.esquema,
      indice: 0,
      nombre: editor.material,
      material: { largo_mm: editor.largo_mm, ancho_mm: editor.ancho_mm },
    })
  }, [editor])

  if (!editor) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          No hay un esquema en edición. Volvé a la venta y elegí un material.
        </AlertDescription>
      </Alert>
    )
  }

  const guardar = (): void => {
    setError(null)
    const tomada = tomarSeccion(editor.producto_id)
    if (tomada.error !== null) {
      setError(tomada.error)
      return
    }

    const { esquema, totalMedias } = tomada
    const { opciones } = editorVenta.getState()
    const seccionId = editor.seccionId ?? crypto.randomUUID()
    const material = tomada.material || editor.material

    draft.upsertSeccion({
      id: seccionId,
      producto_id: editor.producto_id,
      material,
      largo_mm: opciones.hojaLargoMm,
      ancho_mm: opciones.hojaAnchoMm,
      total_medias: totalMedias,
      esquema,
    })

    const producto = productos.data?.find((item) => item.id === editor.producto_id)
    // Si el ítem ya existe, el borrador ajusta su cantidad con todas las secciones.
    if (!draft.items.some((item) => item.producto_id === editor.producto_id)) {
      draft.addItem({
        producto_id: editor.producto_id,
        nombre: producto?.nombre ?? material,
        categoria: 'LAMINA',
        unidad_venta: 'MEDIA',
        cantidad: totalMedias.toFixed(2),
        precio_unitario: producto?.precio_vigente ?? '0.00',
        stock: producto?.stock ?? null,
      })
    }

    draft.setEditor(null)
    void navigate('/ventas/nueva')
  }

  return (
    <EditorDeSeccion
      error={error}
      encabezado={
        <>
          <div>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              onClick={guardar}
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
              Volver y guardar esquema
            </button>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">Esquema de corte</h1>
            <p className="text-sm text-muted-foreground">{editor.material}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                draft.setEditor(null)
                void navigate('/ventas/nueva')
              }}
            >
              Descartar
            </Button>
            <Button size="sm" onClick={guardar} disabled={estado === 'calculando'}>
              {estado === 'calculando' ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <Check aria-hidden="true" className="h-4 w-4" />
              )}
              Usar este esquema
            </Button>
          </div>
        </>
      }
    />
  )
}
