const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const IST_TIMEZONE = 'Asia/Kolkata';

export function getTodayISTDateString(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function isValidCalendarDate(dateStr: string): boolean {
  if (!ISO_DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function addDaysToCalendarDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d) + days * MS_PER_DAY;
  return new Date(utc).toISOString().slice(0, 10);
}

export function computeStayNights(checkInDate: string, checkOutDate: string): number {
  if (!isValidCalendarDate(checkInDate) || !isValidCalendarDate(checkOutDate)) {
    return 0;
  }
  const [y1, m1, d1] = checkInDate.split('-').map(Number);
  const [y2, m2, d2] = checkOutDate.split('-').map(Number);
  const diff = Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / MS_PER_DAY);
  return diff;
}

/**
 * Backend GET /api/v1/properties/:propertyId/availability treats endDate as INCLUSIVE
 * (expandBoundedDateRange), whereas POST /api/v1/tourist/bookings/holds treats checkOutDate as EXCLUSIVE.
 * This helper maps (checkInDate, checkOutDate) -> inclusive { startDate, endDate } covering stay nights only.
 */
export function toInclusiveAvailabilityRange(
  checkInDate: string,
  checkOutDate: string
): { startDate: string; endDate: string } {
  const nights = computeStayNights(checkInDate, checkOutDate);
  if (nights <= 0) {
    throw new Error('Check-out date must be strictly after check-in date');
  }
  return {
    startDate: checkInDate,
    endDate: addDaysToCalendarDate(checkOutDate, -1),
  };
}

export function formatPaiseToINR(paise: number): string {
  const rupees = (paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `₹${rupees}`;
}

export function formatCountdownSeconds(expiresAtIso: string, nowMs: number = Date.now()): number {
  const expiresMs = new Date(expiresAtIso).getTime();
  if (Number.isNaN(expiresMs)) return 0;
  return Math.max(0, Math.floor((expiresMs - nowMs) / 1000));
}

export function formatTimerMmSs(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
