export type AttachmentKind = 'image' | 'audio' | 'video' | 'document';

export interface ImageAttachment {
  id: string;
  name: string;
  mimeType: string;
  data: string; // Base64 string including or excluding data URL prefix (empty if textContent provided)
  size: number;
  kind?: AttachmentKind;
  textContent?: string;
}

export type MediaAttachment = ImageAttachment;

export interface GroundingSource {
  title?: string;
  uri?: string;
  siteName?: string;
  snippet?: string;
  publishedDate?: string;
  provider?: string;
}

export type WebSearchMode = 'auto' | 'force' | 'off';
export type SearchProviderPref = 'auto' | 'tavily' | 'serper' | 'brave' | 'public-web';

export interface WebSearchStatus {
  mode: WebSearchMode;
  executed: boolean;
  reason: string;
  providerUsed?: string;
  cacheHit?: boolean;
  queries?: string[];
  extractedPages?: number;
  error?: string;
  permissionBlocked?: boolean;
}

export interface SearchHistoryEntry {
  id: string;
  query: string;
  mode: WebSearchMode;
  providerUsed: string;
  modelType?: string;
  agentId?: string;
  projectId?: string;
  resultCount: number;
  cacheHit: boolean;
  latencyMs: number;
  sources: GroundingSource[];
  error?: string;
  createdAt: number;
}

export interface SavedSourceItem {
  id: string;
  title: string;
  uri: string;
  siteName?: string;
  snippet?: string;
  publishedDate?: string;
  projectId?: string;
  query?: string;
  savedAt: number;
}

export interface ModelSearchCompatibility {
  modelId: string;
  displayName: string;
  underlyingModel: string;
  provider: string;
  configured: boolean;
  nativeSearchGrounding: boolean;
  externalUniversalWebEngine: boolean;
  supportedModes: WebSearchMode[];
  capabilitiesNote: string;
}

export interface AgentSearchCompatibility {
  agentId: string;
  agentName: string;
  role: string;
  connectedToUniversalWebEngine: boolean;
  autoSearchFocus: string;
}

export interface WebEngineStatusResponse {
  defaultProvider: SearchProviderPref;
  providers: Array<{ id: string; label: string; configured: boolean; requiresKey: boolean }>;
  metrics: {
    totalSearches: number;
    cacheHits: number;
    extractedPages: number;
    providerFailures: number;
    providerHits: Record<string, number>;
    lastError?: string;
  };
  compatibility: {
    models: ModelSearchCompatibility[];
    agents: AgentSearchCompatibility[];
  };
}

export type AgentId =
  | 'rio-planner'
  | 'rio-researcher'
  | 'rio-coder'
  | 'rio-designer'
  | 'rio-writer'
  | 'rio-analyst'
  | 'rio-9-verifier';

export interface AgentContribution {
  agentId: AgentId;
  agentName: string;
  role: string;
  status: 'running' | 'completed' | 'skipped';
  output: string;
  durationMs?: number;
}

export type ChatRunMode = 'chat' | 'research' | 'multi-agent';
export type LanguagePreference = 'auto' | 'en' | 'hi' | 'hinglish';
export type ChatErrorCategory = 'auth' | 'quota' | 'network' | 'model' | 'availability' | 'server';

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  images?: ImageAttachment[];
  timestamp: number;
  thinking?: string; // Captured reasoning block
  modelUsed?: string;
  routedModel?: string;
  routedProvider?: string;
  fallbackUsed?: boolean;
  runMode?: ChatRunMode;
  agentSteps?: AgentContribution[];
  verifiedSummary?: string;
  isStreaming?: boolean;
  isError?: boolean;
  errorCategory?: ChatErrorCategory;
  errorDetail?: string;
  retryable?: boolean;
  feedback?: 'like' | 'dislike';
  groundingSources?: GroundingSource[];
  searchQueries?: string[];
  searchStatus?: WebSearchStatus;
  codeExecution?: {
    code: string;
    output: string;
  };
  builtProjectId?: string;
  builtProjectName?: string;
  builtFileNames?: string[];
  projectBuildStatus?: ProjectBuildStatus;
  verificationReport?: ProjectVerificationReport;
  terminalLogs?: Array<{
    kind: 'input' | 'output' | 'error' | 'info';
    text: string;
  }>;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  gemId?: string;
  isPinned?: boolean;
}

export type ModelType =
  | 'rio-ultra'
  | 'husk9-studio'
  | 'rio-flash'
  | 'rio-thinking'
  | 'rio-1.0';

export interface RioGem {
  id: string;
  name: string;
  tagline: string;
  icon: string;
  color: string;
  persona: 'coder' | 'writer' | 'reasoner' | 'analyst' | 'default';
  systemInstruction?: string;
  starterPrompts: string[];
}

