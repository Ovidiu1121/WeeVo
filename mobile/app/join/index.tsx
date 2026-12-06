import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { errorMessage } from '../../src/api';
import { formatDateRange } from '../../src/dates';
import { Avatar, icons, InfoPanel, Pill, PillButton, text } from '../../src/design';
import { useAnswerInvite, useInvites } from '../../src/features/invites/hooks';
import { inviteTitle } from '../../src/features/invites/phone';
import { useSession } from '../../src/session';
import { colors, fonts, layout } from '../../src/theme';
import { Back } from '../../src/TripChrome';
import { useJoinTrip } from '../../src/trips';
import { Text } from '../../src/Typography';
import { Brand, ErrorText, Field, Screen } from '../../src/ui';

/** Join a trip (design 02): from an invitation sent to my phone (?inviteId=…) or with the 6-character code. */
export default function JoinWithCode() {
  const [code, setCode] = useState('');
  const join = useJoinTrip();
  const { inviteId } = useLocalSearchParams<{ inviteId?: string }>();
  const { session } = useSession();
  const invites = useInvites();
  const invitation = invites.data?.find(item => String(item.id) === inviteId);
  const { accept } = useAnswerInvite(trip => router.replace(`/trip/${trip.id}`));
  const loadingInvite = !!inviteId && !invitation && invites.isLoading;

  const typed = code.replace(/\s/g, '');

  return (
    <Screen full>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={local.header}>
        <Brand />
        <Pill icon={icons.lock}>Private invite</Pill>
      </View>
      <View style={local.body}>
        <View style={local.card}>
          <Image accessible={false} pointerEvents="none" resizeMode="stretch" source={require('../../assets/weevo/wave.png')} style={local.wave} />
          <View style={local.cardHead}>
            {invitation && <Avatar name={invitation.invited_by.name} size={56} />}
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={text.body}>Trip invite</Text>
              <Text accessibilityRole="header" style={local.title}>
                {invitation ? inviteTitle(invitation.invited_by.name, invitation.trip.destination) : loadingInvite ? 'Loading the invitation…' : 'Join your friends'}
              </Text>
            </View>
          </View>
          {invitation ? (
            <View style={local.pills}>
              <Pill tone="card" style={local.pill}>{formatDateRange(invitation.trip.start_date, invitation.trip.end_date)}</Pill>
              <Pill tone="lavender" style={local.pill}>{invitation.trip.name}</Pill>
            </View>
          ) : !loadingInvite && <Text style={text.body}>Enter the 6-character code you got from the organizer.</Text>}
        </View>
        {invitation ? <Field label="Your display name" value={session?.user.name} editable={false} /> :
          <Field
            label="Invite code"
            placeholder="e.g. DN786B"
            value={code}
            onChangeText={value => setCode(value.toUpperCase())}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={8}
            returnKeyType="go"
            onSubmitEditing={() => typed.length >= 4 && join.mutate(typed)}
          />}
        <InfoPanel icon={icons.lock} tone="notice">Nobody sees your budget amount when you join.</InfoPanel>
        {join.error && <ErrorText>{errorMessage(join.error)}</ErrorText>}
        {accept.error && <ErrorText>{errorMessage(accept.error)}</ErrorText>}
        {invitation ? <PillButton title="Join trip" size="lg" busy={accept.isPending} onPress={() => accept.mutate(invitation.id)} /> :
          <PillButton title="Join trip" size="lg" busy={join.isPending} disabled={typed.length < 4 || loadingInvite} onPress={() => join.mutate(typed)} />}
      </View>
      <View style={local.footer}>
        <Back />
        <Text style={local.footerText}>Trip budgets are shown in RON</Text>
        <View style={{ width: 44 }} />
      </View>
    </Screen>
  );
}

const local = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  body: { flex: 1, justifyContent: 'center', gap: 16, paddingVertical: 24 },
  card: { overflow: 'hidden', backgroundColor: colors.peach, borderRadius: layout.radius, paddingHorizontal: 20, paddingVertical: 24, gap: 16 },
  wave: { position: 'absolute', top: 0, right: 0, width: 96, height: 25 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  title: { color: colors.ink, fontFamily: fonts.heading, fontSize: 21, lineHeight: 28 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { paddingVertical: 6, paddingHorizontal: 14 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  footerText: { flex: 1, textAlign: 'center', color: colors.ink, fontSize: 13 },
});
