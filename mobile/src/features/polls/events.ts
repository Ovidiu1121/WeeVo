import type { LiveEvent } from '../../live';
import type { FeatureEventContext } from '../events';
import { showPollReminder } from './notifications';
import { newPollNotice, reminderBody } from './rules';

/** Live events of this feature. The trip screen already refetches every ['trip', id, ...] query,
 * so the polls refresh by themselves; here only what the user should notice. */
export function onPollsEvent(event: LiveEvent, { tripId, notify }: FeatureEventContext) {
  if (event.type === 'poll_created') {
    notify(newPollNotice(event.question));
  } else if (event.type === 'poll_reminder') {
    // Sent only to the people who haven't voted yet.
    const question = typeof event.question === 'string' ? event.question : '';
    const deadline = typeof event.deadline === 'string' ? event.deadline : '';
    const body = reminderBody(question, deadline, Date.now());
    notify(`Mai ai de votat: ${body}`);
    void showPollReminder({ tripId, pollId: Number(event.poll_id), title: 'Mai ai de votat', body });
  } else if (event.type === 'poll_closed') {
    notify('Un vot s-a închis. Rezultatul e la Voturi.');
  }
}
