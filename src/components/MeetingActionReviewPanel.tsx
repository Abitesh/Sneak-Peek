import React, { useEffect, useRef, useState } from 'react';
import type { MeetingActionReview } from '../types/electron';

const labels = { stated: 'Stated', open: 'Open (confirm)', completed: 'Completed (stated)', cancelled: 'Cancelled / negated', review: 'Needs review' } as const;
const buttonClass = 'px-3 py-2 rounded-lg border border-border-subtle bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium disabled:opacity-50';

/** Local preview; the main process reads the current saved meeting again before copying. */
export default function MeetingActionReviewPanel({ meetingId, formatEvidenceTime, onEvidence }: { meetingId: string; formatEvidenceTime: (timestamp: number) => string; onEvidence: (timestamp: number) => void }) {
    const [review, setReview] = useState<MeetingActionReview | null>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const operation = useRef(0);
    useEffect(() => {
        const invalidate = () => { operation.current++; setReview(null); setBusy(false); setMessage('Meeting data changed. Build the action review again.'); };
        const unsubscribe = window.electronAPI?.onMeetingsUpdated?.(invalidate);
        return () => { operation.current++; unsubscribe?.(); };
    }, [meetingId]);
    const run = async (copy?: 'report' | 'followUpDraft') => {
        if (busy) return;
        const current = review;
        if (copy && (!current || current.meetingId !== meetingId)) return;
        const token = ++operation.current;
        setBusy(true); setMessage('');
        if (!copy) setReview(null);
        try {
            if (copy && current) {
                const result = await window.electronAPI?.copyMeetingActionReview?.(meetingId, current.version, copy);
                if (operation.current !== token) return;
                if (!result?.success) { setReview(null); setMessage(result?.error || 'Could not copy the current meeting review.'); return; }
                setMessage('Copied for your review. Nothing was sent.');
                return;
            }
            const result = await window.electronAPI?.getMeetingActionReview?.(meetingId);
            if (operation.current !== token) return;
            if (!result?.success || !result.value || result.value.meetingId !== meetingId) {
                setReview(null); setMessage(result?.error || 'Saved meeting review unavailable.'); return;
            }
            setReview(result.value);
        } catch {
            if (operation.current === token) setMessage(copy ? 'Copy failed. Refresh the review and try again.' : 'Could not build the local action review.');
        } finally { if (operation.current === token) setBusy(false); }
    };
    return <section className="mb-6 rounded-xl border border-border-subtle bg-white/[0.03] p-4 space-y-3">
        <h3 className="text-sm font-semibold text-text-primary">Meeting action review</h3>
        <p className="text-xs text-text-secondary">Find explicit decisions, tasks and open-question labels in the saved transcript. Local preview only; no model call or automatic sending.</p>
        <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonClass} disabled={busy} onClick={() => void run()}>{busy ? 'Working…' : review ? 'Refresh action review' : 'Build action review'}</button>
            {review && <>
                <button type="button" className={buttonClass} disabled={busy} onClick={() => void run('report')}>Copy action report</button>
                <button type="button" className={buttonClass} disabled={busy || !review.followUpDraft} onClick={() => void run('followUpDraft')}>Copy follow-up draft</button>
                <button type="button" className={buttonClass} onClick={() => { operation.current++; setReview(null); setBusy(false); setMessage(''); }}>Close review</button>
            </>}
        </div>
        {message && <p role="status" className="text-xs text-text-secondary">{message}</p>}
        {review?.meetingId === meetingId && <div className="space-y-3">
            {review.warnings.map((warning, i) => <p key={i} className="text-xs text-text-secondary">{warning}</p>)}
            {review.items.map((item, i) => <article key={i} className="border-t border-border-subtle pt-3 space-y-1.5">
                <p className="text-xs text-text-secondary">{item.kind} · {labels[item.status]}</p>
                <p className="text-sm text-text-primary whitespace-pre-wrap break-words">{item.text}</p>
                {item.kind === 'action' && <p className="text-xs text-text-secondary">Owner: {item.owner ?? 'Not established'} · Due (as stated): {item.deadline ?? 'Not established'}</p>}
                {item.evidence.map((e, j) => <div key={j} className="text-xs text-text-secondary space-y-1 break-words">
                    <button type="button" className="underline text-accent-primary" onClick={() => onEvidence(e.timestamp)}>View transcript · {e.speaker} · {formatEvidenceTime(e.timestamp)}</button>
                    <p className="whitespace-pre-wrap">{e.quote}</p>
                </div>)}
            </article>)}
            {review.followUpDraft && <details className="border-t border-border-subtle pt-3">
                <summary className="text-sm cursor-pointer">Review follow-up draft</summary>
                <p className="mt-2 text-xs text-text-secondary whitespace-pre-wrap break-words select-text">{review.followUpDraft}</p>
            </details>}
        </div>}
    </section>;
}
