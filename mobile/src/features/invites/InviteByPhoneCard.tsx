import { useState } from 'react';
import { Text } from '../../Typography';
import { Linking } from 'react-native';
import { errorMessage, type InviteResult, type TripDetail } from '../../api';
import { colors } from '../../theme';
import { Button, Card, ErrorText, Field, Muted, Notice } from '../../ui';
import './api';
import { useInviteByPhone } from './hooks';
import { inviteSmsText, isValidPhone, normalizePhone, smsUrl } from './phone';

/** "Invite by phone number" on the trip screen: an invite for a registered number shows up in that person's app;
 * for an unknown number the invite waits and the link goes by SMS. */
export function InviteByPhoneCard({ trip }: { trip: TripDetail }) {
  const [phone, setPhone] = useState('');
  const [sent, setSent] = useState<{ phone: string; result: InviteResult } | null>(null);
  const invite = useInviteByPhone(trip.id);

  function send() {
    const typed = phone.trim();
    if (!isValidPhone(typed) || invite.isPending) return;
    invite.mutate(typed, {
      onSuccess: result => {
        setSent({ phone: normalizePhone(typed) ?? typed, result });
        setPhone('');
      },
    });
  }

  return (
    <Card>
      <Text style={{ color: colors.ink, fontSize: 17, fontWeight: '700' }}>Invite by phone number</Text>
      <Muted>If your friend has WeeVo, the invitation appears in their app.</Muted>
      <Field
        label="Friend's phone number"
        placeholder="e.g. 0722 123 456"
        value={phone}
        onChangeText={text => {
          setPhone(text);
          setSent(null);
        }}
        keyboardType="phone-pad"
        maxLength={40}
      />
      {invite.error && <ErrorText>{errorMessage(invite.error)}</ErrorText>}
      {sent?.result.registered && <Notice>Invite sent</Notice>}
      {sent && !sent.result.registered && (
        <>
          <Notice>Not on WeeVo yet</Notice>
          <Muted>The invitation waits for them. You can also send them the link.</Muted>
          <Button
            title="Send the link by SMS"
            variant="secondary"
            onPress={() =>
              void Linking.openURL(smsUrl(sent.phone, inviteSmsText(trip.name, sent.result.invite_url))).catch(() => undefined)
            }
          />
        </>
      )}
      <Button title="Send invite" onPress={send} busy={invite.isPending} disabled={!isValidPhone(phone)} />
    </Card>
  );
}
