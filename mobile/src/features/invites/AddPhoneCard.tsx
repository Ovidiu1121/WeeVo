import { useState } from 'react';
import { Text } from '../../Typography';
import { errorMessage } from '../../api';
import { icons, PillButton, SectionCard, text } from '../../design';
import { useSession } from '../../session';
import { ErrorText, Field } from '../../ui';
import './api';
import { isValidPhone } from './phone';

/** For sessions created before phone numbers existed: "Add your phone number so friends can invite you". */
export function AddPhoneCard() {
  const { session, savePhone } = useSession();
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!session || session.user.phone) return null;

  async function save() {
    if (busy || !isValidPhone(phone)) return;
    setBusy(true);
    setError(null);
    try {
      await savePhone(phone);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <SectionCard icon="call-outline" title="Add your phone number so friends can invite you">
      <Text style={text.body}>Only you see it. Friends type it to send you a trip invitation.</Text>
      <Field
        label="Your phone number"
        placeholder="e.g. 0722 123 456"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        maxLength={40}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <PillButton title="Save number" onPress={() => void save()} busy={busy} disabled={!isValidPhone(phone)} />
    </SectionCard>
  );
}
