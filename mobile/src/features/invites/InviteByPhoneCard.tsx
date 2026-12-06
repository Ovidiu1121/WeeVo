import { useState } from 'react';
import { Text } from '../../Typography';
import { Linking } from 'react-native';
import { errorMessage, type InviteResult, type TripDetail } from '../../api';
import { icons, InfoPanel, PillButton, SectionCard, text } from '../../design';
import { ErrorText, Field } from '../../ui';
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
    <SectionCard icon={icons.invite} title="Invite by phone number">
      <Text style={text.body}>If your friend has WeeVo, the invitation appears in their app.</Text>
      <Field
        label="Friend's phone number"
        placeholder="e.g. 0722 123 456"
        value={phone}
        onChangeText={value => {
          setPhone(value);
          setSent(null);
        }}
        keyboardType="phone-pad"
        maxLength={40}
        returnKeyType="send"
        onSubmitEditing={send}
      />
      {invite.error && <ErrorText>{errorMessage(invite.error)}</ErrorText>}
      {sent?.result.registered && <InfoPanel icon={icons.check} tone="notice">Invite sent</InfoPanel>}
      {sent && !sent.result.registered && (
        <>
          <InfoPanel icon={icons.info} tone="notice">Not on WeeVo yet. The invitation waits for them. You can also send them the link.</InfoPanel>
          <PillButton
            title="Send the link by SMS"
            variant="outline"
            onPress={() =>
              void Linking.openURL(smsUrl(sent.phone, inviteSmsText(trip.name, sent.result.invite_url))).catch(() => undefined)
            }
          />
        </>
      )}
      <PillButton title="Send invite" onPress={send} busy={invite.isPending} disabled={!isValidPhone(phone)} />
    </SectionCard>
  );
}
