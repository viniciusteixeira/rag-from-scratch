const DEFAULT_MAX_TURNS = Number(process.env.MAX_HISTORY_TURNS || 6);
const DEFAULT_MAX_SESSIONS = Number(process.env.MAX_SESSIONS || 1000);

/**
 * Conversational memory, keyed by session id.
 *
 * It only stores what the user and the assistant said. It is never used as a
 * retrieval source: facts always come from the retrieved documents.
 */
class ConversationMemory {
  constructor({ maxTurns = DEFAULT_MAX_TURNS, maxSessions = DEFAULT_MAX_SESSIONS } = {}) {
    this.maxTurns = maxTurns;
    this.maxSessions = maxSessions;
    // Map keeps insertion order, so the first key is the least recently used session.
    this.sessions = new Map();
  }

  getHistory(sessionId) {
    const session = this.sessions.get(sessionId);
    return session ? session.messages.map(message => ({ ...message })) : [];
  }

  append(sessionId, role, content) {
    let session = this.sessions.get(sessionId);

    if (!session) {
      this.#evictIfNeeded();
      session = { messages: [] };
    }

    session.messages.push({ role, content });

    const maxMessages = this.maxTurns * 2;
    if (session.messages.length > maxMessages) {
      session.messages.splice(0, session.messages.length - maxMessages);
    }

    // Re-insert to mark the session as most recently used.
    this.sessions.delete(sessionId);
    this.sessions.set(sessionId, session);
  }

  appendTurn(sessionId, question, answer) {
    this.append(sessionId, "user", question);
    this.append(sessionId, "assistant", answer);
  }

  clear(sessionId) {
    this.sessions.delete(sessionId);
  }

  #evictIfNeeded() {
    while (this.sessions.size >= this.maxSessions) {
      const leastRecentlyUsed = this.sessions.keys().next().value;
      this.sessions.delete(leastRecentlyUsed);
    }
  }
}

module.exports = { ConversationMemory };
