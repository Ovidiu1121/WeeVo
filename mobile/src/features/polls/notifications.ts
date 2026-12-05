import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';

// Reminders arrive over the live connection and the app shows them itself as local notifications:
// that works in Expo Go too, where real push doesn't (PROGRESS.md, "Reminders without our own build").

const CHANNEL_ID = 'poll-reminders';
let ready = false;
let permission: Promise<boolean> | null = null;

/** Shows our notifications while the app is open too, and opens the poll when one is tapped.
 * Safe to call many times. */
export function setUpPollNotifications() {
  if (ready) return;
  ready = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    Notifications.addNotificationResponseReceivedListener(response => {
      const data = response.notification.request.content.data ?? {};
      const tripId = Number(data.tripId);
      const pollId = Number(data.pollId);
      if (Number.isInteger(tripId) && Number.isInteger(pollId)) router.push(`/trip/${tripId}/polls/${pollId}`);
    });
  } catch {
    // Notifications unavailable: the notice on the trip screen still tells the user.
  }
}

/** Asks for permission once per app run (Android 13+ needs a channel before it can ask). */
export function hasNotificationPermission(): Promise<boolean> {
  permission ??= (async () => {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Remindere pentru voturi',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  })().catch(() => false);
  return permission;
}

export async function showPollReminder(reminder: { tripId: number; pollId: number; title: string; body: string }) {
  setUpPollNotifications();
  if (!(await hasNotificationPermission())) return;
  try {
    await Notifications.scheduleNotificationAsync({
      content: { title: reminder.title, body: reminder.body, data: { tripId: reminder.tripId, pollId: reminder.pollId } },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null, // right away
    });
  } catch {
    // Best effort, like the server's push.
  }
}
