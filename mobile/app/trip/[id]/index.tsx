import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from '../../../src/Typography';
import { Alert, Pressable, RefreshControl, Share, StyleSheet, View } from 'react-native';
import { endpoints, errorMessage, type TripDetail } from '../../../src/api';
import { formatDateRange } from '../../../src/dates';
import { Avatar, AvatarStack, Icon, icons, Pill, PillButton, SectionLabel, Title, text } from '../../../src/design';
import { readStatus, statusKey } from '../../../src/features/budget/api';
import { ChatCard } from '../../../src/features/chat/ChatCard';
import { DigestCard } from '../../../src/features/digest/DigestCard';
import { handleFeatureEvent } from '../../../src/features/events';
import { ExpensesCard } from '../../../src/features/expenses/ExpensesCard';
import { FeedCard } from '../../../src/features/feed/FeedCard';
import { InviteByPhoneCard } from '../../../src/features/invites/InviteByPhoneCard';
import { ItineraryCard } from '../../../src/features/itinerary/ItineraryCard';
import { OffersCard } from '../../../src/features/offers/OffersCard';
import { PollsCard } from '../../../src/features/polls/PollsCard';
import { SuggestionsCard } from '../../../src/features/suggestions/SuggestionsCard';
import { useTripLive } from '../../../src/live';
import { useSession } from '../../../src/session';
import { membersLabel } from '../../../src/text';
import { colors, fonts, layout } from '../../../src/theme';
import { Brand, Card, ErrorText, Muted, Notice, Screen } from '../../../src/ui';

/** "4 friends": the design counts everyone in the trip, you included. */
function friendsLabel(count: number): string {
  return count === 1 ? 'Just you' : `${count} friends`;
}

export default function TripScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const { session } = useSession();
  const queryClient = useQueryClient();
  const trip = useQuery({ queryKey: ['trip', id], queryFn: () => endpoints.trip(id) });
  const [members, setMembers] = useState(false);
  const [invite, setInvite] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useTripLive(id, session?.token, event => {
    if (event.type === 'member_joined') {
      setNotice(`${String(event.name)} joined the trip.`);
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
    }
    if (event.type === 'member_left') void queryClient.invalidateQueries({ queryKey: ['trips'] });
    // Prefix match: refetches the trip and every feature query keyed ['trip', id, ...].
    void queryClient.invalidateQueries({ queryKey: ['trip', id] });
    handleFeatureEvent(event, { tripId: id, queryClient, notify: setNotice });
  });

  const header = (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Pressable accessibilityRole="button" accessibilityLabel="WeeVo, my trips" onPress={() => router.navigate('/')}
        style={({ pressed }) => [local.brand, pressed && { opacity: 0.8 }]}><Brand /></Pressable>
    </>
  );

  if (trip.isPending) {
    return <Screen full dock>{header}<Muted>Loading…</Muted></Screen>;
  }
  if (trip.error) {
    return <Screen full dock>{header}<ErrorText>{errorMessage(trip.error)}</ErrorText>
      <PillButton title="Try again" variant="outline" onPress={() => void trip.refetch()} style={{ alignSelf: 'flex-start' }} /></Screen>;
  }

  const data = trip.data;
  return (
    <Screen full dock refreshControl={<RefreshControl refreshing={trip.isRefetching} onRefresh={() => void trip.refetch()} />}>
      {header}
      <View style={local.titleRow}>
        <View style={{ flex: 1 }}>
          <Title size="xl" subtitle={<Text style={local.subtitle}>{formatDateRange(data.start_date, data.end_date)} • {friendsLabel(data.member_count)}</Text>}>{data.name}</Title>
        </View>
        <PillButton title="Invite" icon={icons.invite} onPress={() => setInvite(!invite)} style={local.invite} />
      </View>
      <View style={local.membersRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={members ? 'Hide trip members' : 'Show trip members'}
          accessibilityState={{ expanded: members }} onPress={() => setMembers(!members)} style={local.avatars}>
          <AvatarStack names={data.members.map(member => member.name)} size={40} max={5} />
        </Pressable>
        <Pill icon={icons.lock}>Private group</Pill>
      </View>
      {notice && <Notice>{notice}</Notice>}
      {members && <MembersCard trip={data} me={session?.user.id} />}
      {invite && <><InviteCard trip={data} /><InviteByPhoneCard trip={data} /></>}
      <DigestCard trip={data} />
      <View style={local.tiles}>
        <BudgetTile trip={data} />
        <ExpensesCard trip={data} />
      </View>
      <PollsCard trip={data} />
      <SuggestionsCard trip={data} />
      {/* One section per feature, each owned by its own folder in src/features/. */}
      <SectionLabel>More for this trip</SectionLabel>
      <ChatCard trip={data} />
      <FeedCard trip={data} />
      <ItineraryCard trip={data} />
      <OffersCard tripId={data.id} />
      <LeaveTrip trip={data} />
    </Screen>
  );
}

