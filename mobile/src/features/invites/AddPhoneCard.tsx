import { useState } from 'react';
import { Text } from '../../Typography';
import {  } from 'react-native';
import { errorMessage } from '../../api';
import { useSession } from '../../session';
import { Button, Card, ErrorText, Field, Muted } from '../../ui';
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
    <Card>
      <Text style={{ fontSize: 17, fontWeight: '700' }}>Add your phone number so friends can invite you</Text>
      <Muted>Only you see it. Friends type it to send you a trip invitation.</Muted>
      <Field
        label="Your phone number"
        placeholder="e.g. 0722 123 456"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        maxLength={40}
      />
      {error && <ErrorText>{error}</ErrorText>}
      <Button title="Save number" onPress={() => void save()} busy={busy} disabled={!isValidPhone(phone)} />
    </Card>
  );
}
