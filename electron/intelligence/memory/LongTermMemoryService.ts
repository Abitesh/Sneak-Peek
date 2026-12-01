// electron/intelligence/memory/LongTermMemoryService.ts
//
// Spec Phase 16 — the facade the rest of the app uses for long-term memory. It owns the
// active MemoryProvider (Noop by default) and exposes the typed retain/recall helpers
// (retainMeetingTranscript / retainMeetingSummary / retainConversationTurn /
// retainLectureSummary / recallRelevantMemory). It is feature-flagged: when
// hindsight_memory is off OR no config is present, the provider is Noop and the whole
// app works unchanged.
//
// CRITICAL: recallRelevantMemory is NEVER used as a primary identity source and NEVER on
// the live current-question path by this service's contract — callers decide WHEN to
// call it (the ContextRouter only sets useHindsightRecall for backward-looking asks).
// Here we only guarantee: bounded timeout, scoped tags, [] on disabled/error.

import {
  type MemoryProvider, type MemoryScope, type MemorySourceType, type RecalledMemory,
  NoopMemoryProvider,
} from './MemoryProvider';
import { HindsightClientAdapter, type HindsightConfig } from './HindsightClientAdapter';
import { memoryTimeout, memoryResultLimit, withMemoryDeadline } from './MemoryDeadline';
import { currentMeetingMemoryPolicy, readCurrentMeetingMemorySource, memorySourceRevision } from './MeetingMemoryAuthority';
import { externalMemoryAllowed, externalMemorySignal } from './MemoryConsent';
import { RetainedMemoryStore } from './RetainedMemoryStore';
import { SettingsManager } from '../../services/SettingsManager';
import { DatabaseManager } from '../../db/DatabaseManager';
import { getProjectKnowledgeManager } from '../../projects/ProjectKnowledgeManager';
import { getPersonalKnowledgeManager } from '../../personalKnowledge';
import type { SneakPeekIntelligenceRequest } from '../engine/types';
import { parseSavedMemoryQuery } from './RetainedMemoryTypes';
import { isIntelligenceFlagEnabled } from '../intelligenceFlags';

export interface LongTermMemoryConfig {
  hindsight?: HindsightConfig;
}

export class LongTermMemoryService {
  private provider: MemoryProvider;

  constructor(provider?: MemoryProvider) {
    this.provider = provider ?? new NoopMemoryProvider();
  }

  /**
   * Build the service honoring the feature flags. Returns a Noop-backed service unless
   * hindsight_memory is enabled AND a baseUrl is configured AND the client is installed.
   * Never throws — any failure → Noop.
   */
  static fromFlags(config?: LongTermMemoryConfig, providerOverride?: MemoryProvider): LongTermMemoryService {
    try {
      if (providerOverride) return new LongTermMemoryService(providerOverride);
      const memoryOn = isIntelligenceFlagEnabled('hindsightMemory');
      if (!memoryOn || !externalMemoryAllowed() || !config?.hindsight?.baseUrl) return new LongTermMemoryService(new NoopMemoryProvider());
      const adapter = new HindsightClientAdapter(config.hindsight, undefined, currentMeetingMemoryPolicy(), { allowed: externalMemoryAllowed, signal: externalMemorySignal });
      // If the client wasn't installed/constructable, adapter.enabled is false → Noop.
      return new LongTermMemoryService(adapter.enabled ? adapter : new NoopMemoryProvider());
    } catch {
      return new LongTermMemoryService(new NoopMemoryProvider());
    }
  }

  get providerName(): string { return this.provider.name; }
  get enabled(): boolean { return this.provider.enabled; }

  private retain(content: string, scope: MemoryScope, source: MemorySourceType, mode?: string, timestamp?: number): void {
    try {
      if (!this.provider.enabled || !content?.trim() || !scope.userId?.trim()) return;
      this.provider.retain({ content, scope: { ...scope }, source, mode, timestamp: timestamp ?? Date.now() });
    } catch { /* never throw */ }
  }

  // ── Typed retain helpers (all async/non-blocking via the provider's queue) ──
  retainMeetingTranscript(meetingId: string, content: string, scope: MemoryScope, mode?: string): void {
    this.retain(content, { ...scope, meetingId }, 'meeting_transcript', mode);
  }
  retainMeetingSummary(meetingId: string, summary: string, scope: MemoryScope, mode?: string): void {
    this.retain(summary, { ...scope, meetingId }, 'meeting_summary', mode);
  }
  retainConversationTurn(sessionId: string, turnText: string, scope: MemoryScope, mode?: string): void {
    this.retain(turnText, { ...scope, sessionId }, 'chat_history', mode);
  }
  retainUserFeedback(feedback: string, scope: MemoryScope): void {
    this.retain(feedback, scope, 'feedback');
  }
  retainLectureSummary(lectureId: string, summary: string, scope: MemoryScope, courseId?: string): void {
    this.retain(summary, { ...scope, lectureId, courseId }, 'lecture_summary', 'lecture');
  }
  retainLectureDiagram(lectureId: string, diagramSpec: string, scope: MemoryScope, courseId?: string): void {
    this.retain(diagramSpec, { ...scope, lectureId, courseId }, 'lecture_diagram', 'lecture');
  }

