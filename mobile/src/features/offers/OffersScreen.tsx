import { useQuery } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Text } from '../../Typography';
import { ActivityIndicator, Linking, RefreshControl, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { errorMessage } from '../../api';
import { icons, InfoPanel, Pill, PillButton, ScreenHeader, SectionLabel, text, Title } from '../../design';
import { useSession } from '../../session';
import { colors, layout } from '../../theme';
import { ErrorText, Screen } from '../../ui';
import { offersKey, readOffers } from './api';
import { badges, filterOptions, filterSections, notReadyText, priceLine, PRIVATE_NOTE, visibleSections, type Offer, type OfferFilter } from './offersText';

/** Tone of each badge: lavender like „Fits everyone's budget" on the suggestions, peach for a heads-up. */
const BADGE_TONE: Record<string, 'lavender' | 'peach' | 'notice'> = {
  'Reservation needed': 'peach',
  'Fits everyone': 'lavender',
  'Fits your budget': 'notice',
};

function OfferItem({ offer }: { offer: Offer }) {
  const price = priceLine(offer);
  const list = badges(offer);
  const [linkError, setLinkError] = useState(false);
  return (
    <View style={local.card}>
      <View style={local.badges}>
        {/* The paid-placement label, plum like the designs' „Sponsored" tag. */}
        <Pill tone="plum" style={local.pill}>{offer.partner_label}</Pill>
        {list.map(label => (
          <Pill key={label} tone={BADGE_TONE[label] ?? 'notice'} icon={label === 'Fits your budget' ? icons.lock : undefined} style={local.pill}>
            {label}
          </Pill>
        ))}
      </View>
      <Text accessibilityRole="header" style={text.cardTitle}>{offer.title}</Text>
      <Text style={text.small}>{offer.description}</Text>
      {offer.fits_you === true && <Text style={local.note}>"Fits your budget": {PRIVATE_NOTE}</Text>}
      <View style={local.bottomRow}>
        {price !== null && <Text style={local.price}>{price}</Text>}
        <PillButton
          title={`Book on ${offer.partner}`}
          icon="open-outline"
          size="sm"
          style={local.book}
          onPress={() => {
            setLinkError(false);
            Linking.openURL(offer.url).catch(() => setLinkError(true));
          }}
        />
      </View>
      {linkError && <ErrorText>Could not open the link.</ErrorText>}
    </View>
  );
}

export function OffersScreen({ tripId }: { tripId: number }) {
  const { session } = useSession();
  const userId = session?.user.id ?? 0;
  const [onlyFits, setOnlyFits] = useState(false);
  const [filter, setFilter] = useState<OfferFilter>('all');
  const query = useQuery({ queryKey: offersKey(tripId, userId), queryFn: () => readOffers(tripId) });
  const data = query.data;
  const ready = data?.ready === true;
  const sections = data ? filterSections(visibleSections(data.sections, ready && onlyFits), filter) : [];

  return (
    <Screen full refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader back={`/trip/${tripId}`} right={<Pill tone="plum" style={local.pill}>Partner offers</Pill>} />
      <Title subtitle="Stays, tickets and insurance from our partners">Book & save</Title>
      {query.isPending && (
        <View style={local.loading}>
          <ActivityIndicator color={colors.accent} />
          <Text style={text.small}>Loading offers…</Text>
        </View>
      )}
      {query.isError && (
        <>
          <ErrorText>{errorMessage(query.error)}</ErrorText>
          <PillButton title="Retry" variant="outline" onPress={() => void query.refetch()} style={local.start} />
        </>
      )}
      {data && (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={local.filters}
            accessibilityRole="tablist">
            {filterOptions(data.sections).map(option => (
              <PillButton key={option.key} title={option.label} size="sm"
                variant={filter === option.key ? 'primary' : 'outline'} onPress={() => setFilter(option.key)} />
            ))}
          </ScrollView>
          <InfoPanel icon={icons.info} tone="notice">
            {ready
              ? `${data.range_label ? `Everyone's budget: ${data.range_label}. ` : ''}Offers marked "Partner" are paid placements.`
              : `${notReadyText()} Offers marked "Partner" are paid placements.`}
          </InfoPanel>
          <View style={[local.switchRow, !ready && local.inactive]}>
            <Text style={local.switchLabel}>Only what fits everyone</Text>
            <Switch
              accessibilityLabel="Only what fits everyone"
              value={ready && onlyFits}
              disabled={!ready}
              onValueChange={setOnlyFits}
              trackColor={{ false: colors.rule, true: colors.accent }}
              thumbColor={colors.card}
              ios_backgroundColor={colors.rule}
            />
          </View>
          {sections.map(section => (
            <View key={section.kind} style={local.section}>
              <SectionLabel>{section.title}</SectionLabel>
              {section.offers.length === 0 && <Text style={text.small}>Nothing here fits everyone.</Text>}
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
  pill: { paddingVertical: 5 },
  filters: { gap: 8, paddingVertical: 2 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  start: { alignSelf: 'flex-start' },
  inactive: { opacity: 0.55 },
  section: { gap: 12, marginTop: 4 },
  switchRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 56,
    backgroundColor: colors.card, borderColor: colors.rule, borderWidth: 1, borderRadius: 20, paddingHorizontal: 16,
  },
  switchLabel: { color: colors.ink, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  card: {
    backgroundColor: colors.card, borderColor: colors.rule, borderWidth: 1, borderRadius: layout.radius,
    padding: 17, gap: 10,
  },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  note: { color: colors.muted, fontSize: 12 },
  bottomRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', rowGap: 10, columnGap: 12 },
  price: { flexShrink: 1, color: colors.ink, fontSize: 16, fontWeight: '600' },
  book: { marginLeft: 'auto', minHeight: 44 },
});
