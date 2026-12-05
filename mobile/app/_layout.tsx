import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiError } from '../src/api';
import { IncomingShare } from '../src/features/chat/IncomingShare';
import { useRegisterPushToken } from '../src/features/polls/pushToken';
import { SessionProvider, useSession } from '../src/session';
import { colors } from '../src/theme';
import { WelcomeScreen } from '../src/WelcomeScreen';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      // Retrying a 4xx (wrong code, not a member, expired session) can't help.
      retry: (failures, error) =>
        failures < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
});

function Navigation() {
  const { session, loading } = useSession();
  useRegisterPushToken(session?.token); // own build only; poll reminders as real push
  if (loading) return null;
  // No guest session yet: ask for a name first. An invite link opened meanwhile stays the current route.
  if (!session) return <WelcomeScreen />;
  return (
    <>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.paper },
          headerTintColor: colors.ink,
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: colors.paper },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Excursiile mele' }} />
        <Stack.Screen name="new-trip" options={{ title: 'Excursie nouă' }} />
        <Stack.Screen name="join/index" options={{ title: 'Intră cu un cod' }} />
        <Stack.Screen name="join/[code]" options={{ title: 'Invitație' }} />
        <Stack.Screen name="trip/[id]/index" options={{ title: '' }} />
        <Stack.Screen name="trip/[id]/feed" options={{ headerShown: false }} />
      </Stack>
      {/* Links shared from TikTok into the app (chat feature). */}
      <IncomingShare />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <StatusBar barStyle="dark-content" />
          <Navigation />
        </SessionProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
