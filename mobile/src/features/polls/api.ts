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
  poll_not_found: 'Votul nu există sau nu faci parte din excursie.',
  poll_closed: 'Votul s-a închis. Nu se mai poate vota și nici adăuga variante.',
  option_not_in_poll: 'Varianta aleasă nu mai face parte din vot. Reîncarcă pagina.',
  anonymous_needs_3_members: 'Votul anonim are nevoie de cel puțin 3 membri în excursie.',
  feed_item_not_found: 'Clipul nu mai e în feedul excursiei.',
  duplicate_option: 'Variantele trebuie să fie diferite.',
  too_many_options: 'Votul are deja numărul maxim de variante.',
  deadline_too_soon: 'Termenul trebuie să fie peste cel puțin un minut.',
  deadline_too_far: 'Termenul poate fi cel mult peste 30 de zile.',
});
