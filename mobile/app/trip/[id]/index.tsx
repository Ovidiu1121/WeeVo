import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from '../../../src/Typography';
import { Image, Pressable, RefreshControl, Share, StyleSheet, View } from 'react-native';
import { endpoints, errorMessage, type TripDetail } from '../../../src/api';
import { formatDateRange } from '../../../src/dates';
import { readStatus, statusKey } from '../../../src/features/budget/api';
import { ChatCard } from '../../../src/features/chat/ChatCard';
import { DigestCard } from '../../../src/features/digest/DigestCard';
import { handleFeatureEvent } from '../../../src/features/events';
import { expensesKey, readExpenses } from '../../../src/features/expenses/api';
import { positionLabel } from '../../../src/features/expenses/money';
import { FeedCard } from '../../../src/features/feed/FeedCard';
import { InviteByPhoneCard } from '../../../src/features/invites/InviteByPhoneCard';
import { ItineraryCard } from '../../../src/features/itinerary/ItineraryCard';
import { OffersCard } from '../../../src/features/offers/OffersCard';
import { PollsCard } from '../../../src/features/polls/PollsCard';
import { SuggestionsCard } from '../../../src/features/suggestions/SuggestionsCard';
import { useTripLive } from '../../../src/live';
import { useSession } from '../../../src/session';
import { membersLabel } from '../../../src/text';
import { colors } from '../../../src/theme';
import { Badge, Brand, Button, Card, ErrorText, Heading, Muted, Notice, Screen } from '../../../src/ui';

export default function TripScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { session } = useSession();
  const queryClient = useQueryClient();
  const trip = useQuery({ queryKey: ['trip', id], queryFn: () => endpoints.trip(id) });
  const [details, setDetails] = useState(false);
  const [invite, setInvite] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useTripLive(id, session?.token, event => {
    if (event.type === 'member_joined') {
      setNotice(`${String(event.name)} joined the trip.`);
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
    }
    // Prefix match: refetches the trip and every feature query keyed ['trip', id, ...].
    void queryClient.invalidateQueries({ queryKey: ['trip', id] });
    handleFeatureEvent(event, { tripId: id, queryClient, notify: setNotice });
  });

  if (trip.isPending) {
    return (
      <Screen>
        <Muted>Loading…</Muted>
      </Screen>
    );
  }
  if (trip.error) {
    return (
      <Screen>
        <ErrorText>{errorMessage(trip.error)}</ErrorText>
      </Screen>
    );
  }

  const data = trip.data;
  return (
    <Screen full dock refreshControl={<RefreshControl refreshing={trip.isRefetching} onRefresh={() => void trip.refetch()} />}>
      <Stack.Screen options={{ headerShown: false }} />
      <Pressable accessibilityRole="button" accessibilityLabel="WeeVo, my trips" onPress={() => router.navigate('/')}><Brand /></Pressable>
      <View style={[local.row, { marginTop: 16 }]}>
        <View style={{ flex: 1 }}><Heading>{data.name}</Heading><Muted>{formatDateRange(data.start_date, data.end_date)} · {membersLabel(data.member_count)}</Muted></View>
        <Pressable style={local.invite} onPress={() => setInvite(!invite)} accessibilityRole="button"><Text style={local.tileTitle}>＋ Invite</Text></Pressable>
      </View>
      <View style={local.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Show trip members" onPress={() => setDetails(!details)} style={{ flexDirection: 'row', flex: 1 }}>
          {data.members.slice(0, 4).map((member, index) => <Text key={member.id} style={[local.avatar, { backgroundColor: index % 2 ? colors.peach : colors.lavender }]}>{member.name.slice(0,1).toUpperCase()}</Text>)}
        </Pressable><Badge lock>Private group</Badge>
      </View>
      {notice && <Notice>{notice}</Notice>}
      {invite && <><InviteCard trip={data} /><InviteByPhoneCard trip={data} /></>}
      <DigestCard trip={data} />
      <Tiles trip={data} />
      <PollsCard trip={data} />
      <Pressable accessibilityRole="button" onPress={() => router.push(`/trip/${id}/suggestions`)}><Card tone="blush"><Text style={local.tileTitle}>AI suggestions</Text></Card></Pressable>
      <Button title={details ? 'Hide trip details' : 'Trip details & tools'} variant="secondary" onPress={() => setDetails(!details)} />
      {details && <>
      <Card>
        <Text style={local.cardTitle}>{membersLabel(data.member_count)}</Text>
        {data.members.map(member => (
          <Text key={member.id} style={local.member}>
            {member.name}
            {member.role === 'owner' ? ' · organizer' : ''}
            {member.id === session?.user.id ? ' (you)' : ''}
          </Text>
        ))}
      </Card>
      {/* One section per feature, each owned by its own folder in src/features/. */}

      <SuggestionsCard trip={data} />
      <OffersCard tripId={data.id} />
      <ChatCard trip={data} />
      <FeedCard trip={data} />
      <ItineraryCard trip={data} />
      </>}
    </Screen>
  );
}

