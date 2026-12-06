import { registerErrorMessages } from '../../api';

export const invitesKey = ['invites'] as const;

registerErrorMessages({
  invalid_phone: 'That phone number does not look right. Use the full number, e.g. 0722 123 456 or +40 722 123 456.',
  phone_taken: 'Another account already uses this phone number.',
  already_member: 'This person is already on the trip.',
  invite_not_found: 'This invitation is no longer available.',
});
