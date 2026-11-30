/** Narrow English-language checks. A clean result is not proof of factual accuracy. */
export const asksForExample = (question: string): boolean =>
  /\b(?:with|give|include|show|provide|using)\s+(?:(?:me|an?|one|some|another|small|simple|brief|concrete|tiny|worked)\s+){0,5}examples?\b/i.test(question);

export const asksForDefinitionAndApproach = (question: string): boolean =>
  /\b(?:what (?:is|are)|define|explain)\b[^?!.]{0,100}(?:[?]\s*(?:can|could)|\band how\b)/i.test(question);

export const asksForPlainLanguage = (question: string): boolean =>
  /\b(?:plain (?:language|english)|non[- ]technical|layperson|layman|no (?:coding|technical|programming) (?:knowledge|experience|background)|without (?:a |any )?(?:coding|technical|programming) (?:knowledge|experience|background))\b/i.test(question);

export const asksForDecision = (question: string): boolean =>
  /\bwhy\b[^?.!]{0,120}\b(?:use|used|choose|chose|pick|picked|select|selected|go with|went with)\b|\b(?:alternatives?\b[^?.!]{0,45}\bconsider|consider(?:ed)?\b[^?.!]{0,45}\balternatives?)\b/i.test(question);

// Deliberately narrow attribution checks. Exact lexical support is not
// semantic entailment. Do not treat unrelated evidence or a matching number
// as proof of a historical decision or achievement.
const normalized = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}%]+/gu, ' ').trim();
// Preserve meaningful technology punctuation (C++/C#, Node.js) in claim keys.
const claimKey = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}+#.%]+/gu, ' ').trim().replace(/\.$/, '');
const sentences = (text: string): string[] => text.split(/(?:[!?]|\.(?=\s|$))\s*|\n+/u).map(s => s.trim()).filter(Boolean);
export const percentageClaims = (text: string) => [...text.matchAll(/\b(\d+(?:\.\d+)?)\s*(?:%|percent\b)/gi)].map(match => Number(match[1]));

