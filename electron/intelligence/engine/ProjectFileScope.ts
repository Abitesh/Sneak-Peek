/**
 * CHG-17: fail-closed project-file scoping using uploaded file metadata.
 *
 * The application has no stable project identity on its legacy personal_files
 * rows. We therefore accept only an explicit project phrase and a complete
 * normalized filename identity (minus known document-descriptor suffixes).
 * Exact identities take precedence. The turn resolver can also expand an
 * explicit abbreviation when it has one current, noncompeting identity.
 */
export interface ProjectFileDescriptor {
  id?: string;
  fileName?: string;
  fileType?: string;
  projectName?: string;
  projectId?: string;
}

export interface ProjectFileScope {
  namedProject?: string;
  /** Stable identity hint, never a source permission. */
  projectId?: string;
  projectAvailable: boolean;
  /** Undefined means there was no explicit named project in this question. */
  selectedFileIds?: string[];
  missingNamedProject: boolean;
  /** An ambiguous same-project reference was not safely resolved. */
  unresolvedReference?: boolean;
  /** Several distinct current identities match the request; ask before reading. */
  ambiguousReference?: boolean;
  /** Focus resolved from the currently active resume, not from assistant facts. */
  profileProject?: boolean;
}

/** Resolve a retrieval hint only after the engine authorized exact current IDs. */
export function projectRetrievalQuery(question: string, projectName?: string, sourceIds?: readonly string[]): string {
  if (!projectName?.trim() || !sourceIds?.length) return question;
  const rewritten = question.replace(/\b(?:my|your|our|the|this|that)\s+(?:(?:current|previous|last|main|existing)\s+)?(?:project|repo|repository|codebase)\b/gi, () => projectName.trim());
  return (` ${words(rewritten).join(' ')} `).includes(` ${words(projectName).join(' ')} `) ? rewritten : `${rewritten} (project: ${projectName.trim()})`;
}

const NON_PROJECT_NAMES = new Set([
  'project', 'projects', 'the', 'this', 'that', 'my', 'your', 'our',
  'code', 'design', 'implementation', 'architecture', 'repository',
  'python', 'javascript', 'typescript', 'java', 'redis', 'sql', 'postgresql',
  'data', 'file', 'document', 'resume', 'api', 'database',
  'flow', 'complete', 'backend', 'frontend', 'its', 'their', 'implementation',
  'alternatives', 'alternative', 'others', 'other', 'options', 'option', 'frameworks',
  'yourself', 'myself', 'me', 'us', 'you', 'we', 'they', 'he', 'she', 'it',
]);
const DOCUMENT_SUFFIXES = new Set([
  'architecture', 'design', 'spec', 'specification', 'specifications',
  'notes', 'note', 'overview', 'documentation', 'document', 'readme',
  'implementation', 'project', 'codebase', 'repository', 'guide',
  'report', 'technical', 'details', 'detail', 'requirements', 'plan',
  'tests', 'test', 'pdf', 'doc', 'docx', 'txt', 'md',
]);
const QUERY_STOP_WORDS = new Set([
  'for', 'in', 'on', 'of', 'with', 'using', 'through', 'via', 'and',
  'where', 'when', 'why', 'how', 'what', 'was', 'is', 'did', 'does', 'do',
  'please', 'briefly', 'detail', 'details',
]);

