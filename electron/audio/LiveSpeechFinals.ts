type Channel = 'interviewer' | 'user';

const DUPLICATE_WINDOW_MS = 1500;
const DUPLICATE_HISTORY_LIMIT = 12;

export class LiveSpeechFinals {
    private readonly recent: Array<{ channel: Channel; speakerId?: string; text: string; at: number }> = [];

    admit(channel: Channel, text: string, at: number, speakerId?: string): boolean {
        const key = text.trim();
        if (!key) return false;
        if (this.recent.some(item => at - item.at >= 0 && at - item.at <= DUPLICATE_WINDOW_MS &&
            item.channel === channel && item.speakerId === speakerId && item.text === key)) return false;

        // Suppress a close, verbatim mic copy of substantial remote speech.
        // Keep short acknowledgements, paraphrases and differently labelled turns.
        if (channel === 'user' && key.split(/\s+/u).length >= 6 && this.recent.some(item =>
            item.channel === 'interviewer' && item.text === key && at - item.at >= 0 && at - item.at <= DUPLICATE_WINDOW_MS)) return false;

        this.recent.push({ channel, speakerId, text: key, at });
        if (this.recent.length > DUPLICATE_HISTORY_LIMIT) this.recent.shift();
        return true;
    }

    clear(): void {
        this.recent.length = 0;
    }
}
