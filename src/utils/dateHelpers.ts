/**
 * Returns YYYY-MM-DD in the user's local timezone (avoids UTC midnight date shift in IST).
 */
export function getLocalIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns YYYY-MM in the user's local timezone.
 */
export function getLocalMonthString(date: Date = new Date()): string {
  return getLocalIsoDate(date).slice(0, 7);
}
