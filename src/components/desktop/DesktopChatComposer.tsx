import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Square } from 'lucide-react';
import { MeetingModelSelector } from '../ui/MeetingModelSelector';

export function DesktopChatComposer({ label, value, change, send, stop, busy, model }: {
    label: string; value: string; change: (value: string) => void; send: () => void; stop: () => void; busy: boolean; model: string;
}) {
    return <form className="sp-chat-composer" onSubmit={event => { event.preventDefault(); if (!busy && value.trim()) send(); }}>
        <textarea rows={2} aria-label={label} placeholder={label + '…'} value={value} onChange={event => change(event.target.value)}
            onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    if (!busy && value.trim()) send();
                }
            }} />
        <div className="sp-chat-toolbar">
            <MeetingModelSelector />
            {model && <small title={model}>Last answer · {model}</small>}
            {busy ? <button className="sp-secondary" type="button" onClick={stop}><Square size={14} />Stop generating</button> :
                <button type="submit" className="sp-primary sp-icon-button" aria-label="Send question" disabled={!value.trim()}><ArrowUp size={17} /></button>}
        </div>
    </form>;
}

export function ChatViewport({ children }: { children: ReactNode }) {
    const scroller = useRef<HTMLDivElement>(null);
    const closeToBottom = useRef(true);
    const [away, setAway] = useState(false);
    useEffect(() => {
        const node = scroller.current;
        if (node && closeToBottom.current) node.scrollTop = node.scrollHeight;
    }, [children]);
    return <div className="sp-chat-viewport">
        <div ref={scroller} className="sp-chat-messages" onScroll={event => {
            const node = event.currentTarget;
            closeToBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 56;
            setAway(!closeToBottom.current);
        }}>{children}</div>
        {away && <button className="sp-secondary sp-chat-latest" type="button" onClick={() => {
            if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
        }}><ArrowDown size={14} /> Latest</button>}
    </div>;
}
