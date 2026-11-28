export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface SessionMemoryOptions {
  maxTurns: number;
  maxSessions: number;
}

/**
 * Conversational memory per session, bounded in two ways:
 * - maxTurns: only the last N question/answer pairs are kept;
 * - maxSessions: the least recently used session is evicted when the limit is reached.
 *
 * This memory is for context only. It is never used as a source of facts.
 */
export class SessionMemory {
  private readonly sessions = new Map<string, ChatMessage[]>();

  constructor(private readonly options: SessionMemoryOptions) {}

  getHistory(sessionId: string): ChatMessage[] {
    return (this.sessions.get(sessionId) ?? []).map(message => ({ ...message }));
  }

  appendTurn(sessionId: string, question: string, answer: string): void {
    const existing = this.sessions.get(sessionId);

    if (!existing && this.sessions.size >= this.options.maxSessions) {
      const leastRecentlyUsed = this.sessions.keys().next().value;
      if (leastRecentlyUsed !== undefined) this.sessions.delete(leastRecentlyUsed);
    }

    const messages = existing ?? [];
    messages.push({ role: "user", content: question }, { role: "assistant", content: answer });

    const maxMessages = this.options.maxTurns * 2;
    const trimmed = messages.length > maxMessages ? messages.slice(messages.length - maxMessages) : messages;

    // Delete and re-insert so the Map order reflects recent use.
    this.sessions.delete(sessionId);
    if (trimmed.length > 0) this.sessions.set(sessionId, trimmed);
  }

  get size(): number {
    return this.sessions.size;
  }
}
