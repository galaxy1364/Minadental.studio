/**
 * MinaDental — Global Operation Trust & State Machine (V4 Section 4)
 * Pure isomorphic module shared across UI components, context flows, and automated tests.
 * Enforces:
 * 1) Single canonical 17-state model for every write / save / sync operation.
 * 2) Zero false success: `SERVER_CONFIRMED` and `SUCCESS` are ONLY valid after real server confirmation.
 * 3) Zero blind retry on `UNKNOWN_OUTCOME` or `CONFLICT` (must reconcile / read state first).
 * 4) Accessible metadata (semantic tone + icon key + clear Persian label + next safe action).
 */

export type OperationTrustState =
  | 'IDLE'
  | 'EDITING'
  | 'DRAFT_SAVED'
  | 'VALIDATING'
  | 'SUBMITTING'
  | 'LOCAL_COMMITTED'
  | 'PENDING_SYNC'
  | 'SYNCING'
  | 'SERVER_CONFIRMED'
  | 'SUCCESS'
  | 'VALIDATION_ERROR'
  | 'RETRYABLE_ERROR'
  | 'UNKNOWN_OUTCOME'
  | 'CONFLICT'
  | 'FAILED'
  | 'RECOVERED'
  | 'CANCELLED';

export const ALL_OPERATION_TRUST_STATES: readonly OperationTrustState[] = [
  'IDLE',
  'EDITING',
  'DRAFT_SAVED',
  'VALIDATING',
  'SUBMITTING',
  'LOCAL_COMMITTED',
  'PENDING_SYNC',
  'SYNCING',
  'SERVER_CONFIRMED',
  'SUCCESS',
  'VALIDATION_ERROR',
  'RETRYABLE_ERROR',
  'UNKNOWN_OUTCOME',
  'CONFLICT',
  'FAILED',
  'RECOVERED',
  'CANCELLED',
] as const;

export type OperationTrustTone =
  | 'neutral'
  | 'info'
  | 'pending'
  | 'success'
  | 'warning'
  | 'danger'
  | 'conflict';

export type OperationTrustIconKey =
  | 'idle'
  | 'edit'
  | 'draft'
  | 'spinner'
  | 'local'
  | 'cloud_wait'
  | 'check'
  | 'alert'
  | 'unknown'
  | 'conflict'
  | 'error'
  | 'recovered'
  | 'cancelled';

export interface OperationTrustMeta {
  state: OperationTrustState;
  label: string;
  description: string;
  tone: OperationTrustTone;
  icon: OperationTrustIconKey;
  isFinalConfirmed: boolean;
  requiresUserReview: boolean;
  allowsBlindRetry: boolean;
}

