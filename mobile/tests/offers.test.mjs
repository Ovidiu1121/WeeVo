import { test } from 'node:test';
import assert from 'node:assert/strict';
import { badges, filterOptions, filterSections, priceLine, visibleOffers, visibleSections } from '../src/features/offers/offersText.ts';

const offer = (id, extra = {}) => ({
  id, title: id, partner: 'Booking.com', description: 'd', price_ron: 500, price_note: 'estimate, per person, 3 nights',
  reservation_required: false, url: 'https://x', partner_label: 'Partner', fits_group: null, fits_you: null, ...extra,
});

test('price line only when the price is known', () => {
  assert.equal(priceLine(offer('a')), '~500 RON / person · 3 nights');
  assert.equal(priceLine(offer('a', { price_ron: 1250, price_note: null })), '~1,250 RON / person');
  assert.equal(priceLine(offer('a', { price_ron: null, price_note: null })), null);
});

test('the switch hides what does not fit everyone, keeps unknown', () => {
  const offers = [offer('yes', { fits_group: true }), offer('no', { fits_group: false }), offer('unknown')];
  assert.deepEqual(visibleOffers(offers, true).map(o => o.id), ['yes', 'unknown']);
  assert.equal(visibleOffers(offers, false).length, 3);
  const sections = visibleSections([{ kind: 'stay', title: 'Hotels', offers }], true);
  assert.equal(sections[0].offers.length, 2);
});

test('badges', () => {
  assert.deepEqual(badges(offer('a')), []);
  assert.deepEqual(
    badges(offer('a', { reservation_required: true, fits_group: true, fits_you: true })),
    ['Reservation needed', 'Fits everyone', 'Fits your budget'],
  );
  assert.deepEqual(badges(offer('a', { fits_group: false, fits_you: false })), []);
});

test('Book & save filters: All, then one chip per section', () => {
  const sections = [
    { kind: 'stay', title: 'Hotels', offers: [] },
    { kind: 'activity', title: 'Activities', offers: [] },
    { kind: 'insurance', title: 'Travel insurance', offers: [] },
  ];
  assert.deepEqual(filterOptions(sections).map(o => o.label), ['All', 'Hotels', 'Activities', 'Insurance']);
  assert.equal(filterSections(sections, 'all').length, 3);
  assert.deepEqual(filterSections(sections, 'insurance').map(s => s.kind), ['insurance']);
});
