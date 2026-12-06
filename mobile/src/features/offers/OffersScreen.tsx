import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Text } from '../../Typography';
import { Linking, RefreshControl, StyleSheet, Switch, View } from 'react-native';
import { errorMessage } from '../../api';
import { useSession } from '../../session';
import { colors } from '../../theme';
import { Button, Card, ErrorText, Heading, Muted, Notice, Screen } from '../../ui';
import { offersKey, readOffers } from './api';
import { badges, notReadyText, priceLine, PRIVATE_NOTE, visibleSections, type Offer } from './offersText';

function OfferItem({ offer }: { offer: Offer }) {
  const price = priceLine(offer);
  const list = badges(offer);
  const [linkError, setLinkError] = useState(false);
  return (
    <Card>
      <View style={local.badges}>
        <Text style={local.partnerBadge}>{offer.partner_label}</Text>
        {list.map(label => (
          <Text key={label} style={local.badge}>{label}</Text>
        ))}
      </View>
      <Text accessibilityRole="header" style={local.itemTitle}>{offer.title}</Text>
      <Text style={local.partner}>{offer.partner}</Text>
      <Muted>{offer.description}</Muted>
      {price !== null && <Text style={local.price}>{price}</Text>}
      {offer.fits_you === true && <Text style={local.note}>"Fits your budget": {PRIVATE_NOTE}</Text>}
      {linkError && <ErrorText>Could not open the link.</ErrorText>}
      <Button
        title="Book"
        onPress={() => {
          setLinkError(false);
          Linking.openURL(offer.url).catch(() => setLinkError(true));
        }}
      />
    </Card>
  );
}

export function OffersScreen({ tripId }: { tripId: number }) {
  const { session } = useSession();
  const userId = session?.user.id ?? 0;
  const [onlyFits, setOnlyFits] = useState(false);
  const query = useQuery({ queryKey: offersKey(tripId, userId), queryFn: () => readOffers(tripId) });
  const data = query.data;
  const ready = data?.ready === true;
  const sections = data ? visibleSections(data.sections, ready && onlyFits) : [];

  return (
    <Screen refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}>
      {query.isPending && <Muted>Loading offers…</Muted>}
      {query.isError && (
        <>
          <ErrorText>{errorMessage(query.error)}</ErrorText>
          <Button title="Retry" variant="secondary" onPress={() => void query.refetch()} />
        </>
      )}
      {data && (
        <>
          <Notice>
            {ready
              ? `${data.range_label ? `Everyone's budget: ${data.range_label}. ` : ''}Offers marked "Partner" are paid placements.`
              : `${notReadyText()} Offers marked "Partner" are paid placements.`}
          </Notice>
          <View style={local.switchRow}>
            <Text style={local.switchLabel}>Only what fits everyone</Text>
            <Switch
              accessibilityLabel="Only what fits everyone"
              value={ready && onlyFits}
              disabled={!ready}
              onValueChange={setOnlyFits}
            />
          </View>
          {sections.map(section => (
            <View key={section.kind} style={local.section}>
              <Heading>{section.title}</Heading>
              {section.offers.length === 0 && <Muted>Nothing here fits everyone.</Muted>}
              {section.offers.map(offer => (
                <OfferItem key={offer.id} offer={offer} />
              ))}
            </View>
          ))}
        </>
      )}
    </Screen>
  );
}

const local = StyleSheet.create({
  section: { gap: 12 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  switchLabel: { color: colors.ink, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  partnerBadge: {
    backgroundColor: colors.rule,
    color: colors.ink,
    borderRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 3,
    fontSize: 13,
    fontWeight: '700',
  },
  badge: {
    backgroundColor: colors.accent,
    color: colors.ink,
    borderRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 3,
    fontSize: 13,
    fontWeight: '700',
  },
  itemTitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  partner: { color: colors.muted, fontSize: 14 },
  price: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  note: { color: colors.muted, fontSize: 13 },
});
