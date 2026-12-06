// Wording and filtering for "Book & save". Keep this file free of imports: tests load it in Node.

export type OfferKind = 'stay' | 'activity' | 'insurance';

export type Offer = {
  id: string;
  title: string;
  partner: string;
  description: string;
  price_ron: number | null;
  price_note: string | null;
  reservation_required: boolean;
  url: string;
  partner_label: string;
  fits_group: boolean | null;
  fits_you: boolean | null;
};

export type OfferSection = { kind: OfferKind; title: string; offers: Offer[] };

export type OffersResponse = { ready: boolean; range_label: string | null; sections: OfferSection[] };

export const MIN_BUDGETS = 3;
export const PRIVATE_NOTE = 'Only you see this.';

function groupThousands(amount: number): string {
  return String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** What a price note adds to the price: "estimate, per person, 3 nights" → "3 nights"; null when nothing. */
export function priceDetail(note: string | null): string | null {
  if (!note) return null;
  const parts = note
    .split(',')
    .map(part => part.trim().replace(/\s*per person$/i, '').trim())
    .filter(part => part !== '' && !/^(an? )?(rough )?estimated?$/i.test(part));
  return parts.length > 0 ? parts.join(', ') : null;
}

/** "~450 RON / person · 3 nights"; null when the price is unknown (nothing is shown). */
export function priceLine(offer: Pick<Offer, 'price_ron' | 'price_note'>): string | null {
  if (offer.price_ron === null) return null;
  const price = `~${groupThousands(offer.price_ron)} RON / person`;
  const detail = priceDetail(offer.price_note);
  return detail ? `${price} · ${detail}` : price;
}

/** With the switch on, only offers the group can afford stay; unpriced offers (fits_group null) stay too. */
export function visibleOffers(offers: Offer[], onlyFitsEveryone: boolean): Offer[] {
  return onlyFitsEveryone ? offers.filter(offer => offer.fits_group !== false) : offers;
}

export function visibleSections(sections: OfferSection[], onlyFitsEveryone: boolean): OfferSection[] {
  return sections.map(section => ({ ...section, offers: visibleOffers(section.offers, onlyFitsEveryone) }));
}

/** The filter chips at the top of Book & save: "All", then one per section the trip has. */
export type OfferFilter = 'all' | OfferKind;
export const FILTER_LABELS: Record<OfferKind, string> = { stay: 'Hotels', activity: 'Activities', insurance: 'Insurance' };

export function filterOptions(sections: OfferSection[]): { key: OfferFilter; label: string }[] {
  return [{ key: 'all', label: 'All' }, ...sections.map(s => ({ key: s.kind, label: FILTER_LABELS[s.kind] ?? s.title }))];
}

export function filterSections(sections: OfferSection[], filter: OfferFilter): OfferSection[] {
  return filter === 'all' ? sections : sections.filter(s => s.kind === filter);
}

export function badges(offer: Offer): string[] {
  const list: string[] = [];
  if (offer.reservation_required) list.push('Reservation needed');
  if (offer.fits_group === true) list.push('Fits everyone');
  if (offer.fits_you === true) list.push('Fits your budget');
  return list;
}

export function notReadyText(): string {
  return `The "fits everyone" badges show up once at least ${MIN_BUDGETS} people set their budget.`;
}