function words(text: string): string[] {
  return text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

function normalizedProjectIdentity(file: ProjectFileDescriptor): string[] {
  const raw = typeof file.projectName === 'string' && file.projectName.trim()
    ? file.projectName : String(file.fileName ?? '').replace(/\.[^.]+$/, '');
  const tokens = words(raw);
  if (!file.projectName) {
    // Real My Files uploads commonly include a two-word document descriptor,
    // e.g. "Linkship _Intermediate_Interview.pdf". Strip only this complete
    // descriptor; never strip generic "interview" or "answer" by itself,
    // because those could be part of a distinct project identity.
    if (tokens.length > 2 && tokens.slice(-2).join(' ') === 'intermediate interview') {
      tokens.splice(-2);
    }
    while (tokens.length > 1 && DOCUMENT_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
  }
  return tokens;
}

function projectNameFromQuestion(question: string): string | undefined {
  // Named source after an explicit preposition, including lowercase project
  // identifiers. Stop at predicate words rather than accidentally including
  // "for caching" in the project name.
  const preposition = question.match(/\b(?:in|for|on|of)\s+(?:(?:the|my|your|our)\s+)?(?:(?:project|repo|repository|codebase)\s+)?([a-z][a-z0-9_-]{2,}(?:\s+[a-z][a-z0-9_-]{2,}){0,2})/i);
  const imperative = question.match(/\b(?:explain|describe|review|inspect)\s+([a-z][a-z0-9_-]{2,}(?:\s+[a-z][a-z0-9_-]{2,}){0,2})\s+(?:architecture|project|codebase|repository)\b/i);
  const subject = question.match(/\b(?:how|why|what)\s+(?:did|does|do|was|is|has|have)\s+([a-z][a-z0-9_-]{2,}(?:\s+[a-z][a-z0-9_-]{2,}){0,2})\s+(?:use|work|integrate|implement|choose|handle|support|store|scale|perform)\b/i);
  // Resolve an explicit named-project overview *before* incidental phrases
  // such as "in detail" or "for an interview". The previous preposition-first
  // order interpreted those modifiers as project names and could fall through
  // to a broad project retrieval instead of an exact file-ID allowlist.
  const overview = question.match(/\b(?:tell\s+(?:me|us)\s+about|describe|explain|elaborate|summari[sz]e|give\s+(?:me|us)\s+(?:an?\s+)?overview\s+of)\s+(?:(?:the|my|your|our)\s+)?(?:(?:project|repo|repository|codebase)\s+)?([a-z][a-z0-9_-]{2,}(?:\s+[a-z][a-z0-9_-]{2,}){0,3})(?:,?\s+(?:please|briefly|in\s+detail|for\s+(?:me|an?\s+interview)))?[.!?]?\s*$/i);
  // In "Why did you use Redis in Linkship?", the subject is "you", not a
  // project name. Fall back to the explicit "in Linkship" source instead.
  const subjectName = subject?.[1];
  const validSubject = subjectName && words(subjectName).every((token) => !NON_PROJECT_NAMES.has(token))
    ? subjectName : undefined;
  const correction = question.match(/^(?:no[,!]?\s*)?(?:i|we)\s+meant\s+(?:(?:the|my|our)\s+)?(?:project\s+)?([\p{L}\p{M}\p{N}_ -]+?)[.!?]*$/iu);
  const explicitReference = question.match(/\b(?:in|of|about|on|summari[sz]e|describe|explain)\s+(?:(?:the|my|your|our)\s+)?([\p{L}\p{M}\p{N}_-]+(?:\s+[\p{L}\p{M}\p{N}_-]+){0,2})\s+(?:project|repository|repo|codebase)\b/iu);
  const explicitName = explicitReference?.[1];
  const scopedName = explicitName && words(explicitName).every(token => !NON_PROJECT_NAMES.has(token) && !QUERY_STOP_WORDS.has(token))
    ? explicitName : undefined;
  const extracted = correction?.[1] ?? scopedName ?? overview?.[1] ?? imperative?.[1] ?? validSubject ?? preposition?.[1];
  if (!extracted) return undefined;
  const tokens = words(extracted);
  // Remove a syntactically trailing modifier and filename-style document label.
  while (tokens.length > 1 && (DOCUMENT_SUFFIXES.has(tokens[tokens.length - 1]) || QUERY_STOP_WORDS.has(tokens[tokens.length - 1]))) tokens.pop();
  const bounded = tokens.slice(0, tokens.findIndex((token) => QUERY_STOP_WORDS.has(token)) < 0
    ? tokens.length : tokens.findIndex((token) => QUERY_STOP_WORDS.has(token)));
  return bounded.length > 0 && bounded.every((token) => !NON_PROJECT_NAMES.has(token))
    ? bounded.join(' ') : undefined;
}

export function resolveProjectFileScope(question: string, allFiles: readonly ProjectFileDescriptor[]): ProjectFileScope {
  const projects = allFiles.filter((file) => file.fileType === 'project' && typeof file.id === 'string' && Boolean(file.id));
  const name = projectNameFromQuestion(question);
  if (!name) return { projectAvailable: projects.length > 0, missingNamedProject: false };
  const target = words(name);
  const stableProjects = new Set(projects.filter(file => words(file.projectName ?? '').join(' ') === target.join(' ')).map(file=>file.projectId).filter(Boolean));
  if (stableProjects.size > 1) return { namedProject:name,projectAvailable:false,selectedFileIds:[],missingNamedProject:true,unresolvedReference:true };
  const selectedFileIds = [...new Set(projects.filter((file) => {
    const identity = normalizedProjectIdentity(file);
    return identity.length === target.length && identity.every((token, i) => token === target[i]);
  }).map((file) => String(file.id)))];
  return {
    namedProject: name,
    projectAvailable: selectedFileIds.length > 0,
    selectedFileIds,
    missingNamedProject: selectedFileIds.length === 0,
  };
}


/** Only completed, same-source Q/A may supply a project identity to a follow-up. */
export interface ProjectScopeConversationTurn {
  id: string;
  role: string;
  text: string;
  finalized?: boolean;
  generationStatus?: string;
  source?: string;
  requestSequence?: number;
  metadata?: Readonly<Record<string, unknown>>;
}

function referencesOnePreviousProject(question: string): boolean {
  // Deliberately singular: broad questions about "my projects" should retain
  // their existing personal-history behavior rather than inherit one file.
  return /\b(?:my|your|our|the|this|that)\s+(?:(?:current|previous|last|main|existing)\s+)?(?:project|repo|repository|codebase)\b/i.test(question);
}

/** Use only after the turn resolver selected current authorized IDs. */
export function questionNamesResolvedProject(question: string, projectName: string): boolean {
  const name = words(projectName).join(' ');
  if (!name) return false;
  if (` ${words(question).join(' ')} `.includes(` ${name} `)) return true;
  if (!/\b(?:project|repository|repo|codebase)\b/i.test(question)) return false;
  const named = projectNameFromQuestion(question);
  return Boolean(named && name.startsWith(`${words(named).join(' ')} `));
}

/** Bare continuations are context-dependent even outside a project discussion. */
function bareProjectContinuation(question: string): boolean {
  return /^(?:why|how|why not|examples?|more details|give (?:me )?an example|elaborate)[?.!\s]*$/i.test(question.trim());
}

/** Referential syntax only; a completed, authorized project is still required. */
export function isProjectFollowupQuestion(question: string): boolean {
  // These are explicitly referential forms, not general definitions. They
  // still require a completed exchange and current source authorization.
  return bareProjectContinuation(question)
    || /^(?:इसका|उसका|इस प्रोजेक्ट का) (?:डेटाबेस|बैकएंड|एपीआई) कैसे काम करता है[?।\s]*$/u.test(question.trim())
    || /^¿?c[oó]mo funciona (?:su|la) (?:base de datos|api|arquitectura)[?!.\s]*$/iu.test(question.trim())
    || /^(?:(?:and|also)\s+)?(?:what about|tell me about|explain|describe|show me)\s+(?:its|the)\s+(?:database|backend|frontend|api|architecture|deployment|authentication|request flow|code|tests?)[?.!\s]*$/i.test(question.trim())
    || /^(?:and|also)\s+(?:the|its)\s+(?:database|backend|frontend|api|architecture|deployment|authentication|request flow)[?.!\s]*$/i.test(question.trim())
    || /^how (?:is it deployed|does it scale|does it handle errors)[?.!\s]*$/i.test(question.trim())
    || /^(?:इसका|उसका|इस प्रोजेक्ट का) (?:डेटाबेस|बैकएंड|एपीआई|आर्किटेक्चर) कैसे काम करत[ाी] है[?।\s]*$/u.test(question.trim())
    || /^(?:d[ií]me|expl[ií]came|explica) (?:su|la) (?:base de datos|api|arquitectura)[?.!\s]*$/iu.test(question.trim())
    || /^(?:comment fonctionne (?:sa|la) base de donn[eé]es|wie funktioniert (?:seine|die) datenbank)[?.!\s]*$/iu.test(question.trim())
    || /^(?:దీని|దాని) (?:డేటాబేస్|బ్యాకెండ్|ఏపీఐ) ఎలా పనిచేస్తుంది[?\s]*$/u.test(question.trim())
    || /^(?:这个项目|该项目|它)的(?:数据库|后端|接口)是如何工作的[?？\s]*$/u.test(question.trim())
    || referencesOnePreviousProject(question)
    || /^(?:explain (?:the (?:complete |implementation |request )?flow|(?:its|the) (?:backend|frontend|architecture|database|API)|it|that|them)|how (?:does|did) (?:it|that|(?:its|the) (?:backend|frontend|API|database)) (?:work|communicate)|why (?:did you choose it|not (?:other frameworks|others|alternatives))|what (?:about (?:the )?database|alternatives(?: did you consider)?|was your contribution)|how did you implement that)[?.!\s]*$/i.test(question.trim())
    || /\b(?:why\s+(?:did|do)\s+(?:you|we)\s+(?:use|choose|pick)|elaborate|explain\s+(?:it|that)|no[,.]?\s+(?:i|we)\s+(?:meant|asked))\b/i.test(question);
}

/**
 * Bind a singular project follow-up to the *immediately preceding completed*
 * conversation exchange, then re-resolve it from the current authorized files.
 * Previous turns and IDs are retrieval HINTS, never authorization. Never turn
 * an unresolved "your project" into an unrestricted search of every project.
 */
export function resolveProjectFileScopeForTurn(
  question: string,
  allFiles: readonly ProjectFileDescriptor[],
  turns: readonly ProjectScopeConversationTurn[],
  currentTurnId: string,
  findProjectFilesMentioning?: (name: string) => readonly string[],
  activeProfileProjectNames: readonly string[] = [],
): ProjectFileScope {
  // Explicit corrections name the new target, not the rejected one. Keep the
  // original question at the engine boundary; only identity resolution uses
  // this affirmative clause.
  const correction = question.match(/^(?:no[,!.]?\s*)?not\s+[^.!?]+?[,;]\s*(?:i|we)\s+meant\s+(.+)$/iu);
  if (correction) question = `I meant ${correction[1]}`;
  // Registered identities may contain generic technical words (e.g. "API").
  // Match the complete saved name/alias first; heuristics for unknown names must
  // not reject those identities or let presentation suffixes swallow the name.
  const projects = allFiles.filter(file => file.fileType === 'project' && file.id);
  const profileNames = activeProfileProjectNames.map(name => words(name).join(' ')).filter(Boolean);
  const identities = [...new Set([...projects.map(file => normalizedProjectIdentity(file).join(' ')), ...profileNames])].filter(Boolean);
  const unresolved: ProjectFileScope = {
    projectAvailable: false, selectedFileIds: [], missingNamedProject: true, unresolvedReference: true,
  };
  const ambiguous: ProjectFileScope = { ...unresolved, ambiguousReference: true };
  // Use token spans rather than substring counts. "Atlas Ledger" is not also
  // a separate mention of "Atlas"; "Atlas and Atlas Ledger" is two mentions.
  const mentioned = (text: string): string[] => {
    const tokens = words(text);
    const spans = identities.flatMap(name => {
      const parts = name.split(' ');
      return tokens.flatMap((_, start) => parts.every((part, offset) => tokens[start + offset] === part)
        ? [{ name, start, end: start + parts.length }] : []);
    });
    return [...new Set(spans.filter(span => !spans.some(other =>
      other.start <= span.start && other.end >= span.end && other.end - other.start > span.end - span.start))
      .map(span => span.name))];
  };
  const resolveStable = (projectId: string, name?: string): ProjectFileScope => {
    const matching = projects.filter(file => file.projectId === projectId);
    if (!matching.length) return unresolved;
    return { namedProject: name && matching.some(file => normalizedProjectIdentity(file).join(' ') === words(name).join(' '))
      ? name : matching[0].projectName ?? normalizedProjectIdentity(matching[0]).join(' '),
      projectId, projectAvailable: true, missingNamedProject: false,
      selectedFileIds: [...new Set(matching.map(file => String(file.id)))] };
  };
  const resolveIdentity = (name: string): ProjectFileScope => {
    const exact = projects.filter(file => normalizedProjectIdentity(file).join(' ') === name);
    const stableIds = [...new Set(exact.flatMap(file => file.projectId ? [file.projectId] : []))];
    if (stableIds.length > 1 || stableIds.length && exact.some(file => !file.projectId)) return ambiguous;
    if (stableIds.length === 1) return resolveStable(stableIds[0], name);
    if (exact.length) return { namedProject: name, projectAvailable: true, missingNamedProject: false,
      selectedFileIds: [...new Set(exact.map(file => String(file.id)))] };
    return profileNames.includes(name)
      ? { namedProject: name, projectAvailable: false, selectedFileIds: [], missingNamedProject: false, profileProject: true }
      : unresolved;
  };
  const projectCue = (text: string) => /\b(?:project|repo|repository|codebase|compare|explain|describe|elaborate|meant)\b/i.test(text)
    || /प्रोजेक्ट|परियोजना|समझाइए|बताइए|తెలియజేయండి|వివరించండి|ప్రాజెక్ట్|プロジェクト|説明して|项目|專案|解释|說明/u.test(text)
    || /\b(?:proyecto|explica|expl[ií]came|projet|explique|projekt|erkl[aä]re)\b/iu.test(text);
  const explicitNames = mentioned(question);
  if (projectCue(question) && explicitNames.length) {
    const scopes = explicitNames.map(resolveIdentity);
    // Multiple aliases of the same stable project are one identity. Distinct
    // named projects (including profile-only names) require clarification.
    const keys = new Set(scopes.map((scope, i) => scope.projectId ? `project:${scope.projectId}` : `name:${explicitNames[i]}`));
    if (keys.size > 1 || scopes.some(scope => scope.ambiguousReference)) return ambiguous;
    const name = explicitNames[0];
    // Keep the old guard against generic technical names (e.g. "API").
    if (words(name).some(token => (token.length >= 3 || /[^\x00-\x7f]/u.test(token))
      && !NON_PROJECT_NAMES.has(token) && !QUERY_STOP_WORDS.has(token))) return scopes[0];
  }
  const direct = resolveProjectFileScope(question, allFiles);
  if (direct.namedProject && direct.missingNamedProject && !direct.unresolvedReference && /\b(?:project|repo|repository|codebase)\b/i.test(question)) {
    const target = words(direct.namedProject).join(' ');
    const candidates = allFiles.filter(file => file.fileType === 'project' && file.id
      && normalizedProjectIdentity(file).join(' ').startsWith(target + ' '));
    const identities = new Set([
      ...candidates.map(file => file.projectId ? `project:${file.projectId}` : `file:${normalizedProjectIdentity(file).join(' ')}`),
    ]);
    const matchingNames = new Set(candidates.map(file => normalizedProjectIdentity(file).join(' ')));
    const competingProfileName = activeProfileProjectNames.map(name => words(name).join(' '))
      .some(name => (name === target || name.startsWith(target + ' ')) && !matchingNames.has(name));
    if (identities.size > 1 || competingProfileName && identities.size > 0) return ambiguous;
    if (identities.size === 1 && !competingProfileName) {
      const candidate = candidates[0];
      return {
        namedProject: candidate.projectName ?? normalizedProjectIdentity(candidate).join(' '),
        ...(candidate.projectId ? { projectId: candidate.projectId } : {}),
        projectAvailable: true, missingNamedProject: false,
        selectedFileIds: [...new Set((candidate.projectId
          ? allFiles.filter(file => file.projectId === candidate.projectId && file.fileType === 'project')
          : candidates).flatMap(file => file.id ? [file.id] : []))],
      };
    }
  }

  if (direct.unresolvedReference) return { ...direct, ambiguousReference: true };
  if (direct.namedProject && !direct.missingNamedProject) return resolveIdentity(words(direct.namedProject).join(' '));
  if (direct.namedProject && activeProfileProjectNames.some(name => words(name).join(' ') === direct.namedProject)) {
    return { ...direct, missingNamedProject: false, profileProject: true };
  }
  const contextual = isProjectFollowupQuestion(question);
  const bare = bareProjectContinuation(question);
  const currentIndex = turns.findIndex((turn) => turn.id === currentTurnId);
  if (currentIndex < 2 || currentIndex !== turns.length - 1 || turns[currentIndex].role !== 'user') return contextual && !bare ? unresolved : direct;
  const user = turns[currentIndex - 2];
  const assistant = turns[currentIndex - 1];
  if (user.role !== 'user' || assistant.role !== 'assistant'
    || user.generationStatus !== 'completed'
    || assistant.generationStatus !== 'completed'
    || user.finalized === false || assistant.finalized === false
    || (user.source !== 'manual' && user.source !== 'meeting')
    || assistant.source !== user.source
    || turns[currentIndex].source !== user.source
    || (user.requestSequence !== undefined || assistant.requestSequence !== undefined)
      && user.requestSequence !== assistant.requestSequence) {
    return contextual && !bare ? unresolved : direct;
  }
  // A short answer to a clarification can be just an exact registered name.
  // It must follow the completed ambiguity turn from this same source.
  if (user.metadata?.projectReferenceAmbiguous === true) {
    const name = words(question).join(' ');
    if (identities.includes(name)) return resolveIdentity(name);
  }
  if (!contextual) return direct;

  // Only the contiguous completed same-source chain may establish a named
  // abbreviation. A cancelled exchange, source change or unrelated topic
  // forms a barrier; historical assistant text is not a new project focus.
  const completedPairs: { user: ProjectScopeConversationTurn; answer: ProjectScopeConversationTurn }[] = [];
  for (let i = currentIndex - 2; i >= 0; i -= 2) {
    const prior = turns[i];
    const answer = turns[i + 1];
    if (prior.role !== 'user' || answer?.role !== 'assistant'
      || prior.generationStatus !== 'completed' || answer.generationStatus !== 'completed'
      || prior.source !== user.source || answer.source !== user.source
      || prior.finalized === false || answer.finalized === false
      || prior.requestSequence !== answer.requestSequence) break;
    completedPairs.push({ user: prior, answer });
    if (!isProjectFollowupQuestion(prior.text)) break;
  }
  const portfolio = (text: string) => /\b(?:my|your|our|the)\s+projects\b/i.test(text) || /^projects[?.!\s]*$/i.test(text.trim());
  const projectExchange = (text: string) => portfolio(text) || isProjectFollowupQuestion(text)
    || Boolean(resolveProjectFileScope(text, allFiles).namedProject) || projectCue(text) && mentioned(text).length > 0;
  const contextualMentions = completedPairs.filter(pair => projectExchange(pair.user.text))
    .flatMap(pair => [pair.user, pair.answer]);
  const fromContentCatalog = (name: string): ProjectFileScope | undefined => {
    if (identities.some(identity => identity.startsWith(name + ' '))) return undefined;
    const permitted = new Set(projects.map(file => file.id));
    const ids = [...new Set(findProjectFilesMentioning?.(name) ?? [])].filter(id => permitted.has(id));
    // A generic filename can contain the named project. This is an exact local
    // existence hint, not evidence or authority. Multiple files remain ambiguous.
    return ids.length === 1 ? { namedProject: name, projectAvailable: true,
      selectedFileIds: ids, missingNamedProject: false } : undefined;
  };
  if (direct.namedProject) {
    const target = words(direct.namedProject).join(' ');
    const matches = identities.filter(name => name === target || name.startsWith(target + ' '));
    if (matches.length === 0 && contextualMentions.some(turn => (' ' + words(turn.text).join(' ') + ' ').includes(' ' + target + ' '))) {
      const catalog = fromContentCatalog(target);
      if (catalog) return catalog;
    }
    if (matches.length > 1) return ambiguous;
    if (matches.length !== 1 || !contextualMentions.some(turn => mentioned(turn.text).includes(matches[0]))) return direct;
    return resolveIdentity(matches[0]);
  }
  for (let i = currentIndex - 2; i >= 0; i -= 2) {
    const priorUser = turns[i];
    const priorAnswer = turns[i + 1];
    if (priorUser.role !== 'user' || priorAnswer?.role !== 'assistant'
      || priorUser.generationStatus !== 'completed' || priorAnswer.generationStatus !== 'completed'
      || priorUser.source !== user.source || priorAnswer.source !== user.source
      || priorUser.finalized === false || priorAnswer.finalized === false
      || priorUser.requestSequence !== priorAnswer.requestSequence) return unresolved;
    // Main-process completed turns carry only the resolved name, never facts or
    // an authorization grant. Refresh it from the current catalogue each time,
    // so compacted context can retain identity without reviving a revoked source.
    const focus = typeof priorUser.metadata?.projectFocusName === 'string'
      ? words(priorUser.metadata.projectFocusName).join(' ') : undefined;
    const focusId = typeof priorUser.metadata?.projectFocusId === 'string' ? priorUser.metadata.projectFocusId : undefined;
    if (focusId) return resolveStable(focusId, focus);
    // A revoked or renamed legacy identity must not fall through to another
    // project mentioned in the previous generated answer.
    if (focus) return identities.includes(focus) ? resolveIdentity(focus) : unresolved;
    const explicitNames = mentioned(priorUser.text);
    if (explicitNames.length > 1) {
      const scopes = explicitNames.map(resolveIdentity);
      const ids = new Set(scopes.map(scope => scope.projectId));
      if (ids.size === 1 && scopes[0].projectId && scopes.every(scope => !scope.unresolvedReference)) return scopes[0];
      return ambiguous;
    }
    if (explicitNames.length === 1 && projectCue(priorUser.text)) return resolveIdentity(explicitNames[0]);
    const previous = resolveProjectFileScope(priorUser.text, allFiles);
    if (previous.namedProject && !previous.missingNamedProject) return resolveIdentity(previous.namedProject);
    if (previous.namedProject && profileNames.includes(previous.namedProject)) return resolveIdentity(previous.namedProject);
    if (previous.namedProject) {
      const expanded = identities.filter(name => name.startsWith(previous.namedProject + ' '));
      if (expanded.length === 1 && contextualMentions.some(turn => mentioned(turn.text).includes(expanded[0]))) return resolveIdentity(expanded[0]);
    }
    if (previous.namedProject && /\b(?:elaborate|project|architecture)\b/i.test(priorUser.text)) {
      const catalog = fromContentCatalog(previous.namedProject);
      if (catalog) return catalog;
    }
    // An explicit but missing identity is a hard boundary. A broad portfolio
    // reply may offer names, but a generic topic reply cannot establish focus.
    if (previous.namedProject) return unresolved;
    if (!projectExchange(priorUser.text)) return bare ? direct : unresolved;
    if (portfolio(priorUser.text)) {
      const names = mentioned(priorAnswer.text);
      if (names.length === 1) return resolveIdentity(names[0]);
      if (names.length > 1) return ambiguous;
      return unresolved;
    }
    // A standalone topic switch ends the focus chain.
    if (!isProjectFollowupQuestion(priorUser.text)) return bare ? direct : unresolved;
  }
  return unresolved;
}
