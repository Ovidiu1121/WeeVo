import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { errorMessage } from '../../src/api';
import { useJoinTrip } from '../../src/trips';
import { Button, ErrorText, Muted, Screen } from '../../src/ui';

/** Opened by an invite link (grouptrip://join/<code>): joins right away, no extra tap. */
export default function JoinFromLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const join = useJoinTrip();
  const { mutate } = join;
  const started = useRef(false);

  useEffect(() => {
    if (code && !started.current) {
      started.current = true;
      mutate(code);
    }
  }, [code, mutate]);

  if (!join.isError) {
    return (
      <Screen>
        <Muted>Intri în excursie…</Muted>
      </Screen>
    );
  }
  return (
    <Screen>
      <ErrorText>{errorMessage(join.error)}</ErrorText>
      <Button title="Încearcă din nou" onPress={() => mutate(code)} />
      <Button title="Înapoi la excursii" variant="secondary" onPress={() => router.replace('/')} />
    </Screen>
  );
}