function Tiles({ trip }: { trip: TripDetail }) {
  const user = useSession().session?.user.id;
  const budget = useQuery({ queryKey: statusKey(trip.id, user), queryFn: () => readStatus(trip.id) });
  const money = useQuery({ queryKey: expensesKey(trip.id), queryFn: () => readExpenses(trip.id) });
  return <View style={local.row}>
    <Pressable accessibilityRole="button" onPress={() => router.push(`/trip/${trip.id}/budget`)} style={[local.tile, {backgroundColor: colors.lavender}]}>
      <View style={local.row}><Text style={[local.tileTitle,{flex:1}]}>Anonymous Budget</Text><Image source={require('../../../assets/weevo/lock.png')} resizeMode="contain" style={{width:18,height:23}} /></View>
      <View><Muted>{budget.data ? `${budget.data.set_count}/${budget.data.member_count} set` : 'View budget'}</Muted>
        {budget.data?.range && <Badge tone="card">{budget.data.range.label}</Badge>}</View>
    </Pressable>
    <Pressable accessibilityRole="button" onPress={() => router.push(`/trip/${trip.id}/expenses`)} style={[local.tile, {backgroundColor: colors.notice, borderWidth: 1, borderColor: colors.rule}]}>
      <View style={local.row}><Text style={local.tileTitle}>Expenses</Text><Image source={require('../../../assets/weevo/money.png')} style={{width: 22,height: 22,tintColor: colors.ink}} /></View>
      <Muted>{money.data ? positionLabel(money.data.my_net_ron) : 'View expenses'}</Muted>
    </Pressable>
  </View>;
}

function InviteCard({ trip }: { trip: TripDetail }) {
  const share = () =>
    Share.share({
      message: `Join us on our trip "${trip.name}"! Open the link ${trip.invite_url} or enter the code ${trip.invite_code}.`,
    });

  return (
    <Card>
      <Text style={local.cardTitle}>Invite your friends</Text>
      <Muted>Send them the link and they join with one tap. Or give them the code:</Muted>
      <Text selectable accessibilityLabel={`Code ${trip.invite_code.split('').join(' ')}`} style={local.code}>
        {trip.invite_code}
      </Text>
      <Button title="Send invitation" onPress={() => void share()} />
    </Card>
  );
}

const local = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  tile: { flex: 1, alignSelf: 'stretch', minHeight: 144, padding: 16, borderRadius: 24, justifyContent: 'space-between', gap: 14 },
  tileTitle: { color: colors.ink, fontWeight: '700', fontSize: 15 },
  avatar: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: colors.paper, marginRight: -5, textAlign: 'center', textAlignVertical: 'center', color: colors.ink, fontWeight: '700', overflow: 'hidden' },
  invite: { backgroundColor: colors.accent, borderRadius: 22, paddingVertical: 9, paddingHorizontal: 15 },

  cardTitle: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  member: { color: colors.ink, fontSize: 16 },
  code: {
    color: colors.ink,
    backgroundColor: colors.accent,
    borderRadius: 12,
    overflow: 'hidden',
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: 6,
    textAlign: 'center',
    paddingVertical: 10,
    marginVertical: 4,
  },
});
