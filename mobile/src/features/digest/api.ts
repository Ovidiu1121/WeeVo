import { api } from '../../api';
import type { TomorrowPlan } from './digestText';

export type Digest = {
  since: string;
  has_news: boolean;
  lines: string[];
  generated_by: 'llm' | 'rules';
  decisions: { poll_id: number; question: string; winner_label: string | null; closed_at: string }[];
  /** Open polls you haven't voted in yet. */
  open_polls: { poll_id: number; question: string; deadline: string }[];
  money: { owe: number; owed_to_you: number };
  counts: {
    new_messages: number;
    new_feed_items: number;
    new_itinerary_items: number;
    new_members: number;
    new_expenses: number;
  };
  tomorrow: TomorrowPlan | null;
};

// Not under ['trip', id]: the trip screen refetches that on every live event, and each digest may ask the LLM.
// The digest is read when the trip screen opens and after „Am înțeles".
export const digestKey = (tripId: number, userId: number) => ['digest', tripId, userId];

// For the demo: pretend today is another day (e.g. the day before the trip) to show „Mâine".
const DEMO_TODAY = process.env.EXPO_PUBLIC_DEMO_TODAY;

export const readDigest = (tripId: number) =>
  api<Digest>(`/trips/${tripId}/digest${DEMO_TODAY ? `?today=${encodeURIComponent(DEMO_TODAY)}` : ''}`);
export const markSeen = (tripId: number) => api<void>(`/trips/${tripId}/seen`, { method: 'POST' });
