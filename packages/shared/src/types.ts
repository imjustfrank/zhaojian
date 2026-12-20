export type CaptureTier = 'L0' | 'L1' | 'L2' | 'L3'
export type SignalKind = 'subjective' | 'objective'
export type PrivacyLevel = 'USER_CONFIGURED' | 'LOCAL_ONLY'
export type WisdomDensity = 'gentle' | 'insight' | 'zen'
export type PluginFiberStatus = 'LOADING' | 'PENDING' | 'ACTIVE' | 'DISPOSED' | 'ERROR_ISOLATED'

export interface LifeSignal {
  id: string
  capturedAt: number
  timeRange?: { start: number; end: number } | undefined
  sourcePluginId: string
  tier: CaptureTier
  kind: SignalKind
  content: string
  reasoningTrace?: string | undefined
  moodHint?: number | undefined
  rawMediaBurned: boolean
}

export interface MoodEntry {
  id: string
  recordedAt: number
  level: 1 | 2 | 3 | 4 | 5
  tags: string[]
  note?: string | undefined
}

export interface ChatMessage {
  id: string
  sessionDate: string
  role: 'user' | 'assistant' | 'system'
  content: string
  questionId?: string | undefined
  quickReplies?: string[] | undefined
  skipped?: boolean | undefined
  createdAt: number
}

export interface DailyPage {
  date: string
  moodFlow: MoodEntry[]
  highlights: string[]
  reflection: string
  wisdomMapping?: string | undefined
  mirrorReply: string
  generatedAt: number
}

export interface PluginInjectSpec {
  required?: string[] | undefined
  optional?: string[] | undefined
}

export interface PluginManifest {
  id: string
  title: string
  description?: string | undefined
  version: string
  category: 'core' | 'capture' | 'skill' | 'wisdom' | 'theme' | 'diy'
  privacyLevel: PrivacyLevel
  permissions: string[]
  inject?: PluginInjectSpec | undefined
  server?: string | undefined
  client?: string | undefined
  defaultConfig?: Record<string, unknown> | undefined
}

export interface PluginRuntimeInfo {
  id: string
  title: string
  description?: string | undefined
  version: string
  category: PluginManifest['category']
  source: 'builtin'
  enabled: boolean
  status: PluginFiberStatus
  privacyLevel: PrivacyLevel
  permissions: string[]
  inject: { required: string[]; optional: string[] }
  clientEntryUrl?: string | undefined
  errorMessage?: string | undefined
  config: Record<string, unknown>
}

export interface AiConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export interface UserPreferences {
  nickname: string
  wisdomDensity: WisdomDensity
  dailyQuestionLimit: number
  onboardingCompleted: boolean
  docsDir: string
}

export interface DocumentMeta {
  relPath: string
  owner: string
  title: string
  mtimeMs: number
  sizeBytes: number
  excerpt: string
  indexedAt: number
}

export interface DocumentRecord extends DocumentMeta {
  content: string
}

export interface DocumentSyncResult {
  userDocsDir: string
  pluginDocsDir: string
  total: number
  updated: number
  removed: number
}

export interface CordisPatchEntry {
  id: string
  disabled?: boolean | undefined
  config?: Record<string, unknown> | undefined
}

export interface CordisPatchFile {
  patches: CordisPatchEntry[]
}

export interface BootPayload {
  version: string
  apiBaseUrl: string
  token: string
  homeDir: string
  configDir: string
  dataDir: string
  docsDir: string
  plugins: PluginRuntimeInfo[]
  preferences: UserPreferences
  aiConfigured: boolean
}

export interface RpcResult<T = unknown> {
  ok: boolean
  data?: T | undefined
  error?: string | undefined
}

export interface StreamChunk {
  type: 'token' | 'done' | 'error' | 'event'
  content?: string | undefined
  event?: string | undefined
  payload?: unknown
  error?: string | undefined
}
