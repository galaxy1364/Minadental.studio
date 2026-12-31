/**
 * MinaDental — Formal Finite State Machines (FSM) for Clinical & Financial Lifecycles
 * Enforces deterministic, legal state transitions across both PostgreSQL backend and React client.
 */

export interface StateTransitionCheckResult {
  ok: boolean;
  code?: 'INVALID_STATE_TRANSITION';
  message?: string;
}

// Follow-up tasks for missed visits are separate from active visit reminders.
export const ACTIVE_VISIT_STATUSES = ['scheduled', 'confirmed', 'arrived', 'in_progress'] as const;
export function isActiveVisit(status: string): boolean {
  return ACTIVE_VISIT_STATUSES.some(value => value === status);
}

const APPOINTMENT_TRANSITIONS: Record<string, ReadonlySet<string>> = {
  waitlist: new Set(['waitlist', 'scheduled', 'confirmed', 'arrived', 'cancelled']),
  scheduled: new Set(['scheduled', 'confirmed', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show', 'waitlist']),
  confirmed: new Set(['confirmed', 'scheduled', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show']),
  arrived: new Set(['arrived', 'in_progress', 'completed', 'cancelled', 'no_show']),
  in_progress: new Set(['in_progress', 'completed', 'arrived', 'cancelled']),
  completed: new Set(['completed', 'in_progress']),
  cancelled: new Set(['cancelled', 'scheduled', 'confirmed', 'waitlist']),
  no_show: new Set(['no_show', 'scheduled', 'confirmed', 'waitlist', 'cancelled']),
};

const FINANCIAL_TRANSITIONS: Record<string, ReadonlySet<string>> = {
  pending: new Set(['pending', 'paid', 'overdue', 'bounced', 'returned', 'cancelled', 'held_guarantee']),
  overdue: new Set(['overdue', 'pending', 'paid', 'bounced', 'returned', 'cancelled']),
  held_guarantee: new Set(['held_guarantee', 'pending', 'paid', 'returned', 'bounced', 'cancelled']),
  bounced: new Set(['bounced', 'pending', 'overdue', 'returned', 'cancelled', 'paid']),
  paid: new Set(['paid', 'returned']),
  returned: new Set(['returned', 'cancelled']),
  cancelled: new Set(['cancelled']),
};

const LAB_ORDER_TRANSITIONS: Record<string, ReadonlySet<string>> = {
  impression: new Set(['impression', 'sent', 'try_in', 'received', 'delivered', 'remake', 'cancelled']),
  sent: new Set(['impression', 'sent', 'try_in', 'received', 'delivered', 'remake', 'cancelled']),
  try_in: new Set(['try_in', 'sent', 'received', 'delivered', 'remake', 'cancelled']),
  received: new Set(['received', 'try_in', 'delivered', 'sent', 'remake']),
  remake: new Set(['remake', 'sent', 'try_in', 'received', 'delivered', 'cancelled']),
  delivered: new Set(['delivered', 'try_in', 'remake']),
  cancelled: new Set(['cancelled', 'impression', 'sent']),
};

const IMPLANT_TRANSITIONS: Record<string, ReadonlySet<string>> = {
  planned: new Set(['planned', 'surgery', 'osseointegration', 'healing', 'impression', 'lab', 'lab_order', 'delivered']),
  surgery: new Set(['planned', 'surgery', 'osseointegration', 'healing', 'impression', 'lab', 'lab_order', 'delivered']),
  osseointegration: new Set(['surgery', 'osseointegration', 'healing', 'impression', 'lab', 'lab_order', 'delivered']),
  healing: new Set(['surgery', 'osseointegration', 'healing', 'impression', 'lab', 'lab_order', 'delivered']),
  impression: new Set(['healing', 'impression', 'lab', 'lab_order', 'delivered']),
  lab: new Set(['impression', 'lab', 'lab_order', 'delivered']),
  lab_order: new Set(['impression', 'lab', 'lab_order', 'delivered']),
  delivered: new Set(['lab', 'lab_order', 'delivered']),
};

const TREATMENT_TRANSITIONS: Record<string, ReadonlySet<string>> = {
  planned: new Set(['planned', 'in_progress', 'completed', 'cancelled']),
  in_progress: new Set(['in_progress', 'planned', 'completed', 'cancelled']),
  completed: new Set(['completed', 'in_progress']),
  cancelled: new Set(['cancelled', 'planned']),
};

export type FsmEntityDomain = 'appointment' | 'financial' | 'labOrder' | 'implant' | 'treatment';

const DOMAIN_TABLES: Record<FsmEntityDomain, Record<string, ReadonlySet<string>>> = {
  appointment: APPOINTMENT_TRANSITIONS,
  financial: FINANCIAL_TRANSITIONS,
  labOrder: LAB_ORDER_TRANSITIONS,
  implant: IMPLANT_TRANSITIONS,
  treatment: TREATMENT_TRANSITIONS,
};

const DOMAIN_LABELS_FA: Record<FsmEntityDomain, string> = {
  appointment: 'نوبت',
  financial: 'سند مالی',
  labOrder: 'سفارش لابراتوار',
  implant: 'پرونده ایمپلنت',
  treatment: 'درمان',
};

/**
 * Validates that transitioning from `fromState` to `toState` is permitted by the formal FSM.
 * When `fromState` is empty/undefined (new entity creation), only checks that `toState` is a known valid state.
 */
export function validateStateTransition(
  domain: FsmEntityDomain,
  fromState: string | undefined | null,
  toState: string | undefined | null,
  opts?: { allowAdminOverride?: boolean }
): StateTransitionCheckResult {
  const table = DOMAIN_TABLES[domain];
  const next = String(toState || '').trim().toLowerCase();
  if (!next || !table[next]) {
    return {
      ok: false,
      code: 'INVALID_STATE_TRANSITION',
      message: `وضعیت «${next || 'خالی'}» برای ${DOMAIN_LABELS_FA[domain]} معتبر نیست.`,
    };
  }
  const prev = String(fromState || '').trim().toLowerCase();
  if (!prev || !table[prev]) {
    return { ok: true };
  }
  if (prev === next) {
    return { ok: true };
  }
  if (table[prev].has(next)) {
    return { ok: true };
  }
  if (opts?.allowAdminOverride) {
    return { ok: true };
  }
  return {
    ok: false,
    code: 'INVALID_STATE_TRANSITION',
    message: `انتقال وضعیت ${DOMAIN_LABELS_FA[domain]} از «${prev}» به «${next}» طبق چرخه استاندارد مجاز نیست.`,
  };
}