export type AvatarColor = 'cobalt' | 'sky' | 'emerald' | 'indigo' | 'amber';

export interface UserProfile {
  name: string;
  email: string;
  avatarLetter: string;
  tier: 'Rio Standard' | 'Rio 2.0 Advanced' | 'Rio Ultra Supreme';
  roleTitle?: string;
  bio?: string;
  location?: string;
  avatarColor?: AvatarColor;
  preferredModel?: ModelType;
}

export interface AuthUser extends UserProfile {
  id: string;
  createdAt: number;
}

export type AuthMode = 'signin' | 'signup';

export interface FewShotExample {
  id: string;
  input: string;
  output: string;
}

export interface AIStudioConfig {
  temperature: number;
  topP: number;
  maxOutputTokens: number;
  systemInstruction: string;
  responseMimeType: 'text/plain' | 'application/json';
  thinkingBudget: number;
  safetyThreshold: 'BLOCK_NONE' | 'BLOCK_LOW_AND_ABOVE' | 'BLOCK_MEDIUM_AND_ABOVE' | 'BLOCK_ONLY_HIGH';
  enableWebSearch: boolean;
  enableCodeExecution: boolean;
  stopSequences: string[];
  fewShotExamples: FewShotExample[];
  jsonSchemaPreset?: string;
  customJsonSchema?: string;
}

export type MaleVoiceId = 'orion' | 'atlas' | 'leo';

export interface VoiceSettings {
  voiceId: MaleVoiceId;
  loudSpeakAuto: boolean;
  loudBoost: boolean;
}

export interface LiveTranscriptTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: number;
}

export type MemoryCategory = 'preference' | 'fact' | 'project';

export interface LongTermMemoryItem {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  updatedAt: number;
}

export interface KnowledgeItem {
  id: string;
  title: string;
  content: string;
  tags: string[];
  source?: string;
  updatedAt: number;
}

export type ProjectBuildStatus =
  | 'Planning'
  | 'Building'
  | 'Files Created'
  | 'Runtime Pending'
  | 'Running'
  | 'Testing'
  | 'Verified'
  | 'Failed';

export type ProjectCheckCategory = 'static' | 'sandbox' | 'runtime';
export type ProjectCheckStatus = 'passed' | 'failed' | 'not_performed';

export interface ProjectVerificationCheck {
  id: string;
  category: ProjectCheckCategory;
  label: string;
  status: ProjectCheckStatus;
  detail: string;
  durationMs?: number;
}

export interface PlanFilenameMismatch {
  planned: string;
  actual?: string;
  reason: string;
}

export interface PlanFileAudit {
  plannedFiles: string[];
  createdFiles: string[];
  missingFiles: string[];
  unexpectedFiles: string[];
  mismatchedNames: PlanFilenameMismatch[];
  consistent: boolean;
}

export interface RuntimeMeasurements {
  measuredAt: number;
  bootDurationMs?: number;
  domChildCount?: number;
  bodyTextLength?: number;
  mountedRoot?: boolean;
  canvasCount?: number;
  canvasSized?: boolean;
  interactiveControlsCount?: number;
  measuredFps?: number;
  rafFramesSampled?: number;
  runtimeErrorCount: number;
  consoleErrorCount: number;
}

export interface ProjectVerificationReport {
  status: ProjectBuildStatus;
  stageHistory: Array<{
    stage: ProjectBuildStatus;
    at: number;
    detail?: string;
  }>;
  planAudit: PlanFileAudit;
  staticChecks: ProjectVerificationCheck[];
  sandboxChecks: ProjectVerificationCheck[];
  runtimeChecks: ProjectVerificationCheck[];
  notPerformedChecks: string[];
  measurements?: RuntimeMeasurements;
  repairPasses: number;
  updatedAt: number;
}

export interface ProjectFile {
  id: string;
  name: string;
  language: string;
  content: string;
  updatedAt: number;
}

export interface WorkspaceProject {
  id: string;
  name: string;
  description: string;
  kind: 'app' | 'game' | 'writing' | 'research' | 'code';
  files: ProjectFile[];
  buildStatus?: ProjectBuildStatus;
  plannedFiles?: string[];
  verificationReport?: ProjectVerificationReport;
  updatedAt: number;
}

export type ExtensionPermission =
  | 'web_search'
  | 'url_read'
  | 'code_exec'
  | 'knowledge_read'
  | 'project_write';

export interface WorkspaceExtension {
  id: string;
  name: string;
  description: string;
  category: 'intelligence' | 'developer' | 'creative' | 'integration' | 'custom';
  version: string;
  author: string;
  installed: boolean;
  enabled: boolean;
  permissions: ExtensionPermission[];
  systemPromptAddon?: string;
  endpointUrl?: string;
}

