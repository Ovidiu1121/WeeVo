// Romanian wording helpers. Keep this file free of imports: tests load it in Node.

/** "1 membru", "3 membri", "20 de membri" (Romanian adds "de" after 20–99 and round hundreds). */
export function membersLabel(count: number): string {
  if (count === 1) return '1 membru';
  const lastTwo = count % 100;
  return count !== 0 && (lastTwo === 0 || lastTwo >= 20) ? `${count} de membri` : `${count} membri`;
}
