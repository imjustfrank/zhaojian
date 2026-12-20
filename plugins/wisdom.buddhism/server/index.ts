import fs from 'node:fs'
import path from 'node:path'
import type { WisdomDensity } from '@zhaojian/shared/types'
import type { Context } from 'cordis'

export const name = 'wisdom.buddhism'
export const inject = ['ai', 'connection']

export interface WisdomConfig {
  density?: WisdomDensity | undefined
}

export interface WisdomReflectInput {
  date: string
  moodSummary?: string | undefined
  highlights?: string | undefined
  conversationSummary?: string | undefined
  density?: WisdomDensity | undefined
}

export interface WisdomReflectResult {
  density: WisdomDensity
  text: string
  usedAi: boolean
}

const VALID_DENSITIES: readonly WisdomDensity[] = ['gentle', 'insight', 'zen']

function normalizeDensity(raw: unknown, fallback: WisdomDensity): WisdomDensity {
  if (typeof raw === 'string' && (VALID_DENSITIES as readonly string[]).includes(raw)) {
    return raw as WisdomDensity
  }
  return fallback
}

function renderTemplate(template: string, input: WisdomReflectInput): string {
  return template
    .replaceAll('{{date}}', input.date)
    .replaceAll('{{moodSummary}}', input.moodSummary?.trim() || '今日留白，未记录心情')
    .replaceAll('{{highlights}}', input.highlights?.trim() || '今日安静度过，无特别事件')
    .replaceAll('{{conversationSummary}}', input.conversationSummary?.trim() || '今日未进行对话')
}

function buildFallbackReflection(density: WisdomDensity, input: WisdomReflectInput): string {
  const hasContent = Boolean(
    input.moodSummary?.trim() || input.highlights?.trim() || input.conversationSummary?.trim(),
  )
  if (density === 'gentle') {
    return hasContent
      ? '今天经历的起落都已经轻轻落下了。不必急着给这一天打分，能安静地看见自己的感受，就已经很好。'
      : '安静留白的一天同样算数。什么都没写也没关系，允许自己歇一歇，明天又是新的呼吸。'
  }
  if (density === 'zen') {
    return hasContent
      ? '念起念落如云过晴空，今日所遇之顺逆皆是因缘暂聚。不迎不拒，如实观照此刻呼吸，心自安住。'
      : '无事可记之时，正是本来清净处。离一切造作与攀缘，于平常留白中照见当下。'
  }
  return hasContent
    ? '情绪与念头只是经过心头的云，不等于全部的你。把今天如实照见之后，便可以松一松肩，安然放下。'
    : '留白不是缺失，而是给心留出透气的空间。不必事事留痕，安住当下便已是圆满。'
}

async function resolveDensity(
  ctx: Context,
  requested: unknown,
  config?: WisdomConfig,
): Promise<WisdomDensity> {
  const configDefault = normalizeDensity(config?.density, 'insight')
  if (typeof requested === 'string' && (VALID_DENSITIES as readonly string[]).includes(requested)) {
    return requested as WisdomDensity
  }
  if (ctx.connection.hasRpc('settings.get')) {
    try {
      const settings = (await ctx.connection.invokeUnary('settings.get', {})) as {
        preferences?: { wisdomDensity?: unknown }
      }
      return normalizeDensity(settings?.preferences?.wisdomDensity, configDefault)
    } catch {
      return configDefault
    }
  }
  return configDefault
}

export function apply(ctx: Context, config?: WisdomConfig): void {
  const assetsDir = path.resolve(import.meta.dirname, '..', 'assets')
  const templates = new Map<WisdomDensity, string>()
  for (const density of VALID_DENSITIES) {
    const filePath = path.join(assetsDir, `${density}.md`)
    if (fs.existsSync(filePath)) {
      templates.set(density, fs.readFileSync(filePath, 'utf8'))
    }
  }

  ctx.connection.registerRpc(
    ctx,
    name,
    'wisdom.reflect',
    async (params): Promise<WisdomReflectResult> => {
      const input = (params ?? {}) as Partial<WisdomReflectInput>
      const date = typeof input.date === 'string' && input.date ? input.date : '今日'
      const density = await resolveDensity(ctx, input.density, config)
      const template = templates.get(density) ?? templates.get('insight') ?? ''
      const prompt = renderTemplate(template, {
        date,
        moodSummary: input.moodSummary,
        highlights: input.highlights,
        conversationSummary: input.conversationSummary,
        density,
      })

      if (ctx.ai.isConfigured() && prompt) {
        try {
          const reply = await ctx.ai.chat(
            [
              {
                role: 'system',
                content: '你是「照见」里的温和映照者，请严格遵循用户给出的风格定位与原则回复。',
              },
              { role: 'user', content: prompt },
            ],
            { callerPluginId: name, privacyLevel: 'USER_CONFIGURED', temperature: 0.7 },
          )
          if (reply.trim()) {
            return { density, text: reply.trim(), usedAi: true }
          }
        } catch {
          // Graceful fallback to local serene reflection
        }
      }

      return {
        density,
        text: buildFallbackReflection(density, {
          date,
          moodSummary: input.moodSummary,
          highlights: input.highlights,
          conversationSummary: input.conversationSummary,
        }),
        usedAi: false,
      }
    },
  )
}