/** Return the technology only for a single, bounded historical question. */
export function decisionSubject(question: string): string | undefined {
  if (question.replace(/[?.!]\s*$/, '').includes('?') || /\b(?:and explain|and show|and (?:what|how|why)|then)\b/i.test(question)) return;
  return question.match(/\b(?:use|used|choose|chose|pick|picked|select|selected|go with|went with)\s+([\p{L}\p{N}+#.-]+(?:\s+[\p{L}\p{N}+#.-]+){0,3}?)(?=\s+(?:instead|over|rather|in|for)\b|[?.,!]|$)/iu)?.[1];
}

interface HistoricalDecision { actor: string; subject: string; reason: string }
const hypothetical = /\b(?:could|might|would|may|hypothetical|example|possible|unverified|cannot confirm|no evidence|not documented|unknown whether)\b/i;
function historicalDecisions(text: string, fromEvidence = true): HistoricalDecision[] {
  return sentences(text).flatMap(sentence => {
    // Preserve the reason as a complete clause: a supported first phrase
    // must not authorize an appended, invented reason. Reject hypothetical
    // evidence instead of promoting a suggested choice to a real decision.
    if (fromEvidence && /\b(?:hypothetical|example|unverified|not documented|unknown whether|cannot confirm|no evidence)\b/i.test(sentence)) return [];
    const active = sentence.match(/\b(i|we|the team|the developers?)\s+(?:chose|picked|selected|used|went with|opted for)\s+(.{1,100}?)\s+(?:because|due to|in order to)\s+(.+)$/iu);
    const passive = active ? null : sentence.match(/^(.{1,100}?)\s+(?:was|were)\s+(?:chosen|selected|picked|preferred|used)\s+(?:because|due to|in order to)\s+(.+)$/iu);
    if (!active && !passive) return [];
    const actor = active ? normalized(active[1]) : 'passive';
    if (!fromEvidence && /^(?:i|we)\s+(?:cannot confirm|can['’]t confirm|do not know|don['’]t know|cannot establish|can['’]t establish)\b/i.test(sentence)) return [];
    // A quoted/negated/reported premise is not an affirmative decision.
    const prefix = active ? sentence.slice(0, active.index ?? 0) : '';
    if (fromEvidence && prefix.trim() && !/^[-*\s]+$/.test(prefix)) return [];
    if (!fromEvidence && /\b(?:cannot confirm|do not know|unknown whether|not documented|hypothetically|for example)\b/i.test(prefix)) return [];
    const subject = claimKey(active ? active[2] : passive![1]);
    const reason = claimKey(active ? active[3] : passive![2]);
    return subject && reason ? [{ actor, subject, reason }] : [];
  });
}

export function documentedChoice(question: string, excerpts: readonly string[]): boolean {
  const subject = decisionSubject(question);
  return Boolean(subject && excerpts.some(excerpt => historicalDecisions(excerpt).some(claim => claim.subject === claimKey(subject))));
}

function supportsDecision(claim: HistoricalDecision, evidence: readonly HistoricalDecision[]): boolean {
  // A neutral description can report an evidenced decision, but cannot
  // transfer authorship to the candidate. Keep explicit I/we/team distinct.
  return evidence.some(item => item.subject === claim.subject && item.reason === claim.reason
    && (claim.actor === 'passive' || item.actor === claim.actor));
}

interface MetricClaim { actor: string; action: string; metric: string; value: number }
function explicitMetricClaims(sentence: string, fromEvidence = false): MetricClaim[] {
  const matches = sentence.matchAll(/\b(i|we|the team|the project)\s+(reduced|improved|increased|decreased|cut|saved|boosted)\s+([\p{L}][\p{L}\p{N} -]{0,80}?)\s+by\s+(\d+(?:\.\d+)?)\s*(?:%|percent\b)(?=$|[\s,.;!?])/giu);
  return [...matches].filter(match => !fromEvidence || /^[-*\s]*$/.test(sentence.slice(0, match.index ?? 0)))
    .map(match => ({ actor: normalized(match[1]), action: normalized(match[2]), metric: normalized(match[3]), value: Number(match[4]) }));
}

function supportsMetric(claim: MetricClaim, evidence: readonly MetricClaim[]): boolean {
  return evidence.some(item => item.actor === claim.actor && item.action === claim.action
    && item.metric === claim.metric && item.value === claim.value);
}

export type QualityFinding = 'unsupported-decision' | 'unsupported-personal-claim' | 'unsupported-personal-metric' | 'candidate-self-identification'
  | 'example-not-detected' | 'approach-not-detected' | 'repeated-sentence' | 'source-title-not-in-evidence' | 'source-citation-not-in-evidence' | 'possible-evidence-contradiction' | 'alternatives-not-detected';

/** Check exact, simple subject–predicate matches only. This does not infer
 * synonyms, resolve contradictions between sources, or establish downstream facts. */
function simpleClaims(text: string): Map<string, boolean> {
  const claims = new Map<string, boolean>();
  for (const sentence of text.split(/[.!?\n]+/)) {
    const match = normalized(sentence).match(/^((?:\p{L}[\p{L}\p{N}]* ){1,6}?)(does not )?(use|uses|support|supports|store|stores|include|includes) ((?:[\p{L}\p{N}]+ ){0,6}[\p{L}\p{N}]+)$/u);
    if (!match) continue;
    claims.set(`${match[1]}${match[3].replace(/s$/, '')} ${match[4]}`, Boolean(match[2]));
  }
  return claims;
}

export function inspectAnswerQuality(input: {
  question: string; answer: string; evidence: readonly string[]; sourceTitles?: readonly string[]; citationIds?: readonly string[]; grounded: boolean; candidate: boolean;
  /** When supplied, decision checks use only the exact project evidence rendered in the prompt. */
  decisionEvidence?: readonly string[];
  /** A named project cannot borrow numerical achievements from a different context layer. */
  metricEvidence?: readonly string[];
}): QualityFinding[] {
  const { question, evidence, grounded, candidate } = input;
  // Keep exact stable-ID syntax separate from prose claim comparison, so a
  // valid trailing citation does not change an otherwise verbatim reason.
  const citedIds = [...input.answer.matchAll(/\[(cite_[A-Za-z0-9_-]+)\]/g)].map(match => match[1]);
  const answer = !grounded || input.citationIds === undefined ? input.answer : input.answer.replace(/\[cite_[A-Za-z0-9_-]+\]/g, '');
  const findings: QualityFinding[] = [];
  if (grounded && asksForDecision(question)) {
    const decisions = (input.decisionEvidence ?? evidence).flatMap(excerpt => historicalDecisions(excerpt));
    const legacyDecision = /\b(?:(?:i|we|the team|the developers?)\s+(?:chose|picked|selected|used|went with|opted for)\b[^.!?\n]{0,100}\b(?:because|due to|in order to)|(?:was|were)\s+(?:chosen|selected|picked|preferred|used)\b[^.!?\n]{0,80}\b(?:because|due to|in order to))/i;
    const unsupportedUnparsed = !documentedChoice(question, input.decisionEvidence ?? evidence)
      && sentences(answer).some(sentence => legacyDecision.test(sentence)
        && historicalDecisions(sentence, false).length === 0
        && !/\b(?:do not know|don['’]t know|cannot confirm|can['’]t confirm|not documented|not say|unknown whether)\b/i.test(sentence));
    if (unsupportedUnparsed || historicalDecisions(answer, false).some(claim => !supportsDecision(claim, decisions))) {
      findings.push('unsupported-decision');
    }
  }
  if (grounded && !evidence.length && /\b(?:i|we)\s+(?:built|implemented|led|designed|deployed|reduced|chose|focused|achieved|created)\b/i.test(answer)) {
    findings.push('unsupported-personal-claim');
  }
  if (grounded) {
    const metricEvidence = input.metricEvidence ?? evidence;
    const supportedNumbers = new Set(metricEvidence.flatMap(percentageClaims));
    const personalClaims = sentences(answer).filter(sentence =>
      /\b(?:i|we|my|our|the project|the team)\b/i.test(sentence)
      && /\b(?:reduc(?:e|ed|tion)|improv(?:e|ed|ement)|increas(?:e|ed)|decreas(?:e|ed)|cut|achiev(?:e|ed)|sav(?:e|ed)|boost(?:ed)?)\b/i.test(sentence)
      && !/\b(?:could|might|would|example|hypothetical|target|unverified|cannot confirm|no evidence)\b/i.test(sentence));
    const evidencedMetrics = metricEvidence.flatMap(excerpt => sentences(excerpt)
      .filter(sentence => !hypothetical.test(sentence) && !/\b(?:target|not|never|did not|goal|planned)\b/i.test(sentence))
      .flatMap(sentence => explicitMetricClaims(sentence, true)));
    if (personalClaims.some(sentence => percentageClaims(sentence).some(number => !supportedNumbers.has(number))
      || explicitMetricClaims(sentence).some(claim => !supportsMetric(claim, evidencedMetrics)))) {
      findings.push('unsupported-personal-metric');
    }
  }
  if (grounded && evidence.length) {
    const assertions = simpleClaims(answer);
    if (evidence.some(excerpt => [...simpleClaims(excerpt)].some(([claim, negative]) =>
      assertions.has(claim) && assertions.get(claim) !== negative))) {
      findings.push('possible-evidence-contradiction');
    }
    const citedTitles = [...answer.matchAll(/\baccording to\s+["“]([^”"\n]+)["”]/gi)];
    const titles = new Set((input.sourceTitles ?? []).map(normalized));
    if (titles.size && citedTitles.some(match => !titles.has(normalized(match[1])))) {
      findings.push('source-title-not-in-evidence');
    }
  }
  // The canonical prompt exposes stable citation IDs, not a new S1 map.
  // Inspect explicit stable-ID references only; do not interpret arbitrary
  // brackets, code, or free-form references as proof of provenance.
  if (grounded && input.citationIds !== undefined) {
    const allowed = new Set(input.citationIds);
    if (citedIds.some(id => !allowed.has(id))) findings.push('source-citation-not-in-evidence');
  }
  if (candidate && /\b(?:as an? (?:ai|language model)|i(?: am|'m|’m) (?:an? (?:ai|large language model)|sneak-peek))\b/i.test(answer)) {
    findings.push('candidate-self-identification');
  }
  // This is advisory: examples sometimes have no lexical marker.
  if (asksForExample(question) && !/\b(?:example|instance|e\.g\.|suppose|imagine|consider|say we|let's say)\b|```|\d.+\d/s.test(answer)) {
    findings.push('example-not-detected');
  }
  if (asksForDefinitionAndApproach(question) && !/\b(?:i(?:'d|’d| would| can)|we(?:'d|’d| would| can)|approach|first[, ]|start by|begin by|steps?)\b/i.test(answer)) {
    findings.push('approach-not-detected');
  }
  // Only explicit list/compare requests: a single answer with no comparison
  // marker is a review signal, not grounds to reject a natural answer.
  if (/\b(?:list|name|compare|explain|give)\s+(?:(?:me|some|the|two|three|other|possible|plausible)\s+){0,4}alternatives?\b/i.test(question)
    && !/\b(?:alternatives?|instead|compared|rather than|whereas|versus|vs\.?|another option|other option)\b/i.test(answer)) {
    findings.push('alternatives-not-detected');
  }
  const seen = new Set<string>();
  for (const sentence of answer.split(/(?<=[.!?])\s+/).map(normalized)) {
    if (sentence.length < 45) continue;
    if (seen.has(sentence)) { findings.push('repeated-sentence'); break; }
    seen.add(sentence);
  }
  return findings;
}

export function isBlockingQualityFinding(finding: QualityFinding): boolean {
  return finding === 'unsupported-decision' || finding === 'unsupported-personal-metric' || finding === 'unsupported-personal-claim'
    || finding === 'source-citation-not-in-evidence';
}

/** User-facing denial contains only fixed application copy. */
export class UnsupportedAnswerClaimError extends Error {
  constructor() {
    super('The answer made a claim about your work that the selected sources could not support.');
    this.name = 'UnsupportedAnswerClaimError';
  }
}
