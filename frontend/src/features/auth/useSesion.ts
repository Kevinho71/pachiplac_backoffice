import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'

import type { LoginInput } from '@pachiplac/shared'

import { ApiError, api } from '@/lib/api'
import type { LoginResponse, Sesion, Sucursal } from './tipos'

export const sesionKey = ['sesion'] as const
export const sucursalesKey = ['sucursales'] as const

/** Claves que no dependen de la sucursal activa (sobreviven al cambio de tenant). */
const clavesGlobales: ReadonlySet<unknown> = new Set([sesionKey[0], sucursalesKey[0]])

/**
 * Descarta los datos cacheados de la sucursal anterior. No se usa
 * `queryClient.clear()`: destruiría también la query de sesión que observa
 * `RutaProtegida`, que quedaría con datos viejos y sin volver a suscribirse.
 */
function descartarDatosDeSucursal(queryClient: QueryClient): void {
  queryClient.removeQueries({
    predicate: (query) => !clavesGlobales.has(query.queryKey[0]),
  })
}

/** Sesión actual; `null` si no hay cookie válida (401). */
export function useSesion() {
  return useQuery<Sesion | null>({
    queryKey: sesionKey,
    queryFn: async () => {
      try {
        return await api<Sesion>('/auth/sesion')
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          return null
        }
        throw error
      }
    },
    staleTime: 30_000,
    retry: false,
  })
}

export function useSucursales(enabled = true) {
  return useQuery<Sucursal[]>({
    queryKey: sucursalesKey,
    queryFn: () => api<Sucursal[]>('/sucursales'),
    enabled,
  })
}

export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: LoginInput) =>
      api<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data) => {
      // El login siempre emite el token sin sucursal activa. Se siembra la
      // sesión en caché para que `RutaProtegida` no rebote a /login mientras
      // confirma contra el backend.
      queryClient.setQueryData<Sesion>(sesionKey, { usuario: data.usuario, sucursalId: null })
      descartarDatosDeSucursal(queryClient)
      void queryClient.invalidateQueries({ queryKey: sucursalesKey })
    },
  })
}

export function useActivarSucursal() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (sucursalId: number) =>
      api<{ sucursalId: number }>('/sucursales/activa', {
        method: 'POST',
        body: JSON.stringify({ sucursalId }),
      }),
    onSuccess: ({ sucursalId }) => {
      // Refleja la nueva sucursal en la sesión cacheada: `RutaProtegida`
      // reacciona al instante y deja de mostrar el selector.
      queryClient.setQueryData<Sesion | null>(sesionKey, (sesion) =>
        sesion ? { ...sesion, sucursalId } : sesion,
      )
      descartarDatosDeSucursal(queryClient)
      void queryClient.invalidateQueries({ queryKey: sesionKey })
    },
  })
}

export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ ok: true }>('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      // La cookie ya se borró en el backend: se marca la sesión como nula para
      // que `RutaProtegida` redirija a /login, y se descarta el resto.
      queryClient.setQueryData<Sesion | null>(sesionKey, null)
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== sesionKey[0],
      })
    },
  })
}
