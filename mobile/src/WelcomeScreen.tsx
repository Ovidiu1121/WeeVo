import { useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from './api';
import { useSession } from './session';
import { colors, fonts } from './theme';
import { Button, ErrorText, Field } from './ui';

/** First launch: only a display name. No account, no password (guest session). */
export function WelcomeScreen() {
  const { signIn } = useSession();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(name.trim());
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={local.screen}>
      <KeyboardAvoidingView behavior="padding" style={local.body}>
        <View style={local.intro}>
          <Text accessibilityRole="header" style={local.title}>Your group trip, in one place.</Text>
          <Text style={local.lead}>Budgets and votes stay anonymous to the group.</Text>
        </View>
        <View style={local.form}>
          <Field
            label="What's your name?"
            placeholder="e.g. Anna"
            value={name}
            onChangeText={setName}
            autoFocus
            autoCapitalize="words"
            maxLength={40}
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
          />
          <Text style={local.hint}>
            This is how the others on the trip see you. No account, no password: your phone remembers who you are.
          </Text>
          {error && <ErrorText>{error}</ErrorText>}
          <Button title="Continue" onPress={() => void submit()} busy={busy} disabled={!name.trim()} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  body: { flex: 1, padding: 24, justifyContent: 'space-between' },
  intro: { marginTop: 48, gap: 12 },
  title: { color: colors.ink, fontFamily: fonts.heading, fontWeight: 'bold', fontSize: 34, lineHeight: 42 },
  lead: { color: colors.muted, fontSize: 17, lineHeight: 24 },
  form: { gap: 14, paddingBottom: 8 },
  hint: { color: colors.muted, fontSize: 14, lineHeight: 20 },
});
