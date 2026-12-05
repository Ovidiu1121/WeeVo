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
      <Muted>Scrie codul de 6 caractere primit de la organizator.</Muted>
      <Field
        label="Codul de invitație"
        placeholder="ex. DN786B"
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
      <Button title="Intră în excursie" busy={join.isPending} disabled={typed.length < 4} onPress={() => join.mutate(typed)} />
    </Screen>
  );
}
