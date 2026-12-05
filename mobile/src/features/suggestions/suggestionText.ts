// Wording and poll drafts for the budget suggestions. Keep this file free of imports: tests load it in Node.

export type SuggestionCategory = 'stay' | 'activity' | 'food';
export type CategoryTab = SuggestionCategory | 'all';

export type Suggestion = {
  id: string;
  title: string;
  category: SuggestionCategory;
  price_estimate_ron: number;
  price_note: string;
  description: string;
  place_name: string | null;
  confidence: number;
};

export type SuggestionsResponse = {
  ready: boolean;
  budgets_set: number;
  members: number;
  range_label: string | null;
  generated_by: 'llm' | 'curated' | 'none';
  suggestions: Suggestion[];
};

export const MIN_BUDGETS = 3;
export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTIONS = 4;

export const TABS: { key: CategoryTab; label: string }[] = [
  { key: 'all', label: 'Toate' },
  { key: 'stay', label: 'Cazare' },
  { key: 'activity', label: 'Activități' },
  { key: 'food', label: 'Mâncare' },
];

export const PRIVACY_LINE = 'Am ținut cont de bugetul tuturor, fără să aflăm cât are fiecare.';

/** 1250 → "1.250" (Romanian thousands dot; done by hand so Hermes and Node agree). */
export function groupThousands(amount: number): string {
  return String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** "~450 lei/persoană". */
export function priceLabel(amount: number): string {
  return `~${groupThousands(amount)} lei/persoană`;
}

export function notReadyText(budgetsSet: number, members: number): string {
  return `Apar după ce cel puțin ${MIN_BUDGETS} oameni își setează bugetul (${budgetsSet}/${members} până acum).`;
}

/** Adds or removes an id; never more than MAX_POLL_OPTIONS. */
export function toggleSelection(selected: string[], id: string): string[] {
  if (selected.includes(id)) return selected.filter(other => other !== id);
  return selected.length >= MAX_POLL_OPTIONS ? selected : [...selected, id];
}

export function canMakePoll(count: number): boolean {
  return count >= MIN_POLL_OPTIONS && count <= MAX_POLL_OPTIONS;
}

const QUESTIONS: Record<SuggestionCategory, { question: string; kind: 'stay' | 'activity' | 'other' }> = {
  stay: { question: 'Unde ne cazăm?', kind: 'stay' },
  activity: { question: 'Ce facem?', kind: 'activity' },
  food: { question: 'Unde mâncăm?', kind: 'other' },
};

export type PollDraft = {
  question: string;
  kind: 'stay' | 'activity' | 'other';
  is_anonymous: boolean;
  deadline: string;
  options: { label: string; price_estimate: number }[];
};

/** The body of POST /trips/{id}/polls for the chosen suggestions: anonymous from 3 members, closes in a day. */
export function pollDraft(chosen: Suggestion[], memberCount: number, now: Date): PollDraft {
  const categories = new Set(chosen.map(suggestion => suggestion.category));
  const first = chosen[0]?.category;
  const { question, kind } =
    categories.size === 1 && first ? QUESTIONS[first] : { question: 'Ce alegem?', kind: 'other' as const };
  return {
    question,
    kind,
    is_anonymous: memberCount >= MIN_BUDGETS,
    deadline: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    options: chosen.map(suggestion => ({
      label: suggestion.title.slice(0, 120),
      price_estimate: suggestion.price_estimate_ron,
    })),
  };
}

