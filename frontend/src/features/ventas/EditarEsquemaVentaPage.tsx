import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Check, Loader2 } from 'lucide-react'
import { useStore } from 'zustand'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { editorVenta } from '@/features/editor/editor.store'
import { useProductos } from '@/features/catalogo/useCatalogo'
import { cargarSeccion, tomarSeccion } from './seccionEditor'
import { EditorDeSeccion } from './EditorDeSeccion'
import { reemplazarSeccion } from './esquemaVenta'
import { useActualizarEsquema, useVenta } from './useVentas'

export function EditarEsquemaVentaPage() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const ordenVenta = Number(id)
  const productoId = Number(searchParams.get('productoId'))
  const venta = useVenta(Number.isFinite(ordenVenta) ? ordenVenta : null)
  const productos = useProductos({ activo: true })
  const actualizar = useActualizarEsquema(ordenVenta)
  const estado = useStore(editorVenta, (state) => state.estado)
  const cargado = useRef(false)
  const [error, setError] = useState<string | null>(null)

  // Un material puede tener varias secciones: manda la posición si coincide.
  const secciones = venta.data?.esquema?.secciones ?? []
  const pedida = Number(searchParams.get('seccion') ?? -1)
  const indice =
    secciones[pedida]?.producto_id === productoId
      ? pedida
      : secciones.findIndex((seccion) => seccion.producto_id === productoId)

  useEffect(() => {
    if (cargado.current) return
    if (!venta.data || !Number.isFinite(productoId)) return
    if (productos.isPending) return
    cargado.current = true

    const producto = productos.data?.find((actual) => actual.id === productoId)
    cargarSeccion({
      esquema: venta.data.esquema,
      indice,
      nombre: producto?.nombre ?? `Material #${productoId}`,
      material: {
        largo_mm: producto?.lamina?.largo_mm ?? 2750,
        ancho_mm: producto?.lamina?.ancho_mm ?? 1830,
      },
    })
  }, [venta.data, productoId, indice, productos.data, productos.isPending])

  const guardar = (): void => {
    setError(null)
    if (!venta.data) return
    const tomada = tomarSeccion(productoId)
    if (tomada.error !== null) {
      setError(tomada.error)
      return
    }
    const esquema = reemplazarSeccion(venta.data.esquema, indice, tomada.esquema)
    if (!esquema) return

    actualizar.mutate(esquema, {
      onSuccess: () => {
        void navigate(`/ventas/${ordenVenta}`)
      },
      onError: (causa) =>
        setError(
          causa instanceof Error ? causa.message : 'No se pudo guardar el esquema de la venta.',
        ),
    })
  }

  if (!Number.isFinite(productoId)) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Elegí un material para editar su esquema.</AlertDescription>
      </Alert>
    )
  }

  return (
    <EditorDeSeccion
      error={error}
      encabezado={
        <>
          <div>
            <Link
              to={`/ventas/${ordenVenta}`}
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
              Venta #{venta.data?.numero ?? ''}
            </Link>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight">Editar esquema</h1>
            <p className="text-sm text-muted-foreground">
              El total y la cinta colocada se recalculan al guardar.
            </p>
          </div>
          <Button
            size="sm"
            onClick={guardar}
            disabled={estado === 'calculando' || actualizar.isPending}
          >
            {estado === 'calculando' || actualizar.isPending ? (
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Check aria-hidden="true" className="h-4 w-4" />
            )}
            Guardar esquema
          </Button>
        </>
      }
    />
  )
}
