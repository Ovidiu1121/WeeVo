import Constants from 'expo-constants';
import { isRunningInExpoGo } from 'expo';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { api } from '../../api';
import { hasNotificationPermission } from './notifications';
import { easProjectId } from './rules';

// Real push for poll reminders (the server pushes to non-voters with a token). Only our own build can
// receive it: in Expo Go the reminders keep arriving over the live connection (notifications.ts).

const registered = new Set<string>();

async function registerPushToken(sessionToken: string) {
  if (registered.has(sessionToken) || isRunningInExpoGo()) return;
  const projectId = easProjectId(Constants.expoConfig);
  if (!projectId) return; // no `eas init` yet: no Expo push token
  if (!(await hasNotificationPermission())) return;
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  await api<void>('/me/push-token', { method: 'PUT', body: { push_token: data } });
  registered.add(sessionToken);
}

/** Sends this phone's Expo push token to the backend once per session. Never throws: without
 * FCM credentials, permission or network the app works as before, with in-app reminders. */
export function useRegisterPushToken(sessionToken: string | undefined) {
  useEffect(() => {
    if (!sessionToken) return;
    registerPushToken(sessionToken).catch(() => undefined);
  }, [sessionToken]);
}
