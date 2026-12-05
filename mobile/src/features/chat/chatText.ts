// Chat list helpers. Keep this file free of imports: tests load it in Node.

/** One message of GET/POST /trips/{id}/messages and of the live `message_created` event. */
export type ChatMessage = {
  id: number;
  trip_id: number;
  user: { id: number; name: string };
  text: string;
  created_at: string;
};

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
  const user = message.user as Partial<ChatMessage['user']> | undefined;
  if (
    typeof message.id !== 'number' ||
    typeof message.trip_id !== 'number' ||
    typeof message.text !== 'string' ||
    typeof message.created_at !== 'string' ||
    typeof user?.id !== 'number' ||
    typeof user.name !== 'string'
  ) {
    return null;
  }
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
    const mine = message.user.id === myId;
    return { message, mine, newDay, showName: !mine && (newDay !== null || previous?.user.id !== message.user.id) };
  });
}

/** Last-message line of the trip screen card: "You: …" or "Ana: …", shortened to one line. */
export function previewText(message: ChatMessage, myId: number, max = 80): string {
  const who = message.user.id === myId ? 'You' : message.user.name;
  const text = message.text.replace(/\s+/g, ' ').trim();
  const short = text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
  return `${who}: ${short}`;
}
