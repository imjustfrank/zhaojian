import '@zhaojian/ui-primitives/tokens.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerPluginCenter } from './builtin/plugin-center.tsx'
import { registerSettingsAndOnboarding } from './builtin/settings-and-onboarding.tsx'
import { ClientRuntime, resolveBootPayload } from './runtime/boot.ts'
import { RuntimeContext } from './runtime/context.ts'
import { AppShell } from './shell/AppShell.tsx'

async function start() {
  const boot = await resolveBootPayload()
  const runtime = new ClientRuntime(boot)

  registerPluginCenter(runtime)
  registerSettingsAndOnboarding(runtime)
  await runtime.bootstrapExternalPlugins()

  const rootEl = document.getElementById('root')
  if (!rootEl) throw new Error('Missing #root element')

  createRoot(rootEl).render(
    <StrictMode>
      <RuntimeContext.Provider value={runtime}>
        <AppShell runtime={runtime} />
      </RuntimeContext.Provider>
    </StrictMode>,
  )
}

start().catch((err) => {
  console.error('[照见] 前端初始化失败:', err)
})
