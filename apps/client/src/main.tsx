import '@zhaojian/ui-primitives/tokens.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ClientContext } from './base/context.ts'
import { resolveBootPayload } from './base/platform.ts'
import { ClientPluginLoader } from './loader/loader.ts'
import { AppShell } from './shell/AppShell.tsx'
import { registerPluginCenter } from './system/plugin-center.tsx'
import { registerSettingsAndOnboarding } from './system/settings-and-onboarding.tsx'

async function start() {
  const boot = await resolveBootPayload()
  const loader = new ClientPluginLoader(boot)

  registerPluginCenter(loader)
  registerSettingsAndOnboarding(loader)
  await loader.bootstrapExternalPlugins()

  const rootEl = document.getElementById('root')
  if (!rootEl) throw new Error('Missing #root element')

  createRoot(rootEl).render(
    <StrictMode>
      <ClientContext.Provider value={loader}>
        <AppShell app={loader} />
      </ClientContext.Provider>
    </StrictMode>,
  )
}

start().catch((err) => {
  console.error('[照见] 前端初始化失败:', err)
})
