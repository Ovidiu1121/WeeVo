import { useState } from 'react';
import { Text } from './Typography';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from './api';
import './features/invites/api';
import { isValidPhone } from './features/invites/phone';
import { useSession } from './session';
import { colors, fonts } from './theme';
import { Brand, Button, ErrorText, Field } from './ui';

/** First launch: "Create your account" with a name and a phone number (friends invite you by it). No password, no SMS code (yet). */
export function WelcomeScreen() {
  const { signIn } = useSession();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!name.trim() || !isValidPhone(phone) || busy) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(name.trim(), phone.trim());
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={local.screen}>
      <KeyboardAvoidingView behavior="padding" style={local.body}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={local.scroll}>
        <Brand />
        <View style={local.intro}>
          <Text accessibilityRole="header" style={local.title}>Create your account</Text>
          <Text style={local.lead}>Your group trip, in one place. Budgets and votes stay anonymous to the group.</Text>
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
            returnKeyType="next"
          />
          <Field
            label="Your phone number"
            placeholder="e.g. 0722 123 456"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            maxLength={40}
            returnKeyType="done"
            onSubmitEditing={() => void submit()}
          />
          <Text style={local.hint}>
            Friends invite you to their trips by your phone number. Only you can see it. No password: your phone remembers who you are.
          </Text>
          {error && <ErrorText>{error}</ErrorText>}
          <Button title="Continue" onPress={() => void submit()} busy={busy} disabled={!name.trim() || !isValidPhone(phone)} />
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  body: { flex: 1 },
  scroll: { padding: 20, width: '100%', maxWidth: 620, alignSelf: 'center', gap: 20, flexGrow: 1, justifyContent: 'center' },
  intro: { backgroundColor: colors.peach, borderRadius: 24, padding: 20, gap: 8 },
  title: { color: colors.ink, fontFamily: fonts.heading, fontWeight: 'bold', fontSize: 34, lineHeight: 42 },
  lead: { color: colors.muted, fontSize: 17, lineHeight: 24 },
  form: { gap: 14, paddingBottom: 8 },
  hint: { color: colors.muted, fontSize: 14, lineHeight: 20 },
});
