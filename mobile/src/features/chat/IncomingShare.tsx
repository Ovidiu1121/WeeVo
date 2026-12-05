import { useQueryClient } from '@tanstack/react-query';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { router } from 'expo-router';
import { useIncomingShare } from 'expo-sharing';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { endpoints, errorMessage } from '../../api';
import { colors, fonts } from '../../theme';
import { findTikTokUrl } from '../../tiktok';
import { Button, Muted } from '../../ui';
import { chatHref, sharedText, shareTarget, type ShareTrip } from './shareText';

/** Rendered by the root layout while signed in. Receives a link shared from TikTok (Android share
 * intent, own build only), lets the user pick the trip and opens its chat with the link in the input. */
export function IncomingShare() {
  let inExpoGo = true;
  try {
    inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
  } catch {
    // unknown environment: stay off
  }
  // useIncomingShare calls native code while rendering; Expo Go doesn't receive shares anyway.
  if (inExpoGo) return null;
  return (
    <Quiet>
      <ShareReceiver />
    </Quiet>
  );
}

/** Renders nothing instead of crashing the app when receiving a share fails. */
class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    // the app keeps working; the link can still be pasted in the chat by hand
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

type Sheet =
  | { kind: 'choose'; url: string; trips: ShareTrip[] }
  | { kind: 'notice'; title: string; message: string };

const NOT_TIKTOK: Sheet = {
  kind: 'notice',
  title: 'Nu e un link TikTok',
  message: 'Trimite un link TikTok: în TikTok apasă Distribuie pe clip și alege aplicația noastră.',
};
const NO_TRIPS: Sheet = {
  kind: 'notice',
  title: 'Încă n-ai nicio excursie',
  message: 'Creează o excursie sau intră cu un cod de invitație, apoi trimite din nou clipul din TikTok.',
};
const CANT_OPEN: Sheet = {
  kind: 'notice',
  title: 'Nu am putut deschide chatul',
  message: 'Deschide excursia și lipește linkul în chat.',
};

/** Navigates without ever throwing (e.g. before the navigator is ready); false when it failed. */
function go(href: string): boolean {
  try {
    router.navigate(href);
    return true;
  } catch {
    return false;
  }
}

function ShareReceiver() {
  const { sharedPayloads, clearSharedPayloads } = useIncomingShare();
  const queryClient = useQueryClient();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const handled = useRef('');

  let text = '';
  try {
    text = sharedText(sharedPayloads ?? []);
  } catch {
    text = '';
  }

  useEffect(() => {
    if (!text) {
      handled.current = ''; // cleared: the same link shared again later counts as new
      return;
    }
    if (handled.current === text) return;
    handled.current = text;

    const clear = () => {
      try {
        clearSharedPayloads();
      } catch {
        // nothing left to clean up
      }
    };
    const url = findTikTokUrl(text);
    if (!url) {
      setSheet(NOT_TIKTOK);
      clear();
      return;
    }
    queryClient
      .fetchQuery({ queryKey: ['trips'], queryFn: endpoints.myTrips, staleTime: 0 })
      .then(trips => {
        const target = shareTarget(trips);
        if (target.kind === 'chat') {
          setSheet(go(chatHref(target.tripId, url)) ? null : CANT_OPEN);
        } else if (target.kind === 'choose') {
          setSheet({ kind: 'choose', url, trips: target.trips });
        } else {
          go('/');
          setSheet(NO_TRIPS);
        }
      })
      .catch((error: unknown) => {
        setSheet({ kind: 'notice', title: 'Nu am putut încărca excursiile', message: errorMessage(error) });
      })
      .finally(clear);
  }, [text, clearSharedPayloads, queryClient]);

  if (!sheet) return null;
  const close = () => setSheet(null);
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View style={local.backdrop}>
        <View style={local.sheet} accessibilityViewIsModal>
          {sheet.kind === 'notice' ? (
            <>
              <Text accessibilityRole="header" style={local.title}>{sheet.title}</Text>
              <Muted>{sheet.message}</Muted>
              <Button title="Am înțeles" onPress={close} />
            </>
          ) : (
            <>
              <Text accessibilityRole="header" style={local.title}>În ce excursie trimiți clipul?</Text>
              <Text numberOfLines={1} style={local.link}>{sheet.url}</Text>
              <ScrollView style={local.list} contentContainerStyle={local.listContent}>
                {sheet.trips.map(trip => (
                  <Pressable
                    key={trip.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Trimite clipul în chatul excursiei ${trip.name}`}
                    onPress={() => setSheet(go(chatHref(trip.id, sheet.url)) ? null : CANT_OPEN)}
                    style={({ pressed }) => [local.trip, pressed && local.pressed]}
                  >
                    <Text style={local.tripName}>{trip.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Button title="Renunță" variant="secondary" onPress={close} />
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const local = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(20, 34, 29, 0.55)', justifyContent: 'center', padding: 20 },
  sheet: { backgroundColor: colors.paper, borderRadius: 20, padding: 20, gap: 12, maxHeight: '80%' },
  title: { color: colors.ink, fontSize: 22, fontFamily: fonts.heading, fontWeight: 'bold' },
  link: { color: colors.muted, fontSize: 14 },
  list: { flexGrow: 0 },
  listContent: { gap: 8 },
  trip: {
    minHeight: 52,
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderColor: colors.rule,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
  },
  tripName: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  pressed: { opacity: 0.8 },
});
