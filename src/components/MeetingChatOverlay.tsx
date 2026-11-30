import { ChatViewport, DesktopChatComposer } from './desktop/DesktopChatComposer';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useStreamBuffer } from '../hooks/useStreamBuffer';
import { X, Copy, Check } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { genMessageId } from '../utils/messageId';
import { mapLanguageForPrism, isBlockCode } from '../utils/prismLanguage';
import { registerPrismLanguages } from '../utils/registerPrismLanguages';
import sneakPeekIcon from './icon.png';
import { useResolvedTheme } from '../hooks/useResolvedTheme';
import { normalizeAnswerBullets, splitGistLineStreaming } from '../lib/displayMarkup';

import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import SyntaxHighlighter from 'react-syntax-highlighter/dist/esm/prism-light';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';

registerPrismLanguages();

// ============================================
// Types 
// ============================================

interface Message {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    isStreaming?: boolean;
}

interface MeetingContext {
    id?: string;  // Required for RAG queries
    title: string;
    summary?: string;
    keyPoints?: string[];
    actionItems?: string[];
    transcript?: Array<{ speaker: string; text: string; timestamp: number }>;
}

interface MeetingChatOverlayProps {
    isOpen: boolean;
    onClose: () => void;
    meetingContext: MeetingContext;
    initialQuery?: string;
    onNewQuery: (query: string) => void;
}

type ChatState = 'idle' | 'opening' | 'waiting_for_llm' | 'streaming_response' | 'error' | 'closing';

// ============================================
// Typing Indicator Component
// ============================================

const TypingIndicator: React.FC = () => {
    return (
        <div className="flex items-center gap-1 py-4">
            <div className="flex items-center gap-1">
                {[0, 1, 2].map((i) => (
                    <motion.div
                        key={i}
                        className="w-2 h-2 rounded-full bg-text-tertiary"
                        animate={{ opacity: [0.4, 1, 0.4] }}
                        transition={{
                            duration: 0.6,
                            repeat: Infinity,
                            delay: i * 0.15,
                            ease: "easeInOut"
                        }}
                    />
                ))}
            </div>
        </div>
    );
};

// ============================================
// Message Components
// ============================================

const UserMessage: React.FC<{ content: string }> = ({ content }) => (
    <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
        className="flex justify-end mb-6"
    >
        <div className="sp-user-bubble text-white px-5 py-3 rounded-2xl rounded-tr-md max-w-[70%] text-[15px] leading-relaxed">
            {content}
        </div>
    </motion.div>
);

