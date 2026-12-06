// Pure helpers for phone numbers and the SMS invite (no React, so tests can import them).

/** Same rules as the backend (brief §16.1): the server has the final say, this only guards the button. */
export function normalizePhone(raw: string): string | null {
  let text = raw.trim().replace(/[\s\-.()]/g, '');
  if (text.startsWith('00')) text = '+' + text.slice(2);
  else if (text.startsWith('0')) text = '+40' + text.slice(1);
  return /^\+[1-9]\d{7,14}$/.test(text) ? text : null;
}

export function isValidPhone(raw: string): boolean {
  return normalizePhone(raw) !== null;
}

export function inviteSmsText(tripName: string, inviteUrl: string): string {
  return `Join me on our trip "${tripName}" on WeeVo: ${inviteUrl}`;
}

/** The link that opens the phone's SMS app with the invite typed in. */
export function smsUrl(phone: string, text: string): string {
  return `sms:${phone}?body=${encodeURIComponent(text)}`;
}

export function inviteTitle(inviterName: string, tripName: string): string {
  return `${inviterName} invited you to ${tripName}`;
}
