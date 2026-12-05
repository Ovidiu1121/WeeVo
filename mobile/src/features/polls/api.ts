import { api, registerErrorMessages } from '../../api';
import type { PollKind, PollStatus } from './rules';

// Shapes of the polls API (brief §9). Null votes/voters = hidden by the server (brief §8).
export type PollOption = {
  id: number;
  label: string;
  price_estimate: number | null;
  feed_item_id: number | null;
  votes: number | null;
  voters: string[] | null;
};

export type Poll = {
  id: number;
  trip_id: number;
  question: string;
  kind: PollKind;
  is_anonymous: boolean;
  deadline: string;
  status: PollStatus;
  created_by_name: string;
  created_at: string;
  closed_at: string | null;
  members: number;
  voted_count: number;
  not_voted_count: number;
  my_option_id: number | null;
  winning_option_id: number | null;
  reminders_sent: number;
  options: PollOption[];
};

export type NewOption = { label: string; price_estimate?: number | null; feed_item_id?: number | null };
export type NewPoll = {
  question: string;
  kind: PollKind;
  is_anonymous: boolean;
  /** ISO 8601 with a time zone, 1 minute to 30 days ahead. */
  deadline: string;
  options: NewOption[];
};

export const pollEndpoints = {
  list: (tripId: number) => api<Poll[]>(`/trips/${tripId}/polls`),
  get: (pollId: number) => api<Poll>(`/polls/${pollId}`),
  create: (tripId: number, body: NewPoll) => api<Poll>(`/trips/${tripId}/polls`, { method: 'POST', body }),
  vote: (pollId: number, optionId: number) =>
    api<Poll>(`/polls/${pollId}/vote`, { method: 'POST', body: { option_id: optionId } }),
  addOption: (pollId: number, option: NewOption) =>
    api<Poll>(`/polls/${pollId}/options`, { method: 'POST', body: option }),
};

registerErrorMessages({
  poll_not_found: "That poll doesn't exist or you're not part of the trip.",
  poll_closed: 'The poll has closed. You can no longer vote or add options.',
  option_not_in_poll: 'The chosen option is no longer part of the poll. Reload the page.',
  anonymous_needs_3_members: 'An anonymous poll needs at least 3 members on the trip.',
  feed_item_not_found: 'That clip is no longer in the trip feed.',
  duplicate_option: 'The options must be different.',
  too_many_options: 'The poll already has the maximum number of options.',
  deadline_too_soon: 'The deadline must be at least a minute away.',
  deadline_too_far: 'The deadline can be at most 30 days away.',
});