export const OPERATION_TRUST_META: Record<OperationTrustState, OperationTrustMeta> = {
  IDLE: {
    state: 'IDLE',
    label: 'آماده ثبت',
    description: 'هیچ عملیات در حال اجرایی وجود ندارد.',
    tone: 'neutral',
    icon: 'idle',
    isFinalConfirmed: false,
    requiresUserReview: false,
    allowsBlindRetry: false,
  },
  EDITING: {
    state: 'EDITING',
    label: 'در حال ویرایش',
    description: 'تغییرات شما هنوز ذخیره نشده است.',
    tone: 'info',
    icon: 'edit',
    isFinalConfirmed: false,
    requiresUserReview: false,
    allowsBlindRetry: false,
  },
  DRAFT_SAVED: {
    state: 'DRAFT_SAVED',
    label: 'پیش‌نویس ذخیره شد',
    description: 'اطلاعات موقتاً روی دستگاه ذخیره شده و هنوز ثبت نهایی نشده است.',
    tone: 'info',
    icon: 'draft',
    isFinalConfirmed: false,
    requiresUserReview: false,
    allowsBlindRetry: false,
  },
  VALIDATING: {
    state: 'VALIDATING',
    label: 'در حال بررسی اطلاعات',
    description: 'اعتبارسنجی فیلدها و قوانین تداخل انجام می‌شود.',
    tone: 'pending',
    icon: 'spinner',
    isFinalConfirmed: false,
    requiresUserReview: false,
    allowsBlindRetry: false,
  },
  SUBMITTING: {
    state: 'SUBMITTING',
    label: 'در حال ارسال',
    description: 'درخواست در حال ذخیره است؛ صفحه را نبندید.',
    tone: 'pending',
    icon: 'spinner',
    isFinalConfirmed: false,
    requiresUserReview: false,
    allowsBlindRetry: false,
  },
  LOCAL_COMMITTED: {
    state: 'LOCAL_COMMITTED',
    label: 'ذخیره محلی انجام شد',
    description: 'روی حافظه امن دستگاه ثبت شده، اما هنوز تأیید سرور دریافت نشده است.',
    tone: 'info',
    icon: 'local',
    isFinalConfirmed: false,
    requiresUserReview: false,
    allowsBlindRetry: false,
  },
  PENDING_SYNC: {
    state: 'PENDING_SYNC',
    label: 'در صف همگام‌سازی',
    description: 'تغییر روی دستگاه محفوظ است و با برقراری ارتباط به سرور ارسال می‌شود.',
    tone: 'warning',
    icon: 'cloud_wait',
    isFinalConfirmed: false,
    requiresUserReview: false,
    allowsBlindRetry: false,
  },
  SYNCING: {
    state: 'SYNCING',
    label: 'در حال همگام‌سازی با سرور',
    description: 'تغییرات صف آفلاین در حال ارسال و تطبیق با سرور هستند.',
    tone: 'pending',
    icon: 'spinner',
    isFinalConfirmed: false,
    requiresUserReview: false,
    allowsBlindRetry: false,
  },
  SERVER_CONFIRMED: {
    state: 'SERVER_CONFIRMED',
    label: 'تأیید‌شده توسط سرور',
    description: 'تغییر در سرور مرکزی ثبت و تأیید نهایی شد.',
    tone: 'success',
    icon: 'check',
    isFinalConfirmed: true,
    requiresUserReview: false,
    allowsBlindRetry: false,
  },
  SUCCESS: {
    state: 'SUCCESS',
    label: 'ثبت نهایی موفق',
    description: 'عملیات با تأیید نهایی سرور تکمیل شد.',
    tone: 'success',
    icon: 'check',
    isFinalConfirmed: true,
    requiresUserReview: false,
    allowsBlindRetry: false,
  },
  VALIDATION_ERROR: {
    state: 'VALIDATION_ERROR',
    label: 'نیاز به اصلاح اطلاعات',
    description: 'برخی فیلدهای الزامی یا قواعد بالینی کامل یا معتبر نیستند.',
    tone: 'warning',
    icon: 'alert',
    isFinalConfirmed: false,
    requiresUserReview: true,
    allowsBlindRetry: false,
  },
  RETRYABLE_ERROR: {
    state: 'RETRYABLE_ERROR',
    label: 'خطای موقت — قابل تلاش مجدد',
    description: 'به دلیل قطع موقت ارتباط، عملیات ارسال نشد و می‌توانید دوباره تلاش کنید.',
    tone: 'warning',
    icon: 'alert',
    isFinalConfirmed: false,
    requiresUserReview: true,
    allowsBlindRetry: true,
  },
  UNKNOWN_OUTCOME: {
    state: 'UNKNOWN_OUTCOME',
    label: 'نتیجه نامشخص — نیاز به بررسی',
    description:
      'پاسخ سرور دریافت نشد؛ پیش از ثبت دوباره، وضعیت پرونده/نوبت را بررسی کنید تا داده تکراری ساخته نشود.',
    tone: 'conflict',
    icon: 'unknown',
    isFinalConfirmed: false,
    requiresUserReview: true,
    allowsBlindRetry: false,
  },
  CONFLICT: {
    state: 'CONFLICT',
    label: 'تعارض نسخه',
    description: 'این رکورد هم‌زمان در جای دیگری تغییر کرده است. ابتدا تعارض را بررسی کنید.',
    tone: 'conflict',
    icon: 'conflict',
    isFinalConfirmed: false,
    requiresUserReview: true,
    allowsBlindRetry: false,
  },
  FAILED: {
    state: 'FAILED',
    label: 'عملیات ناموفق',
    description: 'ذخیره انجام نشد و تغییری روی سرور ثبت نشده است.',
    tone: 'danger',
    icon: 'error',
    isFinalConfirmed: false,
    requiresUserReview: true,
    allowsBlindRetry: false,
  },
  RECOVERED: {
    state: 'RECOVERED',
    label: 'بازیابی‌شده از صف یا پیش‌نویس',
    description: 'وضعیت قبلی بازیابی شد؛ برای اطمینان تغییرات را مرور کنید.',
    tone: 'info',
    icon: 'recovered',
    isFinalConfirmed: false,
    requiresUserReview: true,
    allowsBlindRetry: false,
  },
  CANCELLED: {
    state: 'CANCELLED',
    label: 'لغو شد',
    description: 'عملیات توسط کاربر لغو شد و تغییری اعمال نگردید.',
    tone: 'neutral',
    icon: 'cancelled',
    isFinalConfirmed: false,
    requiresUserReview: false,
    allowsBlindRetry: false,
  },
};

