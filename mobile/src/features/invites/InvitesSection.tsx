import { router } from 'expo-router';
import { Text } from '../../Typography';
import { Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '../../api';
import { formatDateRange } from '../../dates';
import { colors } from '../../theme';
import { Button, Card, ErrorText, Muted } from '../../ui';
import './api';
import { useAnswerInvite, useInvites } from './hooks';
import { inviteTitle } from './phone';

/** "My trips", on top: invitations sent to my phone number, with Accept / Decline. */
export function InvitesSection() {
  const invites = useInvites();
  const { accept, decline } = useAnswerInvite(trip => router.push(`/trip/${trip.id}`));
  const list = invites.data ?? [];
  if (list.length === 0 && !accept.error) return null;

  return (
    <View style={local.section}>
      <Text accessibilityRole="header" style={local.title}>Invitations</Text>
      {accept.error && <ErrorText>{errorMessage(accept.error)}</ErrorText>}
      {list.map(invite => {
        const busy = (accept.isPending && accept.variables === invite.id) || (decline.isPending && decline.variables === invite.id);
        return (
          <Card key={invite.id} tone="peach">
            <Pressable accessibilityRole="button" accessibilityLabel="View trip invitation" onPress={() => router.push({pathname: '/join', params: {inviteId: String(invite.id)}})}><Text style={local.invite}>{inviteTitle(invite.invited_by.name, invite.trip.name)}</Text></Pressable>
            <Muted>
              {invite.trip.destination} · {formatDateRange(invite.trip.start_date, invite.trip.end_date)}
            </Muted>
            <View style={local.buttons}>
              <View style={local.flex}>
                <Button title="Accept" busy={busy && accept.isPending} disabled={busy} onPress={() => accept.mutate(invite.id)} />
              </View>
              <View style={local.flex}>
                <Button title="Decline" variant="secondary" busy={busy && decline.isPending} disabled={busy} onPress={() => decline.mutate(invite.id)} />
              </View>
            </View>
          </Card>
        );
      })}
    </View>
  );
}

const local = StyleSheet.create({
  section: { gap: 10 },
  title: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  invite: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 6 },
  flex: { flex: 1 },
});
