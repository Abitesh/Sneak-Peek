/** One renderer-owned action at a time. Acknowledgements reflect settled IPC,
 * not clicks. Invalidated/cancelled leases can never publish success. */
export type PracticeAction = 'create' | 'save' | 'previous' | 'next' | 'coaching' | 'followUp' | 'progress' | 'feedback' | 'delete' | 'meeting';
export type PracticeNotice = { id: number; kind: 'success' | 'error' | 'neutral'; message: string };
export type PracticeActionState = { pending: PracticeAction | null; stopping: boolean; notice: PracticeNotice | null };
export const initialPracticeActionState: PracticeActionState = { pending: null, stopping: false, notice: null };
const failureMessages: Record<PracticeAction, string> = {
    create: 'Practice could not be started. Check the selected topic or project and retry.',
    save: 'Save could not be confirmed. Your draft is still here; retry saving.',
    previous: 'Could not move to the previous question. Check your saved answer.',
    next: 'Could not move to the next question. Check your saved answer.',
    coaching: 'Local review could not be completed. Check the saved answer and project availability.',
    followUp: 'Follow-up could not be opened. Check the saved answer and project availability.',
    progress: 'Progress review could not be completed. Check the saved session.',
    feedback: 'AI feedback could not be confirmed. Check provider settings, quota and project availability, then retry.',
    delete: 'Deletion could not be confirmed. Reopen the practice list to check.',
    meeting: 'Saved meeting review could not be loaded. Check that the meeting still exists.',
};

export function createPracticeActionController(publish: (state: PracticeActionState) => void) {
    let sequence = 0;
    let active: { id: number; action: PracticeAction; stopping: boolean; stopFailed: boolean } | null = null;
    return {
        async run(action: PracticeAction, task: (current: () => boolean) => Promise<string>): Promise<void> {
            if (active) return; // synchronous lock, including two clicks before React commits
            const lease = { id: ++sequence, action, stopping: false, stopFailed: false };
            active = lease;
            publish({ pending: action, stopping: false, notice: null });
            const current = () => active === lease && !lease.stopping;
            let notice: PracticeNotice;
            try {
                const message = await task(current);
                notice = { id: lease.id, kind: 'success', message };
            } catch {
                // Provider/IPC exceptions may include sensitive request data. Use action-specific safe text.
                notice = { id: lease.id, kind: 'error', message: failureMessages[action] };
            }
            if (active !== lease) return;
            active = null;
            if (lease.stopping) notice = { id: lease.id, kind: lease.stopFailed ? 'error' : 'neutral', message: lease.stopFailed
                ? 'STOP could not be sent. Feedback was not displayed; reopen the session to check saved results.'
                : 'Feedback stopped in this view. A result already saved before STOP may remain in the session.' };
            publish({ pending: null, stopping: false, notice });
        },
        stopFeedback(sendStop: () => void): void {
            if (active?.action !== 'feedback' || active.stopping) return;
            active.stopping = true;
            try { sendStop(); } catch { active.stopFailed = true; }
            publish({ pending: 'feedback', stopping: true, notice: null });
        },
        invalidate(): void { active = null; },
    };
}
