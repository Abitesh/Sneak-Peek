import { SearchMatch } from '../desktop/SearchMatch';
import * as Dialog from '@radix-ui/react-dialog';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
// src/components/settings/MyFilesPanel.tsx
//
// PERSON 1 renderer surface.
// Add <MyFilesPanel /> to the settings surface where you want "My Files" to
// appear. It owns no persistence itself; all writes go through Electron IPC.

import React, { useCallback, useEffect, useState } from 'react';
import { FileText, Paperclip, Trash2, RefreshCw, Database, Search } from 'lucide-react';

type PersonalFileType = 'resume' | 'job_description' | 'project' | 'general';
type RagIndexStatus = 'NOT_INDEXED' | 'QUEUED' | 'EXTRACTING' | 'CHUNKING' | 'EMBEDDING' | 'READY' | 'FAILED' | 'OCR_REQUIRED';
type PersonalFileIndexStatus = 'indexing' | 'done' | 'lexical_only';

type RagIndexStatusSnapshot = {
    sourceType: 'personal' | 'mode';
    documentId: string;
    status: RagIndexStatus;
    chunkCount: number;
    embeddedChunkCount: number;
    extractedPageCount?: number;
    totalPageCount?: number;
    errorCode?: string;
    errorMessage?: string;
    updatedAt: number;
};

type PersonalFile = {
    id: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
    updatedAt: string;
    chunkCount: number;
    fileType: PersonalFileType;
    indexStatus: PersonalFileIndexStatus;
    ragIndexStatus?: RagIndexStatus;
    pageCount?: number;
    extractedPageCount?: number;
};

const FILE_TYPE_LABELS: Record<PersonalFileType, string> = {
    resume: 'Resume',
    job_description: 'Job description',
    project: 'Projects',
    general: 'General',
};

const STATUS_BADGES: Record<PersonalFileIndexStatus, { label: string; color: string }> = {
    indexing: { label: 'INDEXING', color: '#eab308' },
    done: { label: 'READY', color: '#22c55e' },
    lexical_only: { label: 'NEEDS REPAIR', color: '#f97316' },
};

const RAG_STATUS_BADGES: Record<RagIndexStatus, { label: string; color: string }> = {
    NOT_INDEXED: { label: 'NOT INDEXED', color: '#9ca3af' },
    QUEUED: { label: 'QUEUED', color: '#eab308' },
    EXTRACTING: { label: 'EXTRACTING', color: '#eab308' },
    CHUNKING: { label: 'CHUNKING', color: '#eab308' },
    EMBEDDING: { label: 'EMBEDDING', color: '#eab308' },
    READY: { label: 'READY', color: '#22c55e' },
    FAILED: { label: 'FAILED', color: '#ef4444' },
    OCR_REQUIRED: { label: 'OCR REQUIRED', color: '#f97316' },
};

const legacyStatusForRag = (status: RagIndexStatus): PersonalFileIndexStatus => {
    if (status === 'READY') return 'done';
    if (status === 'OCR_REQUIRED') return 'lexical_only';
    return 'indexing';
};

