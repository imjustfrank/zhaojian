import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { DocumentMeta, DocumentRecord, DocumentSyncResult } from '@zhaojian/shared/types'
import { afterEach, describe, expect, it } from 'vitest'
import { createHostApp, type HostApp } from '../apps/host/src/index.ts'

const apps: HostApp[] = []
const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (apps.length > 0) {
    const app = apps.pop()
    if (app) await app.dispose()
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('CARD-12~16: ~/.zhaojian/{config,data,docs} 分层与 docs/{user,plugins} 命名空间隔离', () => {
  it('默认启动仅创建 config/data/docs 三层与 docs/{user,plugins}，并支持插件私有数据目录隔离', async () => {
    const homeDir = makeTempDir('zj-card12-home-')
    const app = await createHostApp({ homeDir, startHttp: false })
    apps.push(app)

    expect(fs.existsSync(path.join(homeDir, 'data', 'zhaojian.db'))).toBe(true)
    expect(fs.existsSync(path.join(homeDir, 'docs', 'user'))).toBe(true)
    expect(fs.existsSync(path.join(homeDir, 'docs', 'plugins'))).toBe(true)
    expect(fs.readdirSync(path.join(homeDir, 'docs')).sort()).toEqual(['plugins', 'user'])
    expect(fs.existsSync(path.join(homeDir, 'vault'))).toBe(false)
    expect(fs.existsSync(path.join(homeDir, 'mood'))).toBe(false)
    expect(fs.existsSync(path.join(homeDir, 'moods'))).toBe(false)

    // Saving settings writes to config/cordis.patch.yml
    await app.ctx.connection.invokeUnary('settings.save', {
      preferences: {
        nickname: '照见行者',
        wisdomDensity: 'zen',
        dailyQuestionLimit: 3,
        onboardingCompleted: true,
        docsDir: '',
      },
    })
    expect(fs.existsSync(path.join(homeDir, 'config', 'cordis.patch.yml'))).toBe(true)

    // Plugin private data directory is strictly isolated under data/plugins/<id>
    const pluginDataDir = app.ctx.storage.getPluginDataDir('demo.echo')
    expect(pluginDataDir).toBe(path.join(homeDir, 'data', 'plugins', 'demo.echo'))
    expect(fs.existsSync(pluginDataDir)).toBe(true)
    expect(() => app.ctx.storage.getPluginDataDir('../escape')).toThrow('非法插件 ID')
  })

  it('支持外部目录原地映射为 user/（不拷贝、零 plugins 侵入）、插件专属 MD 隔离、按 owner 过滤与路径穿越硬拦截', async () => {
    const homeDir = makeTempDir('zj-card16-docs-home-')
    const existingNotesDir = makeTempDir('zj-existing-notes-')

    // Pre-populate an existing nested Markdown directory + hidden folder to ignore
    fs.mkdirSync(path.join(existingNotesDir, '2026', 'weekly'), { recursive: true })
    fs.mkdirSync(path.join(existingNotesDir, '.obsidian'), { recursive: true })
    fs.writeFileSync(
      path.join(existingNotesDir, '2026', 'weekly', 'w01.md'),
      '# 第一周周记\n\n这周很踏实，完成了架构收敛。\n',
      'utf8',
    )
    fs.writeFileSync(
      path.join(existingNotesDir, '.obsidian', 'hidden.md'),
      '# 不应被索引\n',
      'utf8',
    )
    fs.writeFileSync(path.join(existingNotesDir, 'readme.txt'), '非 Markdown 文件', 'utf8')

    const app = await createHostApp({
      homeDir,
      docsDir: existingNotesDir,
      startHttp: false,
    })
    apps.push(app)

    // 1. Startup incremental scan indexes existing nested .md under `user/...` without copying
    const initialDocs = (await app.ctx.connection.invokeUnary('docs.list', {})) as DocumentMeta[]
    expect(initialDocs).toHaveLength(1)
    expect(initialDocs[0]?.relPath).toBe('user/2026/weekly/w01.md')
    expect(initialDocs[0]?.owner).toBe('user')
    expect(initialDocs[0]?.title).toBe('第一周周记')
    expect(initialDocs[0]?.excerpt).toContain('这周很踏实')
    expect(fs.existsSync(path.join(homeDir, 'docs', 'user', '2026'))).toBe(false)

    // 2. Plugin writes Markdown strictly into ~/.zhaojian/docs/plugins/<plugin-id>/ (zero pollution in external dir)
    const dailyDoc = app.ctx.storage.writePluginDocument(
      'core.daily-page',
      '2026-12-20.md',
      '# 今日一页 · 2026-12-20\n\n清净专注。\n',
    )
    expect(dailyDoc.relPath).toBe('plugins/core.daily-page/2026-12-20.md')
    expect(dailyDoc.owner).toBe('core.daily-page')
    expect(
      fs.existsSync(path.join(homeDir, 'docs', 'plugins', 'core.daily-page', '2026-12-20.md')),
    ).toBe(true)
    expect(fs.existsSync(path.join(existingNotesDir, 'plugins'))).toBe(false)

    // Filter by owner via docs.list
    const pluginOnlyDocs = (await app.ctx.connection.invokeUnary('docs.list', {
      owner: 'core.daily-page',
    })) as DocumentMeta[]
    expect(pluginOnlyDocs).toHaveLength(1)
    expect(pluginOnlyDocs[0]?.relPath).toBe('plugins/core.daily-page/2026-12-20.md')

    const userOnlyDocs = (await app.ctx.connection.invokeUnary('docs.list', {
      owner: 'user',
    })) as DocumentMeta[]
    expect(userOnlyDocs).toHaveLength(1)
    expect(userOnlyDocs[0]?.relPath).toBe('user/2026/weekly/w01.md')

    // 3. External edit on disk is immediately visible via docs.read
    const diskPath = path.join(existingNotesDir, '2026', 'weekly', 'w01.md')
    fs.writeFileSync(diskPath, '# 第一周周记（外部修订）\n\n在 VS Code 中补充了复盘。\n', 'utf8')

    const readRes = (await app.ctx.connection.invokeUnary('docs.read', {
      relPath: 'user/2026/weekly/w01.md',
    })) as DocumentRecord
    expect(readRes.title).toBe('第一周周记（外部修订）')
    expect(readRes.content).toContain('在 VS Code 中补充了复盘')

    // 4. In-app docs.write under user/ writes directly to external userDocsDir
    const written = (await app.ctx.connection.invokeUnary('docs.write', {
      relPath: 'user/journal/2026-12-20.md',
      content: '# 今日随笔\n\n保持极简。\n',
    })) as DocumentRecord
    expect(written.relPath).toBe('user/journal/2026-12-20.md')
    expect(written.owner).toBe('user')
    expect(
      fs.readFileSync(path.join(existingNotesDir, 'journal', '2026-12-20.md'), 'utf8'),
    ).toContain('保持极简')

    // 5. Invalid namespaces, path traversal & non-.md writes are hard-blocked
    await expect(
      app.ctx.connection.invokeUnary('docs.read', { relPath: '2026/weekly/w01.md' }),
    ).rejects.toThrow()
    await expect(
      app.ctx.connection.invokeUnary('docs.read', { relPath: 'user/../secret.md' }),
    ).rejects.toThrow()
    await expect(
      app.ctx.connection.invokeUnary('docs.write', { relPath: 'user/notes.txt', content: 'bad' }),
    ).rejects.toThrow()
    await expect(
      app.ctx.connection.invokeUnary('docs.write', {
        relPath: 'plugins/core.daily-page/../../escape.md',
        content: 'bad',
      }),
    ).rejects.toThrow()

    // 6. Deleting a user doc removes both file and index row while keeping plugin docs intact
    const delRes = (await app.ctx.connection.invokeUnary('docs.delete', {
      relPath: 'user/journal/2026-12-20.md',
    })) as { deleted: boolean }
    expect(delRes.deleted).toBe(true)
    expect(fs.existsSync(path.join(existingNotesDir, 'journal', '2026-12-20.md'))).toBe(false)

    // 7. Switching userDocsDir via settings.save re-indexes user docs without wiping plugin docs
    const secondNotesDir = makeTempDir('zj-second-notes-')
    fs.writeFileSync(path.join(secondNotesDir, 'new-journal.md'), '# 新目录日记\n\nhello\n', 'utf8')

    await app.ctx.connection.invokeUnary('settings.save', {
      preferences: {
        nickname: '',
        wisdomDensity: 'insight',
        dailyQuestionLimit: 5,
        onboardingCompleted: true,
        docsDir: secondNotesDir,
      },
    })

    const allAfterSwitch = (await app.ctx.connection.invokeUnary('docs.list', {})) as DocumentMeta[]
    expect(allAfterSwitch.map((d) => d.relPath).sort()).toEqual([
      'plugins/core.daily-page/2026-12-20.md',
      'user/new-journal.md',
    ])

    const syncRes = (await app.ctx.connection.invokeUnary('docs.sync', {})) as DocumentSyncResult
    expect(syncRes.userDocsDir).toBe(path.resolve(secondNotesDir))
    expect(syncRes.pluginDocsDir).toBe(path.join(homeDir, 'docs', 'plugins'))
    expect(syncRes.total).toBe(2)
    expect(syncRes.updated).toBe(0)
    expect(syncRes.removed).toBe(0)
  })
})
