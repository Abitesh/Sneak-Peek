// electron/personalKnowledge/person1Ipc.ts
//
// IPC registration helper. This deliberately accepts the existing `safeHandle`
// function from electron/ipcHandlers.ts instead of importing/replacing its
// implementation. That keeps Person 1 isolated and makes the integration a
// small, auditable change.

import { dialog } from 'electron';
import { requestLocalDocumentOcr } from '../services/DocumentOcrConsent';
import path from 'path';
import { getPersonalKnowledgeManager } from './index';
import { getProjectKnowledgeManager } from '../projects/ProjectKnowledgeManager';
import { observeCanonicalRagShadowIfEnabled } from '../rag/canonical/CanonicalRagShadowService';

type SafeHandle = (channel: string, handler: (...args: any[]) => any) => void;

const FILE_FILTERS = [
    { name: 'Documents', extensions: ['pdf', 'docx', 'txt', 'md', 'markdown', 'csv', 'json', 'xml', 'html', 'htm', 'tsv', 'log', 'toml'] },
    { name: 'Source code', extensions: ['js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'cpp', 'h', 'hpp', 'cs', 'go', 'rs', 'sql', 'sh', 'yaml', 'yml'] },
    { name: 'All supported files', extensions: [
        'pdf', 'docx', 'txt', 'md', 'markdown', 'csv', 'json', 'xml', 'html', 'htm', 'tsv', 'log', 'toml',
        'js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'cpp', 'h', 'hpp', 'cs', 'go', 'rs', 'sql', 'sh', 'yaml', 'yml',
    ] },
];

export function registerPerson1Ipc(safeHandle: SafeHandle): void {
    const errorMessage = (error: unknown, fallback: string): string =>
        error instanceof Error && error.message ? error.message : fallback;

    const managedRepositorySource=(id:string)=>getProjectKnowledgeManager().isManagedRepositorySource(id);
    const requireIndependentSource=(id:string)=>{if(managedRepositorySource(id))throw new Error('Manage imported repository files from Projects.');};

    safeHandle('personal-files:pick-and-ingest', async () => {
        try {
            const picked = await dialog.showOpenDialog({
                properties: ['openFile'],
                filters: FILE_FILTERS,
                title: 'Add a file to My Files',
            });

            if (picked.canceled || !picked.filePaths[0]) {
                return { cancelled: true };
            }

            const filePath = path.resolve(picked.filePaths[0]);
            const file = await getPersonalKnowledgeManager().ingestFile(filePath,'general',requestLocalDocumentOcr);
            return { success: true, file };
        } catch (error) {
            return { success: false, error: errorMessage(error, 'File indexing failed.') };
        }
    });

    safeHandle('personal-files:list', async () => {
        try {
            const managed=getProjectKnowledgeManager().managedRepositorySourceIds();
            return { success: true, files: getPersonalKnowledgeManager().listFiles().filter((file:{id:string})=>!managed.has(file.id)) };
        } catch (error) {
            return { success: false, error: errorMessage(error, 'Could not load My Files.'), files: [] };
        }
    });

    safeHandle('personal-files:preview', async (_event: unknown, fileId: unknown) => {
        if (typeof fileId !== 'string' || !fileId.trim() || fileId.length > 200) return { success: false, error: 'Invalid file id.' };
        try {
            requireIndependentSource(fileId);
            const text = getPersonalKnowledgeManager().getStoredFilePreview(fileId);
            return text === null ? { success: false, error: 'File not found.' } : { success: true, text };
        } catch (error) {
            return { success: false, error: errorMessage(error, 'Could not open the file preview.') };
        }
    });

    safeHandle('personal-files:reindex', async (_event: unknown, fileId: unknown) => {
        if (typeof fileId !== 'string' || !fileId.trim() || fileId.length > 200) return { success: false, error: 'Invalid file id.' };
        try {
            requireIndependentSource(fileId);
            await getPersonalKnowledgeManager().reindexStoredFile(fileId);
            return { success: true };
        } catch (error) {
            return { success: false, error: errorMessage(error, 'Could not reindex the file.') };
        }
    });

    safeHandle('personal-files:set-file-type', async (_event: unknown, fileId: string, fileType: string) => {
        if (typeof fileId !== 'string' || !fileId.trim()) {
            return { success: false, error: 'Invalid file id.' };
        }
        try {
            requireIndependentSource(fileId);
            const file = getPersonalKnowledgeManager().setFileType(fileId, fileType);
            return { success: true, file };
        } catch (error) {
            return { success: false, error: errorMessage(error, 'Could not update file type.') };
        }
    });

    safeHandle('personal-files:delete', async (_event: unknown, fileId: string) => {
        if (typeof fileId !== 'string' || !fileId.trim()) {
            return { success: false, error: 'Invalid file id.' };
        }
        try {
            requireIndependentSource(fileId);
            const deleted = getPersonalKnowledgeManager().deleteFile(fileId,true);
            return deleted ? { success: true } : { success: false, error: 'File not found.' };
        } catch (error) {
            return { success: false, error: errorMessage(error, 'Could not delete file.') };
        }
    });

    safeHandle('personal-files:search', async (_event: unknown, query: string, observe = true) => {
        if (typeof query !== 'string') return { success: true, results: [] };
        try {
            const managed=getProjectKnowledgeManager().managedRepositorySourceIds();
            const independent=getPersonalKnowledgeManager().listFiles().filter((file:{id:string})=>!managed.has(file.id)).map((file:{id:string})=>file.id);
            const results = getPersonalKnowledgeManager().search(query,undefined,independent);
            if (observe !== false) void observeCanonicalRagShadowIfEnabled(query, {
                sourceTypes: ['personal'],
                sourceFilters: {
                    sourceIds: Array.from(new Set<string>((results ?? [])
                        .map((item: any) => String(item?.fileId ?? ''))
                        .filter((fileId: string) => Boolean(fileId)))),
                },
                legacyResultCount: results?.length ?? 0,
            });
            return { success: true, results };
        } catch (error) {
            return { success: false, error: errorMessage(error, 'Could not search My Files.'), results: [] };
        }
    });
}
