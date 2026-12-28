/**
 * MinaDental — Strict API Boundary Request Schema Validator
 * Zero-dependency deterministic schema validation at Express HTTP boundaries
 * to block malformed payloads, prototype pollution keys, and unbounded field sizes.
 */

import { isValidIranianMobile, normalizeIranianMobile, toAsciiDigits } from '../utils/iranValidation.ts';
import { isValidJalaliDateKeyPure } from './clinicRules.ts';

export interface SchemaValidationResult<T> {
  ok: true;
  data: T;
}

export interface SchemaValidationError {
  ok: false;
  error: string;
}

export type SchemaResult<T> = SchemaValidationResult<T> | SchemaValidationError;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function hasPrototypePollutionKey(obj: unknown, depth = 0): boolean {
  if (!obj || typeof obj !== 'object' || depth > 8) return false;
  if (Array.isArray(obj)) {
    return obj.some((item) => hasPrototypePollutionKey(item, depth + 1));
  }
  for (const key of Object.keys(obj as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    const val = (obj as Record<string, unknown>)[key];
    if (val && typeof val === 'object' && hasPrototypePollutionKey(val, depth + 1)) {
      return true;
    }
  }
  return false;
}

export interface ValidatedEntityUpsertRequest {
  entityType: string;
  record: Record<string, unknown>;
  expectedUpdatedAt?: string;
}

const MAX_STRING_ID_LEN = 128;

export function validateEntityUpsertPayload(
  body: unknown,
  validTypes: ReadonlySet<string>
): SchemaResult<ValidatedEntityUpsertRequest> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'ساختار بدنه درخواست نامعتبر است.' };
  }
  if (hasPrototypePollutionKey(body)) {
    return { ok: false, error: 'کلیدهای غیرمجاز در بدنه درخواست شناسایی شد.' };
  }
  const raw = body as Record<string, unknown>;
  const entityType = typeof raw.entityType === 'string' ? raw.entityType.trim() : '';
  if (!entityType || !validTypes.has(entityType)) {
    return { ok: false, error: 'نوع رکورد نامعتبر است.' };
  }
  const record = raw.record;
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return { ok: false, error: 'اطلاعات رکورد نامعتبر است.' };
  }
  const recObj = record as Record<string, unknown>;
  const id = typeof recObj.id === 'string' ? recObj.id.trim() : '';
  if (!id || id.length > MAX_STRING_ID_LEN) {
    return { ok: false, error: 'شناسه رکورد (id) الزامی و حداکثر ۱۲۸ کاراکتر است.' };
  }
  const expectedUpdatedAt =
    typeof raw.expectedUpdatedAt === 'string' && raw.expectedUpdatedAt.trim().length > 0
      ? raw.expectedUpdatedAt.trim().slice(0, 64)
      : undefined;

  return {
    ok: true,
    data: {
      entityType,
      record: recObj,
      expectedUpdatedAt,
    },
  };
}

export interface ValidatedPublicBookingRequest {
  fullName: string;
  phone: string;
  doctorName: string;
  dateKey: string;
  time: string;
  reason: string;
  notes?: string;
}

export function validatePublicBookingPayload(
  body: unknown
): SchemaResult<ValidatedPublicBookingRequest> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'ساختار درخواست رزرو نامعتبر است.' };
  }
  if (hasPrototypePollutionKey(body)) {
    return { ok: false, error: 'کلیدهای غیرمجاز در درخواست رزرو شناسایی شد.' };
  }
  const raw = body as Record<string, unknown>;
  const fullName = typeof raw.fullName === 'string' ? raw.fullName.trim().slice(0, 120) : '';
  const rawPhone = typeof raw.phone === 'string' ? raw.phone.trim().slice(0, 24) : '';
  const phone = normalizeIranianMobile(rawPhone);
  const doctorName = typeof raw.doctorName === 'string' ? raw.doctorName.trim().slice(0, 80) : '';
  const rawDateKey = typeof raw.dateKey === 'string' ? raw.dateKey.trim().slice(0, 16) : '';
  const dateKey = toAsciiDigits(rawDateKey).replace(/\//g, '-');
  const rawTime = typeof raw.time === 'string' ? raw.time.trim().slice(0, 8) : '';
  const asciiTime = toAsciiDigits(rawTime);
  const timeMatch = asciiTime.match(/^(\d{1,2}):(\d{2})$/);
  const time = timeMatch
    ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`
    : asciiTime;
  const reason =
    typeof raw.reason === 'string' && raw.reason.trim()
      ? raw.reason.trim().slice(0, 140)
      : 'معاینه و مشاوره';
  const notes = typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 300) : undefined;

  const realNameLetters = (fullName.match(/\p{L}/gu) || []).length;
  if (fullName.length < 3 || realNameLetters < 2) {
    return { ok: false, error: 'لطفاً نام و نام خانوادگی کامل را وارد کنید.' };
  }
  if (!phone || !isValidIranianMobile(phone)) {
    return { ok: false, error: 'شماره موبایل معتبر ۱۱ رقمی (با ۰۹) وارد کنید.' };
  }
  if (!dateKey || !isValidJalaliDateKeyPure(dateKey)) {
    return { ok: false, error: 'تاریخ شمسی انتخابی نامعتبر است.' };
  }
  const hour = timeMatch ? Number(timeMatch[1]) : -1;
  const minute = timeMatch ? Number(timeMatch[2]) : -1;
  if (!timeMatch || hour < 6 || hour > 23 || minute < 0 || minute > 59) {
    return { ok: false, error: 'ساعت نوبت انتخابی نامعتبر است.' };
  }

  return {
    ok: true,
    data: { fullName, phone, doctorName, dateKey, time, reason, notes },
  };
}