const AssistantMessage: React.FC<{ content: string; isStreaming?: boolean }> = ({ content, isStreaming }) => {
    const [copied, setCopied] = useState(false);
    // Teleprompter gist: persisted answers can end with a [[GIST]] line —
    // split it into a bottom summary chip instead of showing the marker.
    const { body: gistBody, gist: gistLine } = splitGistLineStreaming(content);

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText([gistBody, gistLine].filter(Boolean).join('\n\n'));
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch (err) {
            console.error('Failed to copy:', err);
        }
    };

    return (
        <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.15 }}
            className="flex flex-col items-start mb-6"
        >
            <img src={sneakPeekIcon} className="sp-chat-avatar" alt="" />
            <div className="text-text-primary text-[15px] leading-relaxed max-w-[85%]">
                {/* Minimal Copy Button (no AI response header) */}
                {!isStreaming && content && (
                    <div className="flex justify-end mb-2 select-none w-full">
                        <button
                            onClick={handleCopy}
                            className="flex items-center gap-1.5 text-[11px] text-text-tertiary hover:text-text-secondary transition-colors"
                        >
                            {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                            {copied ? 'Copied' : 'Copy'}
                        </button>
                    </div>
                )}

                {/* Markdown Content with tight line height and spacing */}
                <div className="markdown-content">
                    <ReactMarkdown
                        remarkPlugins={[remarkGfm, remarkMath]}
                        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false, errorColor: '#cc0000' }]]}
                        components={{
                            table: ({ node, ...props }) => <div className="sp-chat-table"><table {...props} /></div>,
                            p: ({ node, ...props }: any) => <p className="mb-[6px] last:mb-0 leading-relaxed whitespace-pre-wrap text-[15px]" {...props} />,
                            a: ({ node, ...props }: any) => <a className="text-accent-primary hover:underline" {...props} />,
                            h1: ({ node, ...props }: any) => <h1 className="text-sm font-bold mt-2 mb-[4.5px] leading-relaxed uppercase tracking-wide" {...props} />,
                            h2: ({ node, ...props }: any) => <h2 className="text-xs font-bold mt-1.5 mb-[4.5px] leading-relaxed uppercase tracking-wide" {...props} />,
                            h3: ({ node, ...props }: any) => <h3 className="text-xs font-semibold mt-1.5 mb-[4.5px] leading-relaxed" {...props} />,
                            ul: ({ node, ...props }: any) => <ul className="list-disc pl-4 mt-[4.5px] mb-[4.5px] space-y-0 leading-relaxed text-[15px]" {...props} />,
                            ol: ({ node, ...props }: any) => <ol className="list-decimal pl-4 mt-[4.5px] mb-[4.5px] space-y-0 leading-relaxed text-[15px]" {...props} />,
                            li: ({ node, ...props }: any) => <li className="pl-1 mb-[4.5px] last:mb-0 leading-relaxed text-[15px]" {...props} />,
                            pre: ({ children }: any) => <div className="not-prose mb-3 mt-1.5">{children}</div>,
                            code: ({ node, className, children, ...props }: any) => {
                                const match = /language-([\w+#-]+)/.exec(className || '');
                                const isBlock = isBlockCode(className, String(children));
                                const lang = match ? match[1] : '';
                                const resolved = mapLanguageForPrism(lang, String(children));

                                return isBlock ? (
                                    <div className="my-2 rounded-xl overflow-hidden border border-white/[0.08] shadow-lg bg-zinc-800/60 backdrop-blur-md">
                                        <div className="bg-white/[0.04] px-3 py-1 border-b border-white/[0.08]">
                                            <span className="text-[9px] uppercase tracking-widest font-semibold text-white/40 font-mono">
                                                {resolved || 'CODE'}
                                            </span>
                                        </div>
                                        <div className="bg-transparent">
                                            <SyntaxHighlighter
                                                language={resolved}
                                                style={vscDarkPlus}
                                                customStyle={{
                                                    margin: 0,
                                                    borderRadius: 0,
                                                    fontSize: '12px',
                                                    lineHeight: '1.45',
                                                    background: 'transparent',
                                                    padding: '12px',
                                                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
                                                }}
                                                wrapLongLines={true}
                                                showLineNumbers={true}
                                                lineNumberStyle={{ minWidth: '2.5em', paddingRight: '1.2em', color: 'rgba(255,255,255,0.2)', textAlign: 'right', fontSize: '10px' }}
                                                {...props}
                                            >
                                                {String(children).replace(/\n$/, '')}
                                            </SyntaxHighlighter>
                                        </div>
                                    </div>
                                ) : (
                                    <code className="bg-bg-tertiary px-1.5 py-0.5 rounded text-[12px] font-mono text-text-primary border border-border-subtle whitespace-pre-wrap" {...props}>
                                        {children}
                                    </code>
                                );
                            },
                        }}
                    >
                        {isStreaming ? gistBody : normalizeAnswerBullets(gistBody)}
                    </ReactMarkdown>
                    {gistLine && <div className="overlay-gist-chip">{gistLine}</div>}
                </div>
            </div>
        </motion.div>
    );
};

// ============================================
// Main Component
// ============================================