export type BackgroundTaskStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
export type BackgroundTaskType = 'research' | 'multi-agent' | 'code' | 'writing';

export interface BackgroundTask {
  id: string;
  title: string;
  prompt: string;
  type: BackgroundTaskType;
  languagePref?: LanguagePreference;
  webSearchMode?: WebSearchMode;
  projectId?: string;
  status: BackgroundTaskStatus;
  progress: number;
  stageLabel: string;
  result?: string;
  groundingSources?: GroundingSource[];
  searchStatus?: WebSearchStatus;
  agentSteps?: AgentContribution[];
  error?: string;
  modelUsed?: string;
  createdAt: number;
  updatedAt: number;
}

export interface UsageStats {
  totalRequests: number;
  totalErrors: number;
  fallbackCount: number;
  researchCount: number;
  multiAgentCount: number;
  backgroundTaskCount: number;
  estimatedTokens: number;
  lastLatencyMs: number;
  avgLatencyMs: number;
  modelHits: Record<string, number>;
  lastErrorMessage?: string;
  updatedAt: number;
}

export interface WorkspaceStateSnapshot {
  knowledgeVault: KnowledgeItem[];
  projects: WorkspaceProject[];
  extensions: WorkspaceExtension[];
  memories?: LongTermMemoryItem[];
  memoryEnabled: boolean;
  selfCheckEnabled: boolean;
  languagePref: LanguagePreference;
  webSearchMode?: WebSearchMode;
  searchProviderPref?: SearchProviderPref;
  activeProjectId?: string;
  updatedAt: number;
}

export type AutonomousAgentRole =
  | 'rio'
  | 'planner'
  | 'architect'
  | 'designer'
  | 'developer'
  | 'tester'
  | 'reviewer';

export type AutonomousWorkflowPhase =
  | 'analyzing'
  | 'planning'
  | 'architecting'
  | 'designing'
  | 'awaiting_approval'
  | 'developing'
  | 'testing'
  | 'reviewing'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type AutonomousTaskStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'retrying'
  | 'blocked';

export type AutonomousTargetStack =
  | 'auto'
  | 'web-app'
  | 'game-2d'
  | 'game-3d'
  | 'interactive-site'
  | 'api-backend'
  | 'database-app'
  | 'android-project';

export interface AutonomousTaskItem {
  id: string;
  title: string;
  description: string;
  assignedAgent: AutonomousAgentRole;
  dependsOn: string[];
  status: AutonomousTaskStatus;
  retries: number;
  error?: string;
  outputSummary?: string;
  startedAt?: number;
  finishedAt?: number;
  durationMs?: number;
}

export interface AutonomousAgentState {
  agentRole: AutonomousAgentRole;
  displayName: string;
  specialty: string;
  currentTask: string;
  status: 'idle' | 'running' | 'completed' | 'failed' | 'retrying' | 'paused';
  retries: number;
  durationMs?: number;
  outputPreview?: string;
}

export interface AutonomousApprovalRequest {
  id: string;
  title: string;
  reason: string;
  actionType: 'overwrite_project_files' | 'permission_project_write';
  affectedFiles: string[];
  requestedAt: number;
  resolved?: boolean;
  approved?: boolean;
}

export interface AutonomousTimelineEvent {
  id: string;
  timestamp: number;
  agentRole: AutonomousAgentRole;
  kind: 'stage' | 'delegation' | 'output' | 'retry' | 'error' | 'approval' | 'control' | 'verification';
  message: string;
}

export interface AutonomousReviewIssue {
  targetAgent: 'developer' | 'designer' | 'architect';
  severity: 'critical' | 'warning';
  file?: string;
  description: string;
}

export interface AutonomousReviewReport {
  approved: boolean;
  scoreLabel: string;
  issues: AutonomousReviewIssue[];
  summary: string;
}

export interface AutonomousRunSnapshot {
  runId: string;
  prompt: string;
  projectName: string;
  targetStack: AutonomousTargetStack;
  resolvedStackLabel: string;
  phase: AutonomousWorkflowPhase;
  activeAgent: AutonomousAgentRole;
  progressPct: number;
  isPaused: boolean;
  isCancelled: boolean;
  capabilityNotice?: string;
  planText?: string;
  architectureSpec?: string;
  designSpec?: string;
  plannedFiles: string[];
  repairPasses: number;
  agents: AutonomousAgentState[];
  tasks: AutonomousTaskItem[];
  timeline: AutonomousTimelineEvent[];
  pendingApproval?: AutonomousApprovalRequest;
  reviewReport?: AutonomousReviewReport;
  verificationReport?: ProjectVerificationReport;
  project?: WorkspaceProject;
  finalSummary?: string;
  modelUsed?: string;
  routedProvider?: string;
  error?: string;
  startedAt: number;
  updatedAt: number;
  finishedAt?: number;
}
