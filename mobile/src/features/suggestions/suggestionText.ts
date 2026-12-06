// Wording and poll drafts for the budget suggestions. Keep this file free of imports: tests load it in Node.

export type SuggestionCategory = 'stay' | 'activity' | 'food';
export type CategoryTab = SuggestionCategory | 'all';

export type Suggestion = {
  id: string;
  title: string;
  category: SuggestionCategory;
  price_estimate_ron: number | null;
  price_note: string | null;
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
  { key: 'all', label: 'All' },
  { key: 'stay', label: 'Stays' },
  { key: 'activity', label: 'Activities' },
  { key: 'food', label: 'Food' },
];

export const PRIVACY_LINE = "Based on everyone's budget, without us knowing what each person has.";

/** 1250 → "1,250" (thousands comma; done by hand so Hermes and Node agree). */
export function groupThousands(amount: number): string {
  return String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** "~450 RON / person". */
export function priceLabel(amount: number): string {
  return `~${groupThousands(amount)} RON / person`;
}

/** What a price note adds to "~450 RON / person": "estimate, per person, 3 nights" → "3 nights",
 * "estimate, ticket per person" → "ticket"; null when it says nothing more. */
export function priceDetail(note: string | null): string | null {
  if (!note) return null;
  const parts = note
    .split(',')
    .map(part => part.trim().replace(/\s*per person$/i, '').trim())
    .filter(part => part !== '' && !/^(an? )?(rough )?estimated?$/i.test(part));
  return parts.length > 0 ? parts.join(', ') : null;
}

const CATEGORY_NAMES: Record<SuggestionCategory, string> = { stay: 'Stay', activity: 'Activity', food: 'Food' };

/** "Stay", "Activity", "Food". */
export function categoryName(category: SuggestionCategory): string {
  return CATEGORY_NAMES[category] ?? '';
}

export function notReadyText(budgetsSet: number, members: number): string {
  return `They show up once at least ${MIN_BUDGETS} people set their budget (${budgetsSet}/${members} so far).`;
}

/** A suggestion with a known price. Ones without a price are never shown. */
export type PricedSuggestion = Suggestion & { price_estimate_ron: number };

/** Keeps only the suggestions that have a price. */
export function withPrice(suggestions: Suggestion[]): PricedSuggestion[] {
  return suggestions.filter((suggestion): suggestion is PricedSuggestion => suggestion.price_estimate_ron != null);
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
  stay: { question: 'Where do we stay?', kind: 'stay' },
  activity: { question: 'What do we do?', kind: 'activity' },
  food: { question: 'Where do we eat?', kind: 'other' },
};

export type PollDraft = {
  question: string;
  kind: 'stay' | 'activity' | 'other';
  is_anonymous: boolean;
  deadline: string;
  options: { label: string; price_estimate: number }[];
};

/** The body of POST /trips/{id}/polls for the chosen suggestions: anonymous from 3 members, closes in a day. */
export function pollDraft(chosen: PricedSuggestion[], memberCount: number, now: Date): PollDraft {
  const categories = new Set(chosen.map(suggestion => suggestion.category));
  const first = chosen[0]?.category;
  const { question, kind } =
    categories.size === 1 && first ? QUESTIONS[first] : { question: 'What do we pick?', kind: 'other' as const };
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

