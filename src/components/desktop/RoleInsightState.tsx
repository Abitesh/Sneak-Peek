import { useCallback, useEffect, useState } from 'react';
import { BriefcaseBusiness } from 'lucide-react';

export interface RoleStatus {
    available: boolean;
    hasResume?: boolean;
    hasJobDescription?: boolean;
    hasAnalysis?: boolean;
    analysing?: boolean;
    stage?: string;
    error?: string;
}

export function RoleInsightState({ onGoToProfile }: { onGoToProfile: () => void }) {
    const [status, setStatus] = useState<RoleStatus>();
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [report, setReport] = useState<unknown>();
    const refresh = useCallback(async () => {
        const api = window.electronAPI;
        try {
            const current = await api?.roleInsightGetStatus?.() ?? { available: false };
            setStatus(current);
            if (current.available && current.hasAnalysis) {
                const result = await api.roleInsightGetReport();
                if (result.success) setReport(result.report);
                else setError(result.error || 'The saved analysis could not be loaded.');
            }
        } catch {
            setError('Could not read Role Insight status.');
        } finally { setLoading(false); }
    }, []);
    useEffect(() => {
        void refresh();
        return window.electronAPI?.onRoleInsightProgress?.(({ analysing, stage }) => {
            setStatus(current => current && { ...current, analysing, stage: stage ?? undefined });
            if (!analysing) void refresh();
        });
    }, [refresh]);

    async function analyse() {
        setBusy(true);
        setError('');
        try {
            const result = await window.electronAPI.roleInsightAnalyse({ skipExternalVerification: true });
            if (!result.success) throw new Error(result.error || 'The role analysis did not complete.');
            await refresh();
        } catch (error) {
            setError(error instanceof Error ? error.message : 'The role analysis did not complete.');
        } finally { setBusy(false); }
    }

    const generating = busy || status?.analysing;
    return <section className="sp-role-state">
        <BriefcaseBusiness size={26} aria-hidden="true" />
        <h2>Role Insight</h2>
        {error && <p role="alert">{error}</p>}
        {loading ? <p role="status">Checking availability…</p>
            : !status?.available ? <>
                <p>Role analysis is unavailable in this build.</p>
                <p>You can still manage your résumé and job description in Profile.</p>
                <button type="button" className="sp-secondary" onClick={onGoToProfile}>Open Identity</button>
            </> : generating ? <p role="status">Analyzing the role… {status.stage?.replace(/[_-]/g, ' ')}</p>
            : !status.hasJobDescription || !status.hasResume ? <>
                <p>{!status.hasJobDescription ? 'Add a job description to analyze a role.' : 'Add a résumé to compare your experience with the role.'}</p>
                <button type="button" className="sp-secondary" onClick={onGoToProfile}>Open Identity</button>
            </> : <>
                <p>{status.hasAnalysis ? 'Role analysis complete.' : 'Your résumé and job description are ready to compare.'}</p>
                {typeof report === 'string' && <p>{report}</p>}
                <button type="button" className="sp-primary" onClick={() => void analyse()}>{error ? 'Retry analysis' : status.hasAnalysis ? 'Analyze again' : 'Analyze role'}</button>
            </>}
    </section>;
}
