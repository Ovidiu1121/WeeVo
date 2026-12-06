import { Stack, router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useAnswerInvite, useInvites } from '../../src/features/invites/hooks';
import { formatDateRange } from '../../src/dates';
import { useSession } from '../../src/session';
import { Back } from '../../src/TripChrome';
import { useState } from 'react';
import { errorMessage } from '../../src/api';
import { useJoinTrip } from '../../src/trips';
import { Badge, Brand, Button, Card, ErrorText, Field, Heading, Muted, Notice, Screen } from '../../src/ui';

export default function JoinWithCode() {
  const [code, setCode] = useState('');
  const join = useJoinTrip();
  const { inviteId } = useLocalSearchParams<{inviteId?: string}>();
  const { session } = useSession();
  const invites = useInvites();
  const invitation = invites.data?.find(item => String(item.id) === inviteId);
  const { accept } = useAnswerInvite(trip => router.replace(`/trip/${trip.id}`));

  const typed = code.replace(/\s/g, '');

  return (
    <Screen full>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Brand /><Badge lock>Private invite</Badge></View>
      <View style={{ flex: 1, justifyContent: 'center', gap: 14 }}>
      <Card tone="peach">
        <Muted>Trip invite</Muted>
        <Heading>{invitation ? `${invitation.invited_by.name} invited you to ${invitation.trip.name}` : 'Join your friends'}</Heading>
        {invitation ? <Badge tone="card">{formatDateRange(invitation.trip.start_date,invitation.trip.end_date)}</Badge> :
          <Muted>Enter the 6-character code you got from the organizer.</Muted>}
      </Card>
      {invitation ? <Field label="Your display name" value={session?.user.name} editable={false} /> :
      <Field
        label="Invite code"
        placeholder="e.g. DN786B"
        value={code}
        onChangeText={text => setCode(text.toUpperCase())}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={8}
        returnKeyType="go"
        onSubmitEditing={() => typed.length >= 4 && join.mutate(typed)}
      />}
      <Notice>Nobody sees your budget amount when you join.</Notice>
      {join.error && <ErrorText>{errorMessage(join.error)}</ErrorText>}
      {accept.error && <ErrorText>{errorMessage(accept.error)}</ErrorText>}
      {invitation ? <Button title="Join trip" busy={accept.isPending} onPress={() => accept.mutate(invitation.id)} /> :
      <Button title="Join trip" busy={join.isPending} disabled={typed.length < 4} onPress={() => join.mutate(typed)} />}
      </View>
      <View style={{flexDirection: 'row', alignItems: 'center', gap: 18}}><Back /><Muted>Trip budgets are shown in RON</Muted></View>
    </Screen>
  );
}