/** The lavender „Anonymous Budget" tile: how many budgets are set and the group range (never anyone's amount). */
function BudgetTile({ trip }: { trip: TripDetail }) {
  const user = useSession().session?.user.id;
  const budget = useQuery({ queryKey: statusKey(trip.id, user), queryFn: () => readStatus(trip.id) });
  const data = budget.data;
  const setText = data ? `${data.set_count}/${data.member_count} set` : null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={['Anonymous budget', setText, data?.range?.label].filter(Boolean).join(', ')}
      onPress={() => router.push(`/trip/${trip.id}/budget`)} style={({ pressed }) => [local.tile, local.budgetTile, pressed && { opacity: 0.85 }]}>
      <View style={local.tileHead}>
        <Text style={local.tileTitle}>Anonymous Budget</Text>
        <Icon name={icons.lock} size={24} />
      </View>
      <View style={{ gap: 8 }}>
        {budget.isError ? <Text style={text.small}>{errorMessage(budget.error)}</Text> :
          <Text style={text.body}>{setText ?? 'Loading…'}</Text>}
        {data?.range && <Pill tone="card" style={local.rangePill}>{data.range.label}</Pill>}
      </View>
    </Pressable>
  );
}

function MembersCard({ trip, me }: { trip: TripDetail; me?: number }) {
  return (
    <Card>
      <Text style={text.cardTitle}>{membersLabel(trip.member_count)}</Text>
      {trip.members.map((member, index) => (
        <View key={member.id} style={local.member}>
          <Avatar name={member.name} size={36} index={index} />
          <Text style={[text.strong, { flexShrink: 1 }]}>{member.name}</Text>
          {member.role === 'owner' && <Pill tone="lavender">organizer</Pill>}
          {member.id === me && <Pill tone="peach">you</Pill>}
        </View>
      ))}
    </Card>
  );
}

function InviteCard({ trip }: { trip: TripDetail }) {
  const share = () =>
    Share.share({
      message: `Join us on our trip "${trip.name}"! Open the link ${trip.invite_url} or enter the code ${trip.invite_code}.`,
    });

  return (
    <Card tone="peach">
      <Text style={text.cardTitle}>Invite your friends</Text>
      <Text style={text.body}>Send them the link and they join with one tap. Or give them the code:</Text>
      <Text selectable accessibilityLabel={`Code ${trip.invite_code.split('').join(' ')}`} style={local.code}>
        {trip.invite_code}
      </Text>
      <PillButton title="Send invitation" icon="share-social-outline" onPress={() => void share()} />
    </Card>
  );
}

/** "Leave trip", after a confirmation. Not possible while you owe or are owed money (settle_expenses_first). */
function LeaveTrip({ trip }: { trip: TripDetail }) {
  const queryClient = useQueryClient();
  const leave = useMutation({
    mutationFn: () => endpoints.leaveTrip(trip.id),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['trip', trip.id] });
      void queryClient.invalidateQueries({ queryKey: ['trips'] });
      router.dismissTo('/');
    },
  });
  const confirm = () =>
    Alert.alert(`Leave ${trip.name}?`, 'You will no longer see its chat, polls and plans. You can join again with the invite code.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => leave.mutate() },
    ]);
  return (
    <View style={local.leave}>
      {leave.error && <ErrorText>{errorMessage(leave.error)}</ErrorText>}
      <PillButton title="Leave trip" variant="outline" busy={leave.isPending} onPress={confirm} />
    </View>
  );
}

const local = StyleSheet.create({
  leave: { marginTop: 12, gap: 8 },
  brand: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginTop: 8 },
  subtitle: { color: colors.ink, fontSize: 14, lineHeight: 20 },
  invite: { paddingHorizontal: 16, marginTop: 2 },
  membersRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  avatars: { minHeight: 44, justifyContent: 'center' },
  tiles: { flexDirection: 'row', gap: layout.gap, alignItems: 'stretch' },
  tile: { flex: 1, minHeight: 144, padding: 16, borderRadius: layout.radius, justifyContent: 'space-between', gap: 14 },
  budgetTile: { backgroundColor: colors.lavender },
  tileHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  tileTitle: { flex: 1, color: colors.ink, fontFamily: fonts.heading, fontSize: 16, lineHeight: 21 },
  rangePill: { paddingVertical: 6 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  code: {
    color: colors.ink,
    backgroundColor: colors.card,
    borderRadius: 20,
    overflow: 'hidden',
    fontSize: 30,
    fontFamily: fonts.heading,
    letterSpacing: 6,
    textAlign: 'center',
    paddingVertical: 12,
    marginVertical: 4,
  },
});
