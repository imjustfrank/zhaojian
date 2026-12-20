import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { StreamChunk } from '@zhaojian/shared/types'
import { afterEach, describe, expect, it } from 'vitest'
import { createHostApp, type HostApp } from '../apps/host/src/index.ts'
import type { ChatListResult } from '../plugins/capture.mind-chat/server/index.ts'
import type { MindAskState } from '../plugins/skill.mind-ask/server/index.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const BUILTIN_PLUGINS = path.join(ROOT, 'plugins')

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

describe('CARD-10: capture.mind-chat 流式对话与 skill.mind-ask 每日最多 5 问状态机', () => {
  it('确定性规则：郁闷先关心、跳过不重复、每日最多 5 问上限、结束态不再追问', async () => {
    const homeDir = makeTempDir('zj-card10-rules-')
    const app = await createHostApp({
      homeDir,
      dbPath: ':memory:',
      builtinPluginsDir: BUILTIN_PLUGINS,
      startHttp: false,
    })
    apps.push(app)

    const date = '2026-12-20'
    // 1. Record a low mood -> skill.mind-ask prioritizes moodHint === 'low' caring question
    await app.ctx.connection.invokeUnary('mood.record', {
      level: 1,
      tags: ['压力'],
      note: '有点累',
      recordedAt: new Date(`${date}T10:00:00`).getTime(),
    })

    const state1 = (await app.ctx.connection.invokeUnary('mindAsk.nextQuestion', {
      date,
    })) as MindAskState
    expect(state1.hasLowMood).toBe(true)
    expect(state1.moodAvailable).toBe(true)
    expect(state1.question?.moodHint).toBe('low')
    const firstQid = state1.question?.id ?? ''
    expect(firstQid).toBeTruthy()

    // 2. Skip question -> next question must differ and skipped question never repeats
    const afterSkip = (await app.ctx.connection.invokeUnary('mindAsk.skipQuestion', {
      date,
      questionId: firstQid,
    })) as MindAskState
    expect(afterSkip.question?.id).not.toBe(firstQid)
    expect(afterSkip.askedCount).toBe(0)

    // 3. Hard cap at limit = 2 -> after 2 asked questions, ended === true & question === null
    const qA = afterSkip.question?.id ?? 'q-a'
    app.ctx.storage.insertChatMessage({
      id: 'm-a',
      sessionDate: date,
      role: 'assistant',
      content: 'Q1',
      questionId: qA,
      createdAt: Date.now(),
    })
    const stateAfter1 = (await app.ctx.connection.invokeUnary('mindAsk.nextQuestion', {
      date,
      limit: 2,
    })) as MindAskState
    expect(stateAfter1.askedCount).toBe(1)
    expect(stateAfter1.ended).toBe(false)
    expect(stateAfter1.question).not.toBeNull()

    app.ctx.storage.insertChatMessage({
      id: 'm-b',
      sessionDate: date,
      role: 'assistant',
      content: 'Q2',
      questionId: stateAfter1.question?.id ?? 'q-b',
      createdAt: Date.now() + 1,
    })
    const stateAtCap = (await app.ctx.connection.invokeUnary('mindAsk.nextQuestion', {
      date,
      limit: 2,
    })) as MindAskState
    expect(stateAtCap.askedCount).toBe(2)
    expect(stateAtCap.ended).toBe(true)
    expect(stateAtCap.question).toBeNull()

    // 4. End session on a fresh date -> stops asking immediately
    const date2 = '2026-12-21'
    const endedState = (await app.ctx.connection.invokeUnary('mindAsk.endSession', {
      date: date2,
    })) as MindAskState
    expect(endedState.ended).toBe(true)
    expect(endedState.question).toBeNull()
  })

  it('流式 chat.send 打字机推送、单条删除，以及关闭心情插件后的优雅降级', async () => {
    const homeDir = makeTempDir('zj-card10-stream-')
    const app = await createHostApp({
      homeDir,
      dbPath: ':memory:',
      builtinPluginsDir: BUILTIN_PLUGINS,
      startHttp: false,
    })
    apps.push(app)

    // Hot-disable capture.mood-picker -> mind-ask & mind-chat must work without error
    await app.ctx.pluginManager.togglePlugin('capture.mood-picker', false)
    expect(app.ctx.connection.hasRpc('mood.todaySummary')).toBe(false)

    const date = '2026-12-20'
    const chunks: StreamChunk[] = []
    for await (const chunk of app.ctx.connection.invokeStream('chat.send', {
      date,
      content: '今天散步看到了晚霞，感觉心里安静了不少。',
    })) {
      chunks.push(chunk)
    }

    const tokens = chunks.filter((c) => c.type === 'token').map((c) => c.content ?? '')
    expect(tokens.length).toBeGreaterThan(0)
    expect(tokens.join('').length).toBeGreaterThan(5)
    expect(chunks.some((c) => c.type === 'done')).toBe(true)

    const list = (await app.ctx.connection.invokeUnary('chat.list', { date })) as ChatListResult
    expect(list.messages.length).toBe(2)
    expect(list.askState?.moodAvailable).toBe(false)
    expect(list.askState?.askedCount).toBe(1)

    // Single message delete
    const firstMsgId = list.messages[0]?.id ?? ''
    const del = (await app.ctx.connection.invokeUnary('chat.delete', { id: firstMsgId })) as {
      deleted: boolean
    }
    expect(del.deleted).toBe(true)

    const listAfterDel = (await app.ctx.connection.invokeUnary('chat.list', {
      date,
    })) as ChatListResult
    expect(listAfterDel.messages.length).toBe(1)
  })
})
