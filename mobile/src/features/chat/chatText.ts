// Chat list helpers. Keep this file free of imports: tests load it in Node.

/** One message of GET/POST /trips/{id}/messages and of the live `message_created` event. */
export type ChatMessage = {
  id: number;
  trip_id: number;
  /** Null for the AI assistant's messages. */
  user: { id: number; name: string } | null;
  text: string;
  kind?: 'user' | 'assistant';
  /** The assistant's proposed poll (brief 16.2). */
  payload?: ProposalPayload | null;
  created_at: string;
};

export type ProposalPayload = {
  action: 'poll';
  question: string;
  options: string[];
  status: 'open' | 'accepted' | 'dismissed';
  poll_id: number | null;
};

/** True for the assistant's cards. */
export function isAssistant(message: ChatMessage): boolean {
  return message.kind === 'assistant' || message.user === null;
}

/** How many messages one page of GET /trips/{id}/messages returns. */
export const PAGE_SIZE = 50;

/** All the messages of the given lists, each once, oldest first (ids grow with time). */
export function mergeMessages(...lists: ChatMessage[][]): ChatMessage[] {
  const byId = new Map<number, ChatMessage>();
  for (const list of lists) for (const message of list) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/** A live event's message, when it has the expected shape. */
export function asMessage(value: unknown): ChatMessage | null {
  if (typeof value !== 'object' || value === null) return null;
  const message = value as Partial<ChatMessage>;
  const user = message.user;
  if (
    typeof message.id !== 'number' ||
    typeof message.trip_id !== 'number' ||
    typeof message.text !== 'string' ||
    typeof message.created_at !== 'string'
  ) {
    return null;
  }
  if (user === null) return message.kind === 'assistant' || message.kind === undefined ? (message as ChatMessage) : null;
  if (typeof user !== 'object' || user === undefined) return null;
  const person = user as Partial<{ id: number; name: string }>;
  if (typeof person.id !== 'number' || typeof person.name !== 'string') return null;
  return message as ChatMessage;
}

/** Local calendar day of a timestamp, "YYYY-MM-DD". */
export function localDay(timestamp: string): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Local time of a timestamp, "HH:MM". */
export function localClock(timestamp: string): string {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export type ChatRow = {
  message: ChatMessage;
  mine: boolean;
  /** The sender's name, above the first of a run of someone else's messages. */
  showName: boolean;
  /** "YYYY-MM-DD" when this message starts a new day (a separator goes above it). */
  newDay: string | null;
};

/** Rows of the chat, oldest first. */
export function chatRows(messages: ChatMessage[], myId: number): ChatRow[] {
  return messages.map((message, index) => {
    const previous = index > 0 ? messages[index - 1] : null;
    const day = localDay(message.created_at);
    const newDay = previous === null || localDay(previous.created_at) !== day ? day : null;
    const mine = message.user !== null && message.user.id === myId;
    const sender = message.user?.id ?? null;
    return { message, mine, newDay, showName: !mine && sender !== null && (newDay !== null || (previous?.user?.id ?? null) !== sender) };
  });
}

/** Last-message line of the trip screen card: "You: …" or "Ana: …", shortened to one line. */
export function previewText(message: ChatMessage, myId: number, max = 80): string {
  const who = message.user === null ? 'WeeVo AI' : message.user.id === myId ? 'You' : message.user.name;
  const text = message.text.replace(/\s+/g, ' ').trim();
  const short = text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
  return `${who}: ${short}`;
}