export const LEGAL_OPERATION_TRANSITIONS: Readonly<
  Record<OperationTrustState, readonly OperationTrustState[]>
> = {
  IDLE: ['EDITING', 'DRAFT_SAVED', 'VALIDATING', 'SUBMITTING', 'RECOVERED', 'CANCELLED'],
  EDITING: ['DRAFT_SAVED', 'VALIDATING', 'CANCELLED', 'IDLE'],
  DRAFT_SAVED: ['EDITING', 'VALIDATING', 'SUBMITTING', 'RECOVERED', 'CANCELLED', 'IDLE'],
  VALIDATING: ['VALIDATION_ERROR', 'SUBMITTING', 'CANCELLED', 'EDITING'],
  SUBMITTING: [
    'LOCAL_COMMITTED',
    'PENDING_SYNC',
    'SERVER_CONFIRMED',
    'RETRYABLE_ERROR',
    'UNKNOWN_OUTCOME',
    'CONFLICT',
    'FAILED',
    'CANCELLED',
  ],
  LOCAL_COMMITTED: ['PENDING_SYNC', 'SYNCING', 'SERVER_CONFIRMED', 'CONFLICT', 'FAILED'],
  PENDING_SYNC: ['SYNCING', 'SERVER_CONFIRMED', 'CONFLICT', 'RETRYABLE_ERROR', 'UNKNOWN_OUTCOME', 'RECOVERED'],
  SYNCING: ['SERVER_CONFIRMED', 'PENDING_SYNC', 'CONFLICT', 'RETRYABLE_ERROR', 'UNKNOWN_OUTCOME', 'FAILED'],
  SERVER_CONFIRMED: ['SUCCESS', 'EDITING', 'IDLE'],
  SUCCESS: ['IDLE', 'EDITING'],
  VALIDATION_ERROR: ['EDITING', 'DRAFT_SAVED', 'VALIDATING', 'CANCELLED'],
  RETRYABLE_ERROR: ['SUBMITTING', 'SYNCING', 'PENDING_SYNC', 'RECOVERED', 'CANCELLED', 'EDITING'],
  UNKNOWN_OUTCOME: ['SYNCING', 'SERVER_CONFIRMED', 'CONFLICT', 'RECOVERED', 'FAILED', 'EDITING'],
  CONFLICT: ['RECOVERED', 'EDITING', 'SUBMITTING', 'CANCELLED', 'IDLE'],
  FAILED: ['EDITING', 'DRAFT_SAVED', 'RECOVERED', 'CANCELLED', 'IDLE'],
  RECOVERED: ['EDITING', 'VALIDATING', 'PENDING_SYNC', 'SYNCING', 'SERVER_CONFIRMED', 'IDLE'],
  CANCELLED: ['IDLE', 'EDITING', 'DRAFT_SAVED'],
};

export function canTransitionOperationTrust(
  from: OperationTrustState,
  to: OperationTrustState
): boolean {
  if (from === to) return true;
  return LEGAL_OPERATION_TRANSITIONS[from].includes(to);
}

export function transitionOperationTrust(
  from: OperationTrustState,
  to: OperationTrustState
): { ok: true; next: OperationTrustState } | { ok: false; reason: string; stayed: OperationTrustState } {
  if (canTransitionOperationTrust(from, to)) {
    return { ok: true, next: to };
  }
  return {
    ok: false,
    reason: `انتقال نامعتبر از وضعیت «${OPERATION_TRUST_META[from].label}» به «${OPERATION_TRUST_META[to].label}» مجاز نیست.`,
    stayed: from,
  };
}

/**
 * Only returns true after real server confirmation (`SERVER_CONFIRMED` or `SUCCESS`).
 * `LOCAL_COMMITTED` and `PENDING_SYNC` MUST NOT be surfaced as final success!
 */
export function shouldShowSuccessBadge(state: OperationTrustState): boolean {
  return state === 'SERVER_CONFIRMED' || state === 'SUCCESS';
}

