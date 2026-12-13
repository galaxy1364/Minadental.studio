import type { Appointment } from '../types/clinic';

export const CLINIC_DENTAL_UNITS = [
  'یونیت ۱ (جراحی و ایمپلنت)',
  'یونیت ۲ (اندو و ترمیمی)',
  'یونیت ۳ (پروتز و زیبایی)',
  'یونیت ۴ (جنرال و معاینه)',
] as const;

export function buildUnifiedDentalUnits(
  configuredUnits?: string[],
  existingAppointments?: Pick<Appointment, 'unitName'>[]
): string[] {
  const base =
    Array.isArray(configuredUnits) && configuredUnits.some((u) => u && u.trim())
      ? configuredUnits.map((u) => u.trim()).filter(Boolean)
      : [...CLINIC_DENTAL_UNITS];
  const seen = new Set<string>(base);
  const result = [...base];
  if (Array.isArray(existingAppointments)) {
    for (const apt of existingAppointments) {
      const u = apt.unitName?.trim();
      if (u && !seen.has(u)) {
        seen.add(u);
        result.push(u);
      }
    }
  }
  return result;
}

export function inferDefaultDentalUnit(reason?: string, unitPool?: readonly string[]): string {
  const pool = unitPool && unitPool.length > 0 ? unitPool : CLINIC_DENTAL_UNITS;
  const r = (reason || '').toLowerCase();
  if (r.includes('جراحی') || r.includes('ایمپلنت') || r.includes('هیلینگ') || r.includes('کشیدن')) {
    return pool[0];
  }
  if (r.includes('عصب') || r.includes('ترمیم') || r.includes('پست')) {
    return pool[Math.min(1, pool.length - 1)];
  }
  if (
    r.includes('روکش') ||
    r.includes('قالب') ||
    r.includes('ونیر') ||
    r.includes('لمینت') ||
    r.includes('پروتز') ||
    r.includes('فلیپر') ||
    r.includes('دست‌دندان') ||
    r.includes('پارسیل') ||
    r.includes('بریج') ||
    r.includes('بایت') ||
    r.includes('چیدن') ||
    r.includes('ریلاین') ||
    r.includes('سمان') ||
    r.includes('فریم')
  ) {
    return pool[Math.min(2, pool.length - 1)];
  }
  return pool[pool.length - 1];
}

export function resolveAppointmentUnit(
  a: Pick<Appointment, 'unitName' | 'reason'>,
  unitPool?: readonly string[]
): string {
  return a.unitName && a.unitName.trim()
    ? a.unitName.trim()
    : inferDefaultDentalUnit(a.reason, unitPool);
}
