import type { BootPayload } from '@zhaojian/shared/types'
import * as UIPrimitives from '@zhaojian/ui-primitives'
import * as UISlots from '@zhaojian/ui-slots'
import * as Cordis from 'cordis'
import * as React from 'react'

declare global {
  interface Window {
    __ZJ_BOOT__?: BootPayload | undefined
    __ZJ_PLATFORM__?: Record<string, unknown> | undefined
  }
}

export function exposePlatformModules(): void {
  if (typeof window === 'undefined') return
  window.__ZJ_PLATFORM__ = {
    react: React,
    cordis: Cordis,
    '@zhaojian/ui-slots': UISlots,
    '@zhaojian/ui-primitives': UIPrimitives,
  }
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
