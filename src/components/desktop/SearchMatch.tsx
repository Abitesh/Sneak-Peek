export function SearchMatch({ text, query }: { text: string; query: string }) {
    const needle = query.trim();
    if (!needle) return text;
    const exact = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
    const pieces = [];
    let cursor = 0;
    for (const match of text.matchAll(exact)) {
        pieces.push(text.slice(cursor, match.index), <mark key={match.index}>{match[0]}</mark>);
        cursor = match.index + match[0].length;
    }
    return <>{pieces}{text.slice(cursor)}</>;
}
