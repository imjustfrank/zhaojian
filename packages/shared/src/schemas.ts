import { z } from 'zod'

export const AiConfigSchema = z.object({
  baseUrl: z.string().url('模型 Base URL 格式不正确'),
  apiKey: z.string().default(''),
  model: z.string().min(1, '模型名称不能为空'),
})

export const UserPreferencesSchema = z.object({
  nickname: z.string().max(40).default(''),
  wisdomDensity: z.enum(['gentle', 'insight', 'zen']).default('insight'),
  dailyQuestionLimit: z.number().int().min(0).max(5).default(5),
  onboardingCompleted: z.boolean().default(false),
  docsDir: z.string().max(500).default(''),
})

export const PluginManifestSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().optional(),
  version: z.string().default('0.1.0'),
  category: z.enum(['core', 'capture', 'skill', 'wisdom', 'theme', 'diy']).default('diy'),
  privacyLevel: z.enum(['USER_CONFIGURED', 'LOCAL_ONLY']).default('USER_CONFIGURED'),
  permissions: z.array(z.string()).default([]),
  inject: z
    .object({
      required: z.array(z.string()).optional(),
      optional: z.array(z.string()).optional(),
    })
    .optional(),
  server: z.string().optional(),
  client: z.string().optional(),
  defaultConfig: z.record(z.string(), z.unknown()).optional(),
})

export const CordisPatchEntrySchema = z.object({
  id: z.string().min(1),
  disabled: z.boolean().optional(),
  config: z.record(z.string(), z.unknown()).optional(),
})

export const CordisPatchFileSchema = z.object({
  patches: z.array(CordisPatchEntrySchema).default([]),
})

export const MoodLogInputSchema = z.object({
  level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  tags: z.array(z.string().max(24)).max(8).default([]),
  note: z.string().max(300).optional(),
})

export const PluginToggleInputSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean(),
})

const SAFE_MD_REL_PATH = z
  .string()
  .min(1, '文档路径不能为空')
  .max(300, '文档路径过长')
  .refine(
    (p) =>
      !p.includes('\0') &&
      !p.startsWith('/') &&
      !p.startsWith('\\') &&
      !p.split(/[\\/]/).includes('..') &&
      p.toLowerCase().endsWith('.md'),
    '仅允许文档目录内的相对 .md 路径，禁止路径穿越',
  )

export const DocumentPathInputSchema = z.object({
  relPath: SAFE_MD_REL_PATH,
})

export const DocumentWriteInputSchema = z.object({
  relPath: SAFE_MD_REL_PATH,
  content: z.string(),
})
