// English wording helpers. Keep this file free of imports: tests load it in Node.

/** "1 member", "3 members". */
export function membersLabel(count: number): string {
  return count === 1 ? '1 member' : `${count} members`;
}