const MeetingChatOverlay: React.FC<MeetingChatOverlayProps> = ({
    isOpen,
    onClose,
    meetingContext,
    initialQuery = '',
    // onNewQuery
}) => {
    const [answeringBinding,setAnsweringBinding]=useState('');
    const [expanded, setExpanded] = useState(false);
    const lastQuestion = useRef('');
    const activeAssistant = useRef<string | null>(null);
    const cancelling = useRef(false);
    const [messages, setMessages] = useState<Message[]>([]);
    const [query, setQuery] = useState('');
    const [chatState, setChatState] = useState<ChatState>('idle');
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const submitInFlightRef = useRef<symbol | null>(null);

    const chatWindowRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (isOpen) chatWindowRef.current?.querySelector('textarea')?.focus();
    }, [isOpen]);
    const streamBuffer = useStreamBuffer();
    // Match the modes manager's `--mm-bg` exactly so the expanded chat
    // card looks like the same dark grey surface.
    const isLightTheme = useResolvedTheme() === 'light';

    // Submit initial query when overlay opens
    useEffect(() => {
        if (isOpen && initialQuery && messages.length === 0) {
            setChatState('opening');
            const timer = setTimeout(() => {
                submitQuestion(initialQuery);
            }, 0);
            return () => clearTimeout(timer);
        }
    }, [isOpen, initialQuery]);

    // Listen for new queries from parent
    useEffect(() => {
        if (isOpen && initialQuery && messages.length > 0) {
            // This is a follow-up query
            submitQuestion(initialQuery);
        }
    }, [initialQuery]);

    // Reset state when overlay closes
    useEffect(() => {
        if (!isOpen) {
            setChatState('idle');
            setMessages([]);
            setErrorMessage(null);
            submitInFlightRef.current = null;
            void window.electronAPI?.ragCancelQuery?.({ meetingId: meetingContext.id, clearContext: true });
        }
    }, [isOpen, meetingContext.id]);

    // ESC key handler
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (!e.defaultPrevented && e.key === 'Escape' && isOpen) {
                handleClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen]);

    // Click outside handler
    const handleBackdropClick = useCallback((e: React.MouseEvent) => {
        if (e.target === e.currentTarget) {
            handleClose();
        }
    }, []);

    const handleClose = useCallback(() => {
        submitInFlightRef.current = null;
        void window.electronAPI?.ragCancelQuery?.({ meetingId: meetingContext.id, clearContext: true });
        onClose();
    }, [meetingContext.id, onClose]);

    // Submit question using RAG streaming
    const submitQuestion = useCallback(async (question: string, repeat = false) => {
        if (!question.trim() || cancelling.current || submitInFlightRef.current || chatState === 'waiting_for_llm' || chatState === 'streaming_response') return;
        lastQuestion.current = question;
        const request = Symbol();
        submitInFlightRef.current = request;
        const isCurrent = () => submitInFlightRef.current === request;

        const userMessage: Message = {
            id: genMessageId(),
            role: 'user',
            content: question
        };
        if (!repeat) setMessages(prev => [...prev, userMessage]);
        setChatState('waiting_for_llm');
        setErrorMessage(null);

        const assistantMessageId = genMessageId();
        activeAssistant.current = assistantMessageId;

        // Track active listener cleanups so the finally block can always
        // remove them — even if the IPC done/error events never arrive.
        // Without this, a hung stream leaves `chatState` stuck at
        // 'waiting_for_llm' / 'streaming_response' and the guard at the
        // top of submitQuestion silently drops every subsequent message
        // (no user-message push, no response).
        let activeCleanups: Array<() => void> = [];

        try {
            if (!isCurrent()) return;

            // Create assistant message placeholder
            setMessages(prev => [...prev, {
                id: assistantMessageId,
                role: 'assistant',
                content: '',
                isStreaming: true
            }]);

            // Set up RAG streaming listeners (RAF-batched to avoid per-token re-renders)
            streamBuffer.reset();
            // F-122: see GlobalChatOverlay — the rag:stream-* channels are shared
            // by three scopes and main tags every payload, but no consumer read
            // the tag. Accept only this meeting's stream.
            const isThisMeeting = (d: any) =>
                isCurrent() && d?.global !== true && d?.live !== true
                && d?.meetingId === meetingContext.id;
            const tokenCleanup = window.electronAPI?.onRAGStreamChunk((data: { chunk: string }) => {
                if (!isThisMeeting(data)) return;
                setChatState('streaming_response');
                streamBuffer.appendToken(data.chunk, (content) => {
                    setMessages(prev => prev.map(msg =>
                        msg.id === assistantMessageId
                            ? { ...msg, content }
                            : msg
                    ));
                });
            });

            const doneCleanup = window.electronAPI?.onRAGStreamComplete((data?: any) => {
                if (!isThisMeeting(data)) return;
                if(data?.answeringModel)setAnsweringBinding(`${data.answeringProvider??''} · ${data.answeringModel}`);
                // Final commit — flush any remaining buffered content
                const finalContent = data?.answer?.trim() || streamBuffer.getBufferedContent().trim() || 'No answer was returned. Check your selected model and try again.';
                setMessages(prev => prev.map(msg =>
                    msg.id === assistantMessageId
                        ? { ...msg, content: finalContent, isStreaming: false }
                        : msg
                ));
                setChatState('idle');
                streamBuffer.reset();
                tokenCleanup?.();
                doneCleanup?.();
                errorCleanup?.();
            });

            const errorCleanup = window.electronAPI?.onRAGStreamError((data: { error: string }) => {
                if (!isThisMeeting(data)) return;   // F-122
                console.error('[MeetingChat] RAG stream error:', data.error);
                setMessages(prev => prev.filter(msg => msg.id !== assistantMessageId));
                setErrorMessage(data.error || 'Could not get a response. Check your selected model.');
                setChatState('error');
                streamBuffer.reset();
                tokenCleanup?.();
                doneCleanup?.();
                errorCleanup?.();
            });

            if (tokenCleanup) activeCleanups.push(tokenCleanup);
            if (doneCleanup) activeCleanups.push(doneCleanup);
            if (errorCleanup) activeCleanups.push(errorCleanup);

            const meetingId = meetingContext.id;
            if (!meetingId) {
                setMessages(prev => prev.filter(msg => msg.id !== assistantMessageId));
                setErrorMessage('This meeting is unavailable for chat.');
                setChatState('error');
                return;
            }
            const result = await window.electronAPI?.ragQueryMeeting(meetingId, question);
            // Invoke and stream events can settle in either order. The same
            // completed canonical answer is a request-owned terminal fallback.
            if (isCurrent() && result?.success && result.answer?.trim()) {
                setMessages(prev => prev.map(msg => msg.id === assistantMessageId
                    ? {...msg, content: result.answer!, isStreaming: false} : msg));
                setChatState('idle');
            }
            if (isCurrent() && (!result?.success || result.fallback)) {
                setMessages(prev => prev.filter(msg => msg.id !== assistantMessageId));
                setErrorMessage(result?.error || 'Could not get a response. Check your selected model.');
                setChatState('error');
            }
        } catch (error) {
            if (!isCurrent()) return;
            console.error('[MeetingChat] Error:', error);
            setMessages(prev => prev.filter(msg => msg.id !== assistantMessageId));
            setErrorMessage("Something went wrong. Please try again.");
            setChatState('error');
        } finally {
            // Always remove listeners and reset chatState — even if the
            // IPC done/error callbacks never fired. Without this, a single
            // hung stream leaves chatState stuck and silently drops every
            // subsequent submitQuestion (no user-message push, no response).
            activeCleanups.forEach(fn => fn());
            activeCleanups = [];
            // Preserve an explicit 'error' state if one was set; otherwise
            // fall back to 'idle' so the next submit can proceed.
            if (isCurrent()) {
                setChatState(prev => (prev === 'error' ? prev : 'idle'));
                streamBuffer.reset();
                submitInFlightRef.current = null;
            }
        }
    }, [chatState, meetingContext.id, streamBuffer]);

    const busy = chatState === 'waiting_for_llm' || chatState === 'streaming_response';
    async function stop() {
        if (!submitInFlightRef.current || cancelling.current) return;
        cancelling.current = true;
        const owned = activeAssistant.current;
        submitInFlightRef.current = null;
        setMessages(items => items.flatMap(item => item.id !== owned ? [item] : item.content ? [{ ...item, isStreaming: false }] : []));
        setErrorMessage(null);
        try {
            await window.electronAPI?.ragCancelQuery?.({ meetingId: meetingContext.id });
        } catch {
            setErrorMessage('The cancellation could not be confirmed.');
        } finally {
            cancelling.current = false;
            setChatState(current => current === 'error' ? current : 'idle');
        }
    }

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    key="meeting-chat-modal"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    className="sp-desktop-chat absolute inset-0 z-40 flex flex-col justify-center px-4"
                    onClick={handleBackdropClick}
                >
                    {/* Backdrop with blur */}
                    <motion.div
                        className="pointer-events-none absolute inset-0 bg-[#060e20]/75"
                    />

                    {/* Chat Window - extends to bottom, leaves room for input */}
                    <motion.div
                        ref={chatWindowRef}
                        initial={{ opacity: 0, scale: .96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: .98, transition: { duration: .12 } }}
                        transition={{ duration: .18 }}
                        data-expanded={expanded || undefined}
                        className="sp-desktop-chat-panel relative mx-auto w-full border border-border-subtle shadow-2xl overflow-hidden flex flex-col"
                        role="dialog" aria-modal="true" aria-label="Search this meeting"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Header with close button */}
                        <div className="flex items-center justify-between px-4 py-3 border-b border-border-subtle shrink-0">
                            <div className="flex items-center gap-2 text-text-tertiary">
                                <img src={sneakPeekIcon} className="w-3.5 h-3.5 opacity-50" alt="logo" />
                                <span className="text-[13px] font-medium">Search this meeting</span>
                            </div>
                            <div className="sp-chat-header-actions">
                            <button type="button" className="sp-secondary" aria-pressed={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Restore size' : 'Expand'}</button>
                            <button
                                onClick={handleClose} aria-label="Close chat"
                                className="p-2 transition-colors group"
                            >
                                <X size={16} className="text-text-tertiary group-hover:text-red-500 group-hover:drop-shadow-[0_0_8px_rgba(239,68,68,0.5)] transition-all duration-300" />
                            </button>
                            </div>
                        </div>

                        <ChatViewport>
                            {messages.map(msg => msg.role === 'user'
                                ? <UserMessage key={msg.id} content={msg.content} />
                                : <AssistantMessage key={msg.id} content={msg.content} isStreaming={msg.isStreaming} />)}
                            {chatState === 'waiting_for_llm' && <TypingIndicator />}
                            {errorMessage && <div className="sp-chat-error" role="alert">
                                <p>{errorMessage}</p>
                                {lastQuestion.current && <button type="button" className="sp-secondary" disabled={busy}
                                    onClick={() => void submitQuestion(lastQuestion.current, true)}>Retry</button>}
                                <small>Use the model selector below to switch providers before retrying.</small>
                            </div>}
                            {!busy && !errorMessage && messages.at(-1)?.role === 'assistant' && <button type="button" className="sp-secondary"
                                onClick={() => void submitQuestion(lastQuestion.current, true)}>Regenerate</button>}
                        </ChatViewport>
                        <DesktopChatComposer label="Ask about this meeting" value={query} change={setQuery} busy={busy} model={answeringBinding}
                            send={() => { if (!submitInFlightRef.current) { void submitQuestion(query); setQuery(''); } }} stop={() => void stop()} />
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default MeetingChatOverlay;
