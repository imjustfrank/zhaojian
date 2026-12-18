import { createContext, useContext } from 'react'
import type { ClientRuntime } from './boot.ts'

export const RuntimeContext = createContext<ClientRuntime | null>(null)

export function useClientRuntime(): ClientRuntime {
  const runtime = useContext(RuntimeContext)
  if (!runtime) {
    throw new Error('useClientRuntime 必须在 RuntimeContext.Provider 内使用')
  }
  return runtime
}
