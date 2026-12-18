import fs from 'node:fs'
import path from 'node:path'
import { CordisPatchFileSchema } from '@zhaojian/shared/schemas'
import type { CordisPatchFile } from '@zhaojian/shared/types'
import YAML from 'yaml'

export interface ResolvedPluginPatch {
  id: string
  disabled: boolean
  config: Record<string, unknown>
  insertPath?: string | undefined
}

export function getPatchFilePath(vaultDir: string): string {
  return path.join(vaultDir, 'cordis.patch.yml')
}

export function readPatchFile(vaultDir: string): CordisPatchFile {
  const filePath = getPatchFilePath(vaultDir)
  if (!fs.existsSync(filePath)) {
    return { patches: [] }
  }
  const raw = fs.readFileSync(filePath, 'utf8').trim()
  if (!raw) return { patches: [] }
  const parsed = YAML.parse(raw)
  const validated = CordisPatchFileSchema.safeParse(parsed)
  if (!validated.success) {
    throw new Error(`cordis.patch.yml 格式错误: ${validated.error.message}`)
  }
  return validated.data
}

export function writePatchFile(vaultDir: string, data: CordisPatchFile): void {
  fs.mkdirSync(vaultDir, { recursive: true })
  const filePath = getPatchFilePath(vaultDir)
  const content = YAML.stringify(data)
  fs.writeFileSync(filePath, content, 'utf8')
}

/**
 * Apply cordis.patch.yml over base defaults using DeepSeek Harness semantics:
 * - Target by plugin `id`
 * - Whole-entry replacement of `config` (last write wins, no recursive deep merge)
 * - `disabled` toggles activation
 * - `insert` dynamically registers external vault plugins
 */
export function resolvePluginPatches(
  defaults: Map<string, Record<string, unknown>>,
  patchFile: CordisPatchFile,
): Map<string, ResolvedPluginPatch> {
  const result = new Map<string, ResolvedPluginPatch>()
  for (const [id, defaultConfig] of defaults.entries()) {
    result.set(id, { id, disabled: false, config: { ...defaultConfig } })
  }

  for (const entry of patchFile.patches) {
    if (entry.insert) {
      result.set(entry.insert.id, {
        id: entry.insert.id,
        disabled: false,
        config: { ...(entry.insert.config ?? {}) },
        insertPath: entry.insert.path,
      })
      continue
    }
    if (!entry.id) continue
    const prev = result.get(entry.id) ?? { id: entry.id, disabled: false, config: {} }
    result.set(entry.id, {
      id: entry.id,
      disabled: entry.disabled ?? prev.disabled,
      config: entry.config !== undefined ? { ...entry.config } : prev.config,
      insertPath: prev.insertPath,
    })
  }

  return result
}

export function upsertPatchById(
  vaultDir: string,
  id: string,
  update: { disabled?: boolean | undefined; config?: Record<string, unknown> | undefined },
): CordisPatchFile {
  const file = readPatchFile(vaultDir)
  const idx = file.patches.findIndex((p) => p.id === id && !p.insert)
  const existing = idx >= 0 ? file.patches[idx] : undefined
  const nextEntry = {
    id,
    ...(update.disabled !== undefined
      ? { disabled: update.disabled }
      : existing?.disabled !== undefined
        ? { disabled: existing.disabled }
        : {}),
    ...(update.config !== undefined
      ? { config: update.config }
      : existing?.config !== undefined
        ? { config: existing.config }
        : {}),
  }

  if (idx >= 0) {
    file.patches[idx] = nextEntry
  } else {
    file.patches.push(nextEntry)
  }
  writePatchFile(vaultDir, file)
  return file
}
