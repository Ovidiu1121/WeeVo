import { router } from 'expo-router';
import { Text } from '../../Typography';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '../../api';
import { formatDateRange } from '../../dates';
import { Avatar, Icon, icons, Pill, PillButton, SectionLabel, text } from '../../design';
import { colors, fonts, layout } from '../../theme';
import { ErrorText } from '../../ui';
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
      <SectionLabel>Invitations</SectionLabel>
      {accept.error && <ErrorText>{errorMessage(accept.error)}</ErrorText>}
      {list.map(invite => {
        const busy = (accept.isPending && accept.variables === invite.id) || (decline.isPending && decline.variables === invite.id);
        return (
          <View key={invite.id} style={local.card}>
            <Image accessible={false} pointerEvents="none" resizeMode="stretch" source={require('../../../assets/weevo/wave.png')} style={local.wave} />
            <Pressable accessibilityRole="button" accessibilityLabel={`View trip invitation: ${inviteTitle(invite.invited_by.name, invite.trip.name)}`}
              onPress={() => router.push({ pathname: '/join', params: { inviteId: String(invite.id) } })} style={local.head}>
              <Avatar name={invite.invited_by.name} size={48} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={text.small}>Trip invite</Text>
                <Text style={local.title}>{inviteTitle(invite.invited_by.name, invite.trip.name)}</Text>
              </View>
              <Icon name={icons.forward} size={20} />
            </Pressable>
            <View style={local.pills}>
              <Pill tone="card">{formatDateRange(invite.trip.start_date, invite.trip.end_date)}</Pill>
              <Pill tone="lavender" icon="location-outline">{invite.trip.destination}</Pill>
            </View>
            <View style={local.buttons}>
              <PillButton title="Accept" busy={busy && accept.isPending} disabled={busy} onPress={() => accept.mutate(invite.id)} style={local.button} />
              <PillButton title="Decline" variant="outline" busy={busy && decline.isPending} disabled={busy} onPress={() => decline.mutate(invite.id)} style={local.button} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const local = StyleSheet.create({
  section: { gap: 10 },
  card: { overflow: 'hidden', backgroundColor: colors.peach, borderRadius: layout.radius, padding: 18, gap: 12 },
  wave: { position: 'absolute', top: 0, right: 0, width: 96, height: 25 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  title: { color: colors.ink, fontFamily: fonts.heading, fontSize: 18, lineHeight: 24 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  button: { flexGrow: 1, flexBasis: 120 },
});
