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

describe('CARD-12~14: ~/.zhaojian/{config,data,docs} 分层与双源存储底座', () => {
  it('启动后仅在 homeDir 下创建 config/data/docs 三层目录，且支持插件私有数据目录隔离', async () => {
    const homeDir = makeTempDir('zj-card12-home-')
    const app = await createHostApp({ homeDir, startHttp: false })
    apps.push(app)

    expect(fs.existsSync(path.join(homeDir, 'data', 'zhaojian.db'))).toBe(true)
    expect(fs.existsSync(path.join(homeDir, 'docs'))).toBe(true)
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

  it('支持原地挂载已有 Markdown 目录（不拷贝）、启动增量索引、外部修改直读、App 内读写删与路径穿越硬拦截', async () => {
    const homeDir = makeTempDir('zj-card12-docs-home-')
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

    // 1. Startup incremental scan indexes existing nested .md without copying
    const initialDocs = (await app.ctx.connection.invokeUnary('docs.list', {})) as DocumentMeta[]
    expect(initialDocs).toHaveLength(1)
    expect(initialDocs[0]?.relPath).toBe('2026/weekly/w01.md')
    expect(initialDocs[0]?.title).toBe('第一周周记')
    expect(initialDocs[0]?.excerpt).toContain('这周很踏实')
    expect(fs.existsSync(path.join(homeDir, 'docs', '2026'))).toBe(false)

    // 2. External edit on disk is immediately visible via docs.read
    const diskPath = path.join(existingNotesDir, '2026', 'weekly', 'w01.md')
    fs.writeFileSync(diskPath, '# 第一周周记（外部修订）\n\n在 VS Code 中补充了复盘。\n', 'utf8')

    const readRes = (await app.ctx.connection.invokeUnary('docs.read', {
      relPath: '2026/weekly/w01.md',
    })) as DocumentRecord
    expect(readRes.title).toBe('第一周周记（外部修订）')
    expect(readRes.content).toContain('在 VS Code 中补充了复盘')

    // 3. In-app docs.write writes directly to docsDir and updates index
    const written = (await app.ctx.connection.invokeUnary('docs.write', {
      relPath: 'daily/2026-12-20.md',
      content: '# 今日随笔\n\n保持极简。\n',
    })) as DocumentRecord
    expect(written.relPath).toBe('daily/2026-12-20.md')
    expect(written.title).toBe('今日随笔')
    expect(
      fs.readFileSync(path.join(existingNotesDir, 'daily', '2026-12-20.md'), 'utf8'),
    ).toContain('保持极简')

    // 4. Path traversal & non-.md writes are hard-blocked
    await expect(
      app.ctx.connection.invokeUnary('docs.read', { relPath: '../secret.md' }),
    ).rejects.toThrow()
    await expect(
      app.ctx.connection.invokeUnary('docs.write', { relPath: 'notes.txt', content: 'bad' }),
    ).rejects.toThrow()

    // 5. Deleting a doc removes both file and index row
    const delRes = (await app.ctx.connection.invokeUnary('docs.delete', {
      relPath: 'daily/2026-12-20.md',
    })) as { deleted: boolean }
    expect(delRes.deleted).toBe(true)
    expect(fs.existsSync(path.join(existingNotesDir, 'daily', '2026-12-20.md'))).toBe(false)

    // 6. Switching docsDir via settings.save re-indexes the new directory cleanly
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

    const switchedDocs = (await app.ctx.connection.invokeUnary('docs.list', {})) as DocumentMeta[]
    expect(switchedDocs).toHaveLength(1)
    expect(switchedDocs[0]?.relPath).toBe('new-journal.md')

    const syncRes = (await app.ctx.connection.invokeUnary('docs.sync', {})) as DocumentSyncResult
    expect(syncRes.docsDir).toBe(path.resolve(secondNotesDir))
    expect(syncRes.total).toBe(1)
    expect(syncRes.updated).toBe(0)
    expect(syncRes.removed).toBe(0)
  })
})
