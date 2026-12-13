import {
  IST_TIMEZONE,
  MAX_BOOKING_STAY_NIGHTS,
  MAX_CALENDAR_ADVANCE_DAYS,
  MAX_CALENDAR_RANGE_DAYS,
} from '@keram/constants';
import { ValidationError } from '../../shared/errors/index.js';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function getTodayInIST(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!ISO_DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseUtcDateOnly(dateStr: string): Date {
  if (!isValidIsoDate(dateStr)) {
    throw new ValidationError(`Invalid calendar date format '${dateStr}'. Expected YYYY-MM-DD`, [
      { field: 'date', message: 'Invalid YYYY-MM-DD calendar date' },
    ]);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
}

export function formatUtcDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysToIsoDate(dateStr: string, days: number): string {
  const base = parseUtcDateOnly(dateStr);
  return formatUtcDateOnly(new Date(base.getTime() + days * MS_PER_DAY));
}

export interface BoundedDateRange {
  startDate: Date;
  endDate: Date;
  startDateStr: string;
  endDateStr: string;
  dates: Date[];
  dateStrings: string[];
  dayCount: number;
}

export function expandBoundedDateRange(
  startDateStr: string,
  endDateStr: string,
  options: {
    allowPast?: boolean;
    maxDays?: number;
    maxAdvanceDays?: number;
  } = {}
): BoundedDateRange {
  const {
    allowPast = false,
    maxDays = MAX_CALENDAR_RANGE_DAYS,
    maxAdvanceDays = MAX_CALENDAR_ADVANCE_DAYS,
  } = options;

  const startDate = parseUtcDateOnly(startDateStr);
  const endDate = parseUtcDateOnly(endDateStr);

  if (endDate.getTime() < startDate.getTime()) {
    throw new ValidationError('endDate cannot precede startDate', [
      { field: 'endDate', message: 'endDate must be on or after startDate' },
    ]);
  }

  const dayCount = Math.round((endDate.getTime() - startDate.getTime()) / MS_PER_DAY) + 1;
  if (dayCount > maxDays) {
    throw new ValidationError(`Date range cannot exceed ${maxDays} days`, [
      {
        field: 'endDate',
        message: `Maximum supported calendar range is ${maxDays} days (requested ${dayCount})`,
      },
    ]);
  }

  const todayIstStr = getTodayInIST();
  const todayIst = parseUtcDateOnly(todayIstStr);

  if (!allowPast && startDate.getTime() < todayIst.getTime()) {
    throw new ValidationError(
      `startDate (${startDateStr}) cannot be in the past relative to Asia/Kolkata (${todayIstStr})`,
      [{ field: 'startDate', message: 'Cannot modify or query availability for past dates' }]
    );
  }

  const maxAllowedFuture = new Date(todayIst.getTime() + maxAdvanceDays * MS_PER_DAY);
  if (endDate.getTime() > maxAllowedFuture.getTime()) {
    throw new ValidationError(
      `endDate cannot be more than ${maxAdvanceDays} days in the future`,
      [{ field: 'endDate', message: `Calendar horizon limited to ${maxAdvanceDays} days` }]
    );
  }

  const dates: Date[] = [];
  const dateStrings: string[] = [];
  for (let i = 0; i < dayCount; i++) {
    const dt = new Date(startDate.getTime() + i * MS_PER_DAY);
    dates.push(dt);
    dateStrings.push(formatUtcDateOnly(dt));
  }

  return {
    startDate,
    endDate,
    startDateStr,
    endDateStr,
    dates,
    dateStrings,
    dayCount,
  };
}

export interface StayNightsRange {
  checkInDate: Date;
  checkOutDate: Date;
  checkInDateStr: string;
  checkOutDateStr: string;
  nightDates: Date[];
  nightDateStrings: string[];
  nights: number;
}

/**
 * Expands a stay [checkInDate, checkOutDate) using check-in inclusive, check-out exclusive semantics.
 * E.g. Nov 10 -> Nov 13 consumes 3 nights: Nov 10, Nov 11, Nov 12.
 */
export function expandStayNightsRange(
  checkInDateStr: string,
  checkOutDateStr: string,
  options: {
    maxNights?: number;
    maxAdvanceDays?: number;
  } = {}
): StayNightsRange {
  const {
    maxNights = MAX_BOOKING_STAY_NIGHTS,
    maxAdvanceDays = MAX_CALENDAR_ADVANCE_DAYS,
  } = options;

  const checkInDate = parseUtcDateOnly(checkInDateStr);
  const checkOutDate = parseUtcDateOnly(checkOutDateStr);

  if (checkOutDate.getTime() <= checkInDate.getTime()) {
    throw new ValidationError('checkOutDate must be strictly after checkInDate', [
      { field: 'checkOutDate', message: 'Check-out date must be at least 1 night after check-in' },
    ]);
  }

  const nights = Math.round((checkOutDate.getTime() - checkInDate.getTime()) / MS_PER_DAY);
  if (nights > maxNights) {
    throw new ValidationError(`Stay duration cannot exceed ${maxNights} nights`, [
      {
        field: 'checkOutDate',
        message: `Maximum supported booking duration is ${maxNights} nights (requested ${nights})`,
      },
    ]);
  }

  const todayIstStr = getTodayInIST();
  const todayIst = parseUtcDateOnly(todayIstStr);

  if (checkInDate.getTime() < todayIst.getTime()) {
    throw new ValidationError(
      `checkInDate (${checkInDateStr}) cannot be in the past relative to Asia/Kolkata (${todayIstStr})`,
      [{ field: 'checkInDate', message: 'Check-in date cannot be in the past' }]
    );
  }

  const maxAllowedCheckOut = new Date(todayIst.getTime() + maxAdvanceDays * MS_PER_DAY);
  if (checkOutDate.getTime() > maxAllowedCheckOut.getTime()) {
    throw new ValidationError(
      `checkOutDate cannot be more than ${maxAdvanceDays} days in the future`,
      [{ field: 'checkOutDate', message: `Calendar horizon limited to ${maxAdvanceDays} days` }]
    );
  }

  const nightDates: Date[] = [];
  const nightDateStrings: string[] = [];
  for (let i = 0; i < nights; i++) {
    const dt = new Date(checkInDate.getTime() + i * MS_PER_DAY);
    nightDates.push(dt);
    nightDateStrings.push(formatUtcDateOnly(dt));
  }

  return {
    checkInDate,
    checkOutDate,
    checkInDateStr,
    checkOutDateStr,
    nightDates,
    nightDateStrings,
    nights,
  };
}