const normalizeSizeBytes = (value: number | string | undefined | null): number => {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const formatBytes = (bytes: number | string | undefined | null) => {
    const safeBytes = normalizeSizeBytes(bytes);
    if (safeBytes < 1024) return `${safeBytes} B`;
    if (safeBytes < 1024 * 1024) return `${(safeBytes / 1024).toFixed(1)} KB`;
    return `${(safeBytes / 1024 / 1024).toFixed(1)} MB`;
};

export function MyFilesPanel({ initialQuery = '' }: { initialQuery?: string } = {}) {
    const theme = useResolvedTheme();
    const [files, setFiles] = useState<PersonalFile[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [preview, setPreview] = useState<{ id: string; name: string; text?: string; error?: string } | null>(null);
    const [removing, setRemoving] = useState<PersonalFile | null>(null);
    const [deleteBusy, setDeleteBusy] = useState(false);
    const [deleteError, setDeleteError] = useState('');
    const [reindexing, setReindexing] = useState<string | null>(null);
    async function openPreview(file: PersonalFile) {
        setPreview({ id: file.id, name: file.fileName });
        try {
            const result = await window.electronAPI.personalFilesPreview(file.id);
            setPreview(current => current?.id === file.id ? { ...current, text: result.text, error: result.success ? undefined : result.error ?? 'Could not load preview.' } : current);
        } catch { setPreview(current => current?.id === file.id ? { ...current, error: 'Could not load preview.' } : current); }
    }
    async function retry(file: PersonalFile) {
        if (reindexing) return;
        setReindexing(file.id);
        setError('');
        try {
            const result = await window.electronAPI.personalFilesReindex(file.id);
            if (!result.success) throw new Error(result.error ?? 'Could not reindex the file.');
        } catch (error) { setError(error instanceof Error ? error.message : 'Could not reindex the file.'); }
        finally { setReindexing(null); }
    }
    const [query, setQuery] = useState(initialQuery);
    const [category, setCategory] = useState<PersonalFileType | ''>('');
    const [search, setSearch] = useState<{ query: string; files: Map<string, string>; error?: string }>();
    const [searchRetry, setSearchRetry] = useState(0);
    const needle = query.trim();
    useEffect(() => { setQuery(initialQuery); setCategory(''); }, [initialQuery]);
    useEffect(() => {
        if (!needle || loading) return;
        let current = true;
        const timer = window.setTimeout(async () => {
            try {
                const result = await window.electronAPI.personalFilesSearch?.(needle, false);
                if (!result?.success) throw new Error(result?.error || 'Could not search file contents.');
                const excerpts = new Map<string, string>();
                for (const hit of result.results ?? []) {
                    if (excerpts.has(hit.fileId)) continue;
                    const start = Math.max(0, hit.text.toLowerCase().indexOf(needle.toLowerCase()) - 35);
                    excerpts.set(hit.fileId, hit.text.slice(start, start + 150));
                }
                if (current) setSearch({ query: needle, files: excerpts });
            } catch (error) {
                if (current) setSearch({ query: needle, files: new Map(), error: error instanceof Error ? error.message : 'Could not search file contents.' });
            }
        }, 160);
        return () => { current = false; window.clearTimeout(timer); };
    }, [needle, loading, searchRetry]);
    const match = search?.query === needle ? search : undefined;
    const visible = files.filter(file => (!category || file.fileType === category)
        && (file.fileName.toLowerCase().includes(needle.toLowerCase()) || match?.files.has(file.id)));

    const refresh = useCallback(async () => {
        setLoading(true);
        try {
            const result = await window.electronAPI?.personalFilesList?.();
            if (result?.success) {
                setFiles((result.files ?? []).map((file: any) => ({
                    ...file,
                    sizeBytes: normalizeSizeBytes(file?.sizeBytes ?? file?.size_bytes),
                    chunkCount: Number.isFinite(Number(file?.chunkCount ?? file?.chunk_count)) ? Number(file?.chunkCount ?? file?.chunk_count) : 0,
                    fileType: (file?.fileType ?? file?.file_type ?? 'general') as PersonalFileType,
                    // Canonical status is authoritative. A legacy 'done' value is
                    // not sufficient evidence for vector readiness. Until the
                    // canonical status is present, render the file as indexing.
                    indexStatus: file?.ragIndexStatus
                        ? legacyStatusForRag(file.ragIndexStatus as RagIndexStatus)
                        : 'indexing',
                    ragIndexStatus: file?.ragIndexStatus as RagIndexStatus | undefined,
                })));
            } else setError(result?.error ?? 'Could not load My Files.');
        } catch (e: any) {
            setError(e?.message ?? 'Could not load My Files.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    useEffect(() => {
        const unsubscribe = window.electronAPI?.onRagIndexStatus?.((snapshot: RagIndexStatusSnapshot) => {
            if (snapshot?.sourceType !== 'personal' || !snapshot.documentId) return;
            setFiles((prev) => prev.map((file) => file.id === snapshot.documentId
                ? {
                    ...file,
                    ragIndexStatus: snapshot.status,
                    indexStatus: legacyStatusForRag(snapshot.status),
                    chunkCount: snapshot.chunkCount ?? file.chunkCount,
                }
                : file));
        });
        return () => { unsubscribe?.(); };
    }, []);

    const addFile = async () => {
        setBusy(true);
        setError('');
        try {
            const result = await window.electronAPI?.personalFilesPickAndIngest?.();
            if (result?.cancelled) return;
            if (!result?.success) {
                setError(result?.error ?? 'File indexing failed.');
                return;
            }
            await refresh();
        } catch (e: any) {
            setError(e?.message ?? 'File indexing failed.');
        } finally {
            setBusy(false);
        }
    };

    const changeFileType = async (file: PersonalFile, fileType: PersonalFileType) => {
        const previous = files;
        setFiles((prev) => prev.map((f) => (f.id === file.id ? { ...f, fileType } : f)));
        try {
            const result = await window.electronAPI?.personalFilesSetFileType?.(file.id, fileType);
            if (!result?.success) {
                setFiles(previous);
                setError(result?.error ?? 'Could not update file type.');
            }
        } catch (e: any) {
            setFiles(previous);
            setError(e?.message ?? 'Could not update file type.');
        }
    };

    const removeFile = async (file: PersonalFile) => {
        if (deleteBusy) return;
        setDeleteBusy(true);
        setDeleteError('');
        try {
            const result = await window.electronAPI?.personalFilesDelete?.(file.id);
            if (!result?.success) {
                setDeleteError(result?.error ?? 'Could not delete file.');
                return;
            }
            setFiles(prev => prev.filter(f => f.id !== file.id));
            setRemoving(null);
        } catch (error) {
            setDeleteError(error instanceof Error ? error.message : 'Could not delete file.');
        } finally { setDeleteBusy(false); }
    };

    return (
        <section className="sp-library" style={{ padding: 20, color: theme === 'light' ? '#111827' : '#f5f5f7' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                <div>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 650 }}>Knowledge library</h3>
                    <p style={{ margin: '5px 0 0', fontSize: 12, opacity: 0.62 }}>
                        Upload documents once. I can retrieve relevant facts from them in later answers.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => void refresh()}
                    disabled={loading}
                    title="Refresh"
                    style={{ background: 'transparent', border: 0, cursor: 'pointer', opacity: 0.7 }}
                >
                    <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                </button>
            </div>

            <div style={{
                display: 'flex', alignItems: 'center', gap: 8, margin: '14px 0',
                padding: '10px 12px', borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.025)',
                fontSize: 11, opacity: 0.72,
            }}>
                <Database size={13} />
                Stored locally in the app database. The full file is not sent to the model on every question.
            </div>

            <button
                type="button"
                onClick={() => void addFile()}
                disabled={busy}
                style={{
                    display: 'inline-flex', alignItems: 'center', gap: 7,
                    padding: '8px 13px', borderRadius: 9,
                    border: '1px solid rgba(255,255,255,0.12)',
                    background: 'rgba(255,255,255,0.06)',
                    color: 'inherit', cursor: busy ? 'not-allowed' : 'pointer',
                    opacity: busy ? 0.5 : 1,
                }}
            >
                {busy ? <RefreshCw size={13} className="animate-spin" /> : <Paperclip size={13} />}
                {busy ? 'Reading & indexing…' : 'Add file'}
            </button>

            {error && (
                <div style={{
                    marginTop: 12, padding: '8px 10px', borderRadius: 8,
                    color: '#ef4444', background: 'rgba(239,68,68,0.08)',
                    fontSize: 11,
                }}>
                    {error}
                </div>
            )}

            <label className="sp-input-with-icon sp-library-search"><Search size={16} />
                <input aria-label="Search documents" maxLength={200} placeholder="Search names and contents…" value={query} onChange={event => setQuery(event.target.value)} />
            </label>
            <div className="sp-segments" role="group" aria-label="Document category">
                {([['', 'All files'], ['project', 'Projects'], ['resume', 'Resume'], ['job_description', 'Job descriptions'], ['general', 'General']] as const)
                    .map(([id, title]) => <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)}>{title}</button>)}
            </div>
            <div style={{ marginTop: 16, display: 'grid', gap: 7 }}>
                {visible.map(file => {
                    const badge = file.pageCount && file.extractedPageCount !== undefined && file.extractedPageCount < file.pageCount && file.ragIndexStatus === 'READY'
                        ? {label:'PARTIALLY EXTRACTED', color:'#d97706'} : file.ragIndexStatus
                        ? RAG_STATUS_BADGES[file.ragIndexStatus]
                        : STATUS_BADGES[file.indexStatus] ?? STATUS_BADGES.indexing;
                    return (
                    <div
                        key={file.id}
                        className="sp-library-row"
                        style={{
                            display: 'grid', gridTemplateColumns: '20px minmax(80px,1fr) auto auto auto',
                            alignItems: 'center', gap: 8,
                            padding: '9px 10px', borderRadius: 9,
                            border: '1px solid rgba(255,255,255,0.08)',
                            background: 'rgba(255,255,255,0.025)',
                        }}
                    >
                        <FileText size={14} style={{ opacity: 0.65 }} />
                        <div style={{ minWidth: 0 }}>
                            <button type="button" className="sp-file-name" onClick={() => void openPreview(file)}><SearchMatch text={file.fileName} query={needle} /></button>
                            {match?.files.get(file.id) && <p className="sp-document-excerpt"><SearchMatch text={match.files.get(file.id) || ''} query={needle} /></p>}
                            <div style={{ fontSize: 10, opacity: 0.75, marginTop: 2 }}>
                                {formatBytes(file.sizeBytes)} · {file.chunkCount} indexed chunks
                                {file.ragIndexStatus && file.ragIndexStatus !== 'NOT_INDEXED' && file.ragIndexStatus !== 'FAILED' && (
                                    <> · {file.ragIndexStatus === 'READY' ? file.chunkCount : '…'} embedded</>
                                )}
                            </div>
                        </div>
                        <select
                            value={file.fileType}
                            onChange={(e) => void changeFileType(file, e.target.value as PersonalFileType)}
                            title="Tag this file so relevant answers (résumé/JD questions) can prioritize it"
                            style={{
                                fontSize: 10, padding: '3px 6px', borderRadius: 6,
                                background: 'rgba(255,255,255,0.05)', color: 'inherit',
                                border: '1px solid rgba(255,255,255,0.1)', cursor: 'pointer',
                            }}
                        >
                            {(Object.keys(FILE_TYPE_LABELS) as PersonalFileType[]).map((type) => (
                                <option key={type} value={type}>{FILE_TYPE_LABELS[type]}</option>
                            ))}
                        </select>
                        <span style={{ fontSize: 9, color: badge.color, fontWeight: 700, whiteSpace: 'nowrap' }}>{badge.label}</span>
                        <div className="flex items-center gap-2">
                        {['FAILED','NOT_INDEXED','OCR_REQUIRED'].includes(file.ragIndexStatus ?? '') && <button type="button"
                            onClick={() => void retry(file)} disabled={!!reindexing} className="text-xs">{reindexing === file.id ? 'Indexing…' : 'Retry'}</button>}
                        <button
                            type="button"
                            onClick={() => { setDeleteError(''); setRemoving(file); }}
                            title="Remove file"
                            style={{ background: 'transparent', border: 0, cursor: 'pointer', opacity: 0.55 }}
                        >
                            <Trash2 size={13} />
                        </button></div>
                    </div>
                    );
                })}

                {!loading && visible.length === 0 && (
                    <div style={{ padding: '28px 16px', textAlign: 'center', opacity: 0.45, fontSize: 12 }}>
                        {needle && !match ? 'Searching file contents…' : files.length ? 'No files match your search.' : 'No files yet. Add your resume, project documents or other reference material.'}
                    </div>
                )}
            </div>
            {match?.error && <p role="alert">{match.error} <button type="button" onClick={() => {
                setSearch(undefined); setSearchRetry(value => value + 1);
            }}>Retry</button></p>}
            <Dialog.Root open={!!removing} onOpenChange={open => { if (!open && !deleteBusy) setRemoving(null); }}>
                <Dialog.Overlay className="sp-dialog-overlay" />
                <Dialog.Content className="sp-dialog sp-confirm">
                    <Dialog.Title>Remove file?</Dialog.Title>
                    <Dialog.Description>{removing?.fileName} will be removed from My Files.</Dialog.Description>
                    {deleteError && <p role="alert">{deleteError}</p>}
                    <div><Dialog.Close className="sp-secondary" disabled={deleteBusy}>Cancel</Dialog.Close>
                        <button className="sp-secondary sp-danger" disabled={deleteBusy}
                            onClick={() => { if (removing) void removeFile(removing); }}>{deleteBusy ? 'Removing…' : 'Remove file'}</button>
                    </div>
                </Dialog.Content>
            </Dialog.Root>
            <Dialog.Root open={!!preview} onOpenChange={open => { if (!open) setPreview(null); }}>
                <Dialog.Overlay className="sp-dialog-overlay" />
                <Dialog.Content className="sp-dialog sp-file-preview">
                    <div className="sp-section-heading"><Dialog.Title>{preview?.name}</Dialog.Title><Dialog.Close className="sp-secondary">Close</Dialog.Close></div>
                    <Dialog.Description>Extracted text from the beginning of this file.</Dialog.Description>
                    {preview?.error ? <p role="alert">{preview.error}</p> : preview?.text === undefined ? <p role="status">Loading preview…</p>
                        : <pre>{preview.text || 'No extracted text is available yet.'}</pre>}
                </Dialog.Content>
            </Dialog.Root>
        </section>
    );
}
