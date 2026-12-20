import type { BootPayload } from '@zhaojian/shared/types'
import * as UIPrimitives from '@zhaojian/ui-primitives'
import * as UISlots from '@zhaojian/ui-slots'
import * as Cordis from 'cordis'
import * as React from 'react'
import * as ReactDOM from 'react-dom'
import * as ReactDOMClient from 'react-dom/client'
import * as ReactJsxDevRuntime from 'react/jsx-dev-runtime'
import * as ReactJsxRuntime from 'react/jsx-runtime'

export const PLATFORM_MODULES: Readonly<Record<string, unknown>> = {
  react: React,
  'react-dom': ReactDOM,
  'react-dom/client': ReactDOMClient,
  'react/jsx-runtime': ReactJsxRuntime,
  'react/jsx-dev-runtime': ReactJsxDevRuntime,
  cordis: Cordis,
  '@zhaojian/ui-slots': UISlots,
  '@zhaojian/ui-primitives': UIPrimitives,
}

declare global {
  interface Window {
    __ZJ_BOOT__?: BootPayload | undefined
    __ZJ_PLATFORM__?: Record<string, unknown> | undefined
  }
}

export function exposePlatformModules(): void {
  if (typeof window === 'undefined') return
  window.__ZJ_PLATFORM__ = { ...PLATFORM_MODULES }
}

if (typeof window !== 'undefined') {
  exposePlatformModules()
}

export async function resolveBootPayload(): Promise<BootPayload> {
  if (typeof window !== 'undefined' && window.__ZJ_BOOT__) {
    return window.__ZJ_BOOT__
  }
  const res = await fetch('/api/boot')
  if (!res.ok) {
    throw new Error(`无法获取本机引导信息 (${res.status})`)
  }
  return (await res.json()) as BootPayload
}