  /**
   * Recall scoped memories. Bounded timeout; [] when disabled/error/timeout. Default
   * 800ms (live recall ceiling); pass a wider timeout for offline/global search.
   */
  async recallRelevantMemory(
    query: string,
    scope: MemoryScope,
    options: { timeoutMs?: number; maxResults?: number; signal?: AbortSignal } = {},
  ): Promise<RecalledMemory[]> {
    const timeoutMs = memoryTimeout(options.timeoutMs);
    const maxResults = memoryResultLimit(options.maxResults);
    if (!this.provider.enabled || !query.trim() || !scope.userId?.trim() || maxResults === 0) return [];
    const snapshot = { ...scope };
    const result = await withMemoryDeadline(timeoutMs, options.signal, signal =>
      this.provider.recall(query, snapshot, { timeoutMs, maxResults, signal }));
    return Array.isArray(result) ? result.filter(item => typeof item?.text === 'string' && item.text.trim()).slice(0, maxResults) : [];
  }

  async flush(): Promise<void> {
    try { await this.provider.flush?.(); } catch { /* best effort */ }
  }
}


export function localRetainedMemory(): RetainedMemoryStore {
  const db = DatabaseManager.getInstance().getDb();
  if (!db) throw new Error('The local memory store is unavailable.');
  const settings = SettingsManager.getInstance();
  return new RetainedMemoryStore(db, {
    enabled: () => settings.get('retainedMemoryEnabled') === true,
    projectRevision: id => {
      const manager = getProjectKnowledgeManager();
      const project = manager.get(id);
      if (!project?.enabled || project.indexState !== 'Ready') return undefined;
      const files = getPersonalKnowledgeManager();
      const versions: [string, string][] = [];
      for (const source of project.sources) {
        const file = files.getFile(source.id);
        if (!file || !manager.isSourceAvailable(source.id)) return undefined;
        versions.push([source.id, file.updatedAt]);
      }
      versions.sort(([a], [b]) => a.localeCompare(b));
      return memorySourceRevision(JSON.stringify([project.revision, project.repositoryCommit, versions]));
    },
    meetingRevision: id => {
      const policy = settings.get('meetingRetention') ?? 'forever';
      if (policy === 'never') return undefined;
      const meeting = readCurrentMeetingMemorySource(id);
      if (!meeting || meeting.summary_status !== 'completed') return undefined;
      if (policy !== 'forever' && meeting.start_time < Date.now() - (policy === '7d' ? 7 : 30) * 86_400_000) return undefined;
      return memorySourceRevision(meeting.summary_json);
    },
  });
}

export function savedMemoryResponse(request: SneakPeekIntelligenceRequest): string | undefined {
  if (request.action || request.screenContext || request.documentDraft) return undefined;
  const query = parseSavedMemoryQuery(request.manualQuestion ?? request.userMessage);
  if (!query || request.cancellationSignal?.aborted) return undefined;
  if (request.answerContext?.callerInstruction || request.answerContext?.skill) return 'Saved memory is unavailable for this request.';
  if (request.answerContext?.allowPreparedMemory === false || ['coding-dsa', 'cs-fundamentals'].includes(request.activeContext?.modeTemplateType ?? '')) {
    return 'Saved memory is unavailable for this request.';
  }
  try {
    const settings = SettingsManager.getInstance();
    if (settings.get('retainedMemoryEnabled') !== true) return 'Saved memory is off. You can enable it in Intelligence settings.';
    let projectId: string | undefined;
    const meetingId = request.retrievalScope?.kind === 'meeting' ? request.retrievalScope.meetingId : undefined;
    if (query.projectName) {
      if (meetingId) return 'This chat can recall saved memory linked to this meeting.';
      const name = query.projectName.normalize('NFKC').toLowerCase();
      const projects = getProjectKnowledgeManager().list().filter(project => project.name.normalize('NFKC').toLowerCase() === name);
      if (projects.length !== 1 || !projects[0].enabled || projects[0].indexState !== 'Ready') return 'That project has no available saved memory.';
      projectId = projects[0].id;
      const permitted = request.answerContext?.memoryProjectIds;
      if (permitted && !permitted.includes(projectId)) return 'That project has no available saved memory.';
    }
    const entries = localRetainedMemory().recall(query.topic, { projectId, meetingId, signal: request.cancellationSignal });
    if (!entries.length) return 'I couldn’t find a relevant saved memory.';
    const plain = (text: string) => text.replace(/[<>&\[\]`*\\_]/g, character => '\\' + character).replace(/\s+/g, ' ');
    return ['Saved notes you confirmed:', ...entries.map(entry => `- ${plain(entry.topic)}: ${plain(entry.text)}`)].join('\n');
  } catch { return 'Saved memory is temporarily unavailable.'; }
}
