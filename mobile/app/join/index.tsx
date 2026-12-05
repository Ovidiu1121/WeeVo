import { useState } from 'react';
import { errorMessage } from '../../src/api';
import { useJoinTrip } from '../../src/trips';
import { Button, ErrorText, Field, Muted, Screen } from '../../src/ui';

export default function JoinWithCode() {
  const [code, setCode] = useState('');
  const join = useJoinTrip();
  const typed = code.replace(/\s/g, '');

  return (
    <Screen>
      <Muted>Enter the 6-character code you got from the organizer.</Muted>
      <Field
        label="Invite code"
        placeholder="e.g. DN786B"
        value={code}
        onChangeText={text => setCode(text.toUpperCase())}
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus
        maxLength={8}
        returnKeyType="go"
        onSubmitEditing={() => typed.length >= 4 && join.mutate(typed)}
      />
      {join.error && <ErrorText>{errorMessage(join.error)}</ErrorText>}
      <Button title="Join trip" busy={join.isPending} disabled={typed.length < 4} onPress={() => join.mutate(typed)} />
    </Screen>
  );
}
