import { useState } from 'react';
import { Text } from './Typography';
import { Image, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorMessage } from './api';
import { icons, InfoPanel, Pill, PillButton, Title, text } from './design';
import './features/invites/api';
import { isValidPhone } from './features/invites/phone';
import { useSession } from './session';
import { colors, layout } from './theme';
import { Brand, ErrorText, Field } from './ui';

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
          <View style={local.header}>
            <Brand />
            <Pill icon={icons.lock}>Private groups</Pill>
          </View>
          <View style={local.intro}>
            <Image accessible={false} pointerEvents="none" resizeMode="stretch" source={require('../assets/weevo/wave.png')} style={local.wave} />
            <Title size="xl">Create your account</Title>
            <Text style={[text.body, { fontSize: 16, lineHeight: 23 }]}>Your group trip, in one place. Budgets and votes stay anonymous to the group.</Text>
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
            <InfoPanel icon={icons.lock} tone="notice">
              Friends invite you to their trips by your phone number. Only you can see it. No password: your phone remembers who you are.
            </InfoPanel>
            {error && <ErrorText>{error}</ErrorText>}
            <PillButton title="Continue" size="lg" onPress={() => void submit()} busy={busy} disabled={!name.trim() || !isValidPhone(phone)} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  body: { flex: 1 },
  scroll: { padding: layout.gutter, width: '100%', maxWidth: layout.maxWidth, alignSelf: 'center', gap: 20, flexGrow: 1, justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  intro: { overflow: 'hidden', backgroundColor: colors.peach, borderRadius: layout.radius, paddingHorizontal: 20, paddingVertical: 24, gap: 10 },
  wave: { position: 'absolute', top: 0, right: 0, width: 96, height: 25 },
  form: { gap: 14, paddingBottom: 8 },
});
