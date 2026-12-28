import type { SourceItem } from '../types/messages';

export interface ChatLocation {
    name: string;
    lat: number;
    lng: number;
    desc?: string;
}

export interface ChatMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    timestamp?: Date;
    isComplete?: boolean;
    locations?: ChatLocation[];
    sources?: SourceItem[];
    answerId?: string;
}

/** Allow only safe external web links (http/https) for RAG source citations. */
export function isSafeSourceUrl(url: string | undefined | null): boolean {
    if (typeof url !== 'string' || !url.trim()) return false;
    try {
        const parsed = new URL(url.trim());
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
        return false;
    }
}

/**
 * Filter valid source items without ever fabricating citations.
 * Returns [] for missing, malformed, or empty lists.
 */
export function filterValidSources(items: SourceItem[] | undefined | null): SourceItem[] {
    if (!Array.isArray(items) || items.length === 0) return [];
    return items.filter(
        (item) =>
            item !== null &&
            typeof item === 'object' &&
            typeof item.title === 'string' &&
            item.title.trim().length > 0
    );
}

/**
 * Attach validated knowledge sources to a specific assistant message.
 * Empty source lists leave messages unchanged.
 */
export function attachSourcesToMessages(
    messages: ChatMessage[],
    targetMessageId: string,
    answerId: string,
    items: SourceItem[]
): ChatMessage[] {
    const valid = filterValidSources(items);
    if (valid.length === 0) return messages;
    return messages.map((msg) =>
        msg.id === targetMessageId
            ? { ...msg, answerId, sources: valid }
            : msg
    );
}
