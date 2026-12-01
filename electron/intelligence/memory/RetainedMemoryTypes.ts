export type MemoryCategory = 'fact' | 'preference' | 'project-reference' | 'meeting-decision' | 'open-task';
export const MEMORY_CATEGORIES: readonly MemoryCategory[] = ['fact', 'preference', 'project-reference', 'meeting-decision', 'open-task'];

export interface RetainedMemoryInput {
  id?: string;
  category: MemoryCategory;
  topic: string;
  text: string;
  projectId?: string;
  meetingId?: string;
  expiresInDays: 30 | 90 | 365;
}
export interface RetainedMemoryEntry extends Omit<RetainedMemoryInput, 'id'> {
  id: string;
  createdAt: number;
  updatedAt: number;
  lastAccessAt?: number;
  expiresAt: number;
  revision: number;
  available: boolean;
}
export interface RetainedMemoryView {
  enabled: boolean;
  entries: RetainedMemoryEntry[];
  projects: { id: string; name: string }[];
  meetings: { id: string; title: string }[];
  externalEnabled: boolean;
}

export function parseSavedMemoryQuery(question: string) {
  if (question.length > 500) return undefined;
  const match = /^recall saved memory about\s+([^\n]+?)(?:\s+for project\s+"([^"\n]+)")?\s*[?]?$/i.exec(question.trim());
  return match ? { topic: match[1].trim(), projectName: match[2]?.trim() } : undefined;
}