/**
 * Strictly forbids blind retry when outcome is uncertain (`UNKNOWN_OUTCOME`),
 * conflicted (`CONFLICT`), already confirmed, or awaiting validation fixes.
 */
export function canBlindlyRetryOperation(state: OperationTrustState): boolean {
  return OPERATION_TRUST_META[state].allowsBlindRetry;
}

export type ClinicWriteOutcome =
  | 'ok'
  | 'offline_queued'
  | 'conflict'
  | 'forbidden'
  | 'timeout'
  | 'network_error'
  | 'validation_error'
  | 'cancelled';

/**
 * Maps real persistence/sync outcomes into canonical OperationTrustState.
 * Network timeouts after sending a request MUST map to `UNKNOWN_OUTCOME` (not `RETRYABLE_ERROR`)
 * because the server may already have committed the record.
 */
export function mapWriteOutcomeToTrustState(
  outcome: ClinicWriteOutcome,
  options?: { serverAuthoritative?: boolean }
): OperationTrustState {
  switch (outcome) {
    case 'ok':
      return options?.serverAuthoritative === false ? 'LOCAL_COMMITTED' : 'SERVER_CONFIRMED';
    case 'offline_queued':
      return 'PENDING_SYNC';
    case 'conflict':
      return 'CONFLICT';
    case 'forbidden':
      return 'FAILED';
    case 'timeout':
      return 'UNKNOWN_OUTCOME';
    case 'network_error':
      return 'RETRYABLE_ERROR';
    case 'validation_error':
      return 'VALIDATION_ERROR';
    case 'cancelled':
      return 'CANCELLED';
  }
}

export function getOperationTrustMeta(state: OperationTrustState): OperationTrustMeta {
  return OPERATION_TRUST_META[state];
}

/**
 * Shared error classifier mapping thrown errors from ClinicContext/SQL writes
 * into canonical OperationTrustState without ever misclassifying timeouts or conflicts
 * as safe blind-retry errors.
 */
export function classifyOperationErrorToTrustState(err: unknown): {
  state: OperationTrustState;
  message: string;
} {
  const msg = err instanceof Error ? err.message : String(err || '');
  if (msg === 'CANCELLED') {
    return { state: 'CANCELLED', message: 'عملیات توسط کاربر لغو شد.' };
  }
  if (msg === 'CONFLICT_STALE_VERSION' || /conflict/i.test(msg)) {
    return {
      state: 'CONFLICT',
      message: 'تعارض نسخه رخ داد — این رکورد در جای دیگری تغییر کرده است. ابتدا تعارض را بررسی کنید.',
    };
  }
  if (msg === 'FORBIDDEN_ADMIN_ONLY_EDIT' || /forbidden|unauthorized/i.test(msg)) {
    return {
      state: 'FAILED',
      message: 'دسترسی کافی برای انجام این تغییر ندارید.',
    };
  }
  if (/timeout|aborted|timed out/i.test(msg)) {
    return {
      state: 'UNKNOWN_OUTCOME',
      message:
        'پاسخ سرور دریافت نشد (نتیجه نامشخص). پیش از ثبت دوباره، فهرست رکوردها را بررسی کنید تا تکراری ثبت نشود.',
    };
  }
  if (/network|failed to fetch|offline/i.test(msg)) {
    return {
      state: 'RETRYABLE_ERROR',
      message: 'ارتباط با سرور موقتاً برقرار نشد. پس از بررسی اتصال می‌توانید دوباره تلاش کنید.',
    };
  }
  return {
    state: 'FAILED',
    message: 'ذخیره عملیات تکمیل نشد. لطفاً اطلاعات را بررسی کرده و دوباره تلاش کنید.',
  };
}

/**
 * Determines trust state immediately after a local/optimistic ClinicContext write resolves.
 * Never falsely returns SERVER_CONFIRMED unless explicitly confirmed by the server.
 */
export function resolvePostCommitTrustState(options?: {
  online?: boolean;
  serverConfirmed?: boolean;
}): OperationTrustState {
  if (options?.serverConfirmed) return 'SERVER_CONFIRMED';
  const isOnline =
    typeof options?.online === 'boolean'
      ? options.online
      : typeof navigator !== 'undefined'
      ? navigator.onLine
      : true;
  return isOnline ? 'LOCAL_COMMITTED' : 'PENDING_SYNC';
}

