import crypto from 'crypto';
import { type Content, type FunctionDeclaration, GoogleGenAI, Type } from '@google/genai';
import {
  type AuthorizedStaffContext,
  findFinancialDuplicatesSql,
  getAiClinicGroundingSql,
  getAppointmentsByDateSql,
  getPatientDossierSql,
  hasStaffPermission,
  searchPatientsSql,
} from '../db/clinicRepo.ts';
import type {
  AiActionProposal,
  AiAgentResponse,
  AiAppointmentProposal,
  AiFinancialProposal,
  AiImplantProposal,
  AiInventoryProposal,
  AiLabOrderProposal,
  AiMatchedPatientCandidate,
  AiPatientProposal,
  AiReminderProposal,
  AiSmsProposal,
  AiTreatmentProposal,
  AiVisionResponse,
  DoctorShiftSchedule,
  FinancialItem,
  StaffMember,
} from '../types/clinic.ts';
import { DEFAULT_CLINIC_UNITS } from '../utils/inventoryEngine.ts';
import {
  formatJalaliDisplay,
  getIranHoliday,
  getPersianWeekdayIndex,
  getTodayJalaliKey,
  parseJalaliKey,
  PERSIAN_WEEKDAYS,
  formatPersianNumber,
  sanitizeJalaliKey,
  toEnglishDigits,
  toPersianDigits,
} from '../utils/jalali.ts';
import {
  normalizePalmerFromText,
  normalizePersianPhrase,
  parsePersianColloquialDate,
  parsePersianColloquialTime,
  parseTomanFromPersian,
} from '../utils/persianNlp.ts';

function genProposalId(prefix = 'prop'): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

function toMinutes(hhmm: string): number {
  const m = toEnglishDigits(hhmm).match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

function findMatchingDoctor(
  doctors: StaffMember[],
  rawName?: string
): StaffMember | undefined {
  if (!doctors.length) return undefined;
  const q = normalizePersianPhrase(rawName || '')
    .replace(/^دکتر\s+/i, '')
    .trim();
  if (!q) return doctors[0];
  return (
    doctors.find((d) => normalizePersianPhrase(d.name).includes(q)) ||
    doctors.find((d) =>
      q
        .split(' ')
        .filter((w) => w.length >= 2)
        .some((w) => normalizePersianPhrase(d.name).includes(w))
    )
  );
}

async function resolvePatientCandidates(
  patientHint?: string,
  phoneOrFileHint?: string
): Promise<{
  best?: AiMatchedPatientCandidate;
  candidates: AiMatchedPatientCandidate[];
  patientMissing: boolean;
}> {
  const queries = [patientHint, phoneOrFileHint]
    .map((x) => normalizePersianPhrase(x || ''))
    .filter((x) => x.length >= 2);

  if (queries.length === 0) {
    return { candidates: [], patientMissing: true };
  }

  const foundMap = new Map<string, AiMatchedPatientCandidate>();
  for (const q of queries) {
    const rows = await searchPatientsSql(q);
    for (const r of rows) {
      if (!foundMap.has(r.id)) {
        foundMap.set(r.id, {
          id: r.id,
          fileNumber: r.fileNumber,
          fullName: r.fullName,
          phone: r.phone,
        });
      }
    }
    if (foundMap.size > 0) break;
  }

  // Fallback by individual words if full phrase missed
  if (foundMap.size === 0 && patientHint) {
    const words = normalizePersianPhrase(patientHint)
      .split(' ')
      .filter((w) => w.length >= 2);
    for (const w of words) {
      const rows = await searchPatientsSql(w);
      for (const r of rows) {
        if (!foundMap.has(r.id)) {
          foundMap.set(r.id, {
            id: r.id,
            fileNumber: r.fileNumber,
            fullName: r.fullName,
            phone: r.phone,
          });
        }
      }
    }
  }

  const candidates = Array.from(foundMap.values()).slice(0, 8);
  return {
    best: candidates[0],
    candidates,
    patientMissing: candidates.length === 0,
  };
}

const AGENT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'lookup_clinic_records',
    description:
      'جستجوی زنده اطلاعات در دیتابیس کلینیک شامل پرونده بیمار، نوبت‌های یک تاریخ مشخص، بدهی و چک‌ها، یا موجودی کالاهای انبار پیش از صدور پیش‌نمایش.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patientQuery: {
          type: Type.STRING,
          description: 'نام، شماره موبایل یا شماره پرونده بیمار برای جستجو',
        },
        dateKey: {
          type: Type.STRING,
          description: 'تاریخ شمسی YYYY-MM-DD برای بررسی نوبت‌های ثبت‌شده آن روز',
        },
        includeDossierPatientId: {
          type: Type.STRING,
          description: 'شناسه بیمار برای دریافت خلاصه درمان‌ها، چک‌ها و نوبت‌های او',
        },
      },
    },
  },
  {
    name: 'propose_appointment',
    description:
      'ایجاد پیش‌نمایش ثبت نوبت جدید برای بیمار با پزشک مشخص، تاریخ شمسی، ساعت ۲۴ساعته و مدت زمان.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patientQuery: { type: Type.STRING, description: 'نام بیمار یا شماره پرونده یا موبایل' },
        doctorName: { type: Type.STRING, description: 'نام پزشک (مثلاً دکتر مازندرانی یا دکتر مهدی امیری)' },
        dateText: {
          type: Type.STRING,
          description: 'عبارت تاریخ گفته‌شده یا تاریخ شمسی YYYY-MM-DD (مثال: فردا شانزدهم یا 1405-09-16)',
        },
        dateKeyJalali: {
          type: Type.STRING,
          description: 'تاریخ شمسی دقیق YYYY-MM-DD در صورت محاسبه',
        },
        timeHHMM: {
          type: Type.STRING,
          description: 'ساعت ۲۴ ساعته HH:mm (مثال: ۶ عصر -> 18:00)',
        },
        durationMin: { type: Type.NUMBER, description: 'مدت زمان نوبت به دقیقه (پیش‌فرض 30)' },
        reason: { type: Type.STRING, description: 'علت مراجعه / درمان (ویزیت، معاینه، عصب‌کشی...)' },
        unitName: { type: Type.STRING, description: 'یونیت پیشنهادی (مثلاً یونیت ۱)' },
        toothPalmer: { type: Type.STRING, description: 'دندان پالمر اختیاری مثلاً UR 6' },
        notes: { type: Type.STRING, description: 'توضیحات تکمیلی نوبت' },
      },
      required: ['patientQuery', 'reason'],
    },
  },
  {
    name: 'propose_financial_entry',
    description:
      'ایجاد پیش‌نمایش ثبت چک ضمانت، چک صیادی، پرداخت نقدی/کارتخوان، قسط‌بندی یا هزینه مطب.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patientQuery: { type: Type.STRING, description: 'نام بیمار یا شماره پرونده یا موبایل' },
        financialKind: {
          type: Type.STRING,
          description: 'یکی از: guarantee_check | check | payment | installment | promissory_note | expense',
        },
        title: { type: Type.STRING, description: 'عنوان سند مالی' },
        amountToman: { type: Type.NUMBER, description: 'مبلغ به تومان' },
        checkNumber: { type: Type.STRING, description: 'شماره سریال چک' },
        sayadiId: { type: Type.STRING, description: 'شناسه صیادی ۱۶ رقمی در صورت وجود' },
        bankName: { type: Type.STRING, description: 'نام بانک (ملی، ملت، صادرات...)' },
        dueDateText: { type: Type.STRING, description: 'تاریخ سررسید شمسی یا عبارت تاریخی' },
        dueDateJalali: { type: Type.STRING, description: 'تاریخ سررسید YYYY-MM-DD' },
        paymentMethod: { type: Type.STRING, description: 'یکی از: card | pos | transfer | cash' },
        guarantorName: { type: Type.STRING, description: 'نام ضامن / صادرکننده چک' },
        doctorName: { type: Type.STRING, description: 'پزشک مرتبط' },
        installmentTotalCount: { type: Type.NUMBER, description: 'تعداد اقساط در صورت قسطی بودن' },
        notes: { type: Type.STRING, description: 'توضیحات سند مالی' },
      },
      required: ['financialKind', 'title'],
    },
  },
  {
    name: 'propose_treatment',
    description: 'ایجاد پیش‌نمایش ثبت درمان یا طرح درمان برای بیمار روی دندان پالمر.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patientQuery: { type: Type.STRING, description: 'نام بیمار یا شماره پرونده' },
        doctorName: { type: Type.STRING, description: 'نام پزشک انجام‌دهنده' },
        title: { type: Type.STRING, description: 'عنوان خدمت درمانی (عصب‌کشی، کامپوزیت، کشیدن...)' },
        toothPalmer: { type: Type.STRING, description: 'شماره دندان پالمر مثلاً UR 6 یا LR 4' },
        basePriceToman: { type: Type.NUMBER, description: 'مبلغ خدمت به تومان (اگر نگفت از تعرفه مطب بردار)' },
        discountToman: { type: Type.NUMBER, description: 'تخفیف به تومان' },
        labCostToman: { type: Type.NUMBER, description: 'هزینه لابراتوار به تومان' },
        paidAmountToman: { type: Type.NUMBER, description: 'مبلغ پرداخت‌شده این جلسه' },
        status: { type: Type.STRING, description: 'یکی از: planned | in_progress | completed' },
        dateText: { type: Type.STRING, description: 'تاریخ درمان' },
        notes: { type: Type.STRING, description: 'توضیحات بالینی' },
      },
      required: ['patientQuery', 'title'],
    },
  },
  {
    name: 'propose_patient',
    description: 'ایجاد پیش‌نمایش تشکیل پرونده بیمار جدید.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        fullName: { type: Type.STRING, description: 'نام و نام خانوادگی کامل بیمار' },
        phone: { type: Type.STRING, description: 'شماره موبایل بیمار' },
        nationalId: { type: Type.STRING, description: 'کد ملی' },
        birthYear: { type: Type.STRING, description: 'سال تولد شمسی مثلاً 1372' },
        insurance: { type: Type.STRING, description: 'نام بیمه پایه یا تکمیلی' },
        medicalAlerts: { type: Type.STRING, description: 'سابقه بیماری یا حساسیت دارویی' },
        notes: { type: Type.STRING, description: 'توضیحات' },
      },
      required: ['fullName'],
    },
  },
  {
    name: 'propose_reminder',
    description: 'ایجاد پیش‌نمایش ثبت یادآوری یا پیگیری هوشمند مطب.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'عنوان یادآوری' },
        patientQuery: { type: Type.STRING, description: 'نام بیمار مرتبط (اختیاری)' },
        dueDateText: { type: Type.STRING, description: 'تاریخ یادآوری شمسی یا عبارت محاوره‌ای' },
        timeHHMM: { type: Type.STRING, description: 'ساعت یادآوری HH:mm' },
        category: {
          type: Type.STRING,
          description: 'یکی از: appointment | check | installment | lab | implant | inventory',
        },
        priority: { type: Type.STRING, description: 'یکی از: high | medium | low' },
        notes: { type: Type.STRING, description: 'شرح یادآوری' },
      },
      required: ['title'],
    },
  },
  {
    name: 'propose_lab_order',
    description: 'ایجاد پیش‌نمایش سفارش لابراتوار جدید (روکش، زیرکونیا، دنچر و...) برای بیمار.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patientQuery: { type: Type.STRING, description: 'نام بیمار یا شماره پرونده' },
        toothPalmer: { type: Type.STRING, description: 'دندان پالمر' },
        doctorName: { type: Type.STRING, description: 'پزشک معالج' },
        labName: { type: Type.STRING, description: 'نام لابراتوار' },
        workType: { type: Type.STRING, description: 'نوع کار لابراتوار مثلاً روکش زیرکونیا یا PFM' },
        shade: { type: Type.STRING, description: 'رنگ دندان مثلاً A2' },
        dueDateText: { type: Type.STRING, description: 'تاریخ تحویل مورد انتظار' },
        costToman: { type: Type.NUMBER, description: 'هزینه لابراتوار به تومان' },
        notes: { type: Type.STRING, description: 'توضیحات لابراتوار' },
      },
      required: ['patientQuery', 'workType'],
    },
  },
  {
    name: 'propose_implant_case',
    description: 'ایجاد پیش‌نمایش تشکیل پرونده ایمپلنت و زمان‌بندی مراحل کاشت.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patientQuery: { type: Type.STRING, description: 'نام بیمار یا شماره پرونده' },
        toothPalmer: { type: Type.STRING, description: 'دندان پالمر' },
        doctorName: { type: Type.STRING, description: 'جراح' },
        brand: { type: Type.STRING, description: 'برند فیکسچر مثلاً Biotem یا Osstem یا AnyOne' },
        implantSize: { type: Type.STRING, description: 'سایز فیکسچر مثلاً 4.0x10' },
        surgeryDateText: { type: Type.STRING, description: 'تاریخ جراحی' },
        osseoMonths: { type: Type.NUMBER, description: 'تعداد ماه جوش‌خوردن (پیش‌فرض 3)' },
        totalCostToman: { type: Type.NUMBER, description: 'تعرفه کل به تومان' },
        notes: { type: Type.STRING, description: 'توضیحات' },
      },
      required: ['patientQuery', 'brand'],
    },
  },
  {
    name: 'propose_inventory_adjustment',
    description: 'ایجاد پیش‌نمایش ورود خرید، مصرف/خروج یا تعدیل موجودی انبار متریال.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        itemName: { type: Type.STRING, description: 'نام کالا یا متریال در انبار' },
        action: { type: Type.STRING, description: 'یکی از: in_purchase | out_treatment | adjust' },
        quantityDelta: { type: Type.NUMBER, description: 'تعداد تغییر (مثبت برای ورود، عدد تغییر)' },
        unit: { type: Type.STRING, description: 'واحد کالا مثلاً سرنگ، بسته، عدد' },
        lotNumber: { type: Type.STRING, description: 'شماره سری ساخت LOT در صورت ورود' },
        expiryDateText: { type: Type.STRING, description: 'تاریخ انقضا در صورت ورود' },
        unitCostToman: { type: Type.NUMBER, description: 'قیمت واحد به تومان' },
        supplier: { type: Type.STRING, description: 'نام تأمین‌کننده' },
        note: { type: Type.STRING, description: 'توضیح تراکنش انبار' },
      },
      required: ['itemName', 'action', 'quantityDelta'],
    },
  },
  {
    name: 'propose_sms_draft',
    description: 'ایجاد پیش‌نمایش ارسال و ثبت پیامک حرفه‌ای برای بیمار.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patientQuery: { type: Type.STRING, description: 'نام بیمار یا شماره موبایل' },
        title: { type: Type.STRING, description: 'موضوع پیامک' },
        body: { type: Type.STRING, description: 'متن کامل پیامک فارسی مودبانه' },
      },
      required: ['patientQuery', 'title', 'body'],
    },
  },
];

function buildSystemInstruction(params: {
  todayKey: string;
  activeStaff: StaffMember;
  doctors: StaffMember[];
  units: string[];
  servicesSummary: string;
  labsSummary: string;
  inventorySummary: string;
}): string {
  const t = parseJalaliKey(params.todayKey);
  const wd = PERSIAN_WEEKDAYS[getPersianWeekdayIndex(t.jy, t.jm, t.jd)];

  return [
    'شما «دستیار هوشمند کلینیک مینادنتال» هستید.',
    `تاریخ واقعی امروز در تهران: ${wd} ${formatJalaliDisplay(params.todayKey)} (${params.todayKey})`,
    `کاربر فعال فعلی: ${params.activeStaff.name} (نقش: ${params.activeStaff.role})`,
    `پزشکان مطب: ${params.doctors.map((d) => d.name).join('، ') || 'دکتر مهدی امیری'}`,
    `یونیت‌های فعال مطب: ${params.units.join('، ')}`,
    `نمونه تعرفه خدمات: ${params.servicesSummary}`,
    `لابراتوارهای تعریف‌شده: ${params.labsSummary}`,
    `نمونه اقلام انبار: ${params.inventorySummary}`,
    '',
    'قوانین حیاتی پاسخ‌دهی:',
    '1) کاربر با ویس یا متن عامیانه فارسی صحبت می‌کند. مثال‌ها: «فردا عصری ساعت شیش یه نوبت بنداز واسه آراد»، «یه چک سی تومنی ضمانت واسه پرونده ۱۵۴۰ سر برج بعد ثبت کن»، «پنج میلیون و نیم کارت کشید آراد»، «هزینه برق مطب دویست هزار تومن»، «پنجشنبه یادم بنداز زنگ بزنم»، «روکش زیرکونیا بفرست لابراتوار»، «ایمپلنت بیوتم بذار پایین راست ۶».',
    '2) هر زمان کاربر قصد ثبت، تغییر یا زمان‌بندی عملیاتی را داشت، حتماً ابتدا در صورت نیاز از ابزار `lookup_clinic_records` پرونده بیمار یا نوبت‌های آن روز را استعلام کن و سپس ابزار `propose_*` متناظر را فراخوانی کن تا کاربر پیش‌نمایش استاندارد بانکی و قابل ویرایش ببیند و با تأیید خودش نهایی کند. هیچ‌گاه بدون تأیید کاربر ادعای ثبت قطعی نکن.',
    '3) تبدیل دقیق ساعت فارسی محاوره: «۶ عصر» یا «شیش عصری» یا «۶ بعدازظهر» = `18:00`، «۸ شب» = `20:00`، «۱۰ و نیم صبح» = `10:30`، «۱۲ ظهر» = `12:00`، «چهار و ربع» = `16:15`.',
    '4) تبدیل دقیق مبالغ محاوره‌ای ایران به عدد صحیح تومان: «۵۰۰ تومن» در هزینه/خرید = `500000` (یا اگر واقعی کم باشد)، «۵ میلیون» = `5000000`، «سی تومن» در چک/ایمپلنت/پرداختی = `30000000`، «پنج و نیم میلیون» = `5500000`، «دو میلیون و سیصد» = `2300000`. اگر ریال گفته شد بر ۱۰ تقسیم کن.',
    '5) تبدیل دقیق تاریخ‌های نسبی شمسی: «فردا»، «پس‌فردا»، «یک هفته دیگه»، «یک ماه دیگه»، «سر برج / اول ماه آینده» را نسبت به تاریخ واقعی امروز به فرمت دقیق `YYYY-MM-DD` شمسی تبدیل کن.',
    '6) تفکیک دقیق نوع سند مالی در `propose_financial_entry`: «چک ضمانت / تضمینی» = `guarantee_check`، «چک صیادی / چک عادی» = `check`، «کارتخوان / کارت به کارت / نقد / واریز» = `payment`، «قسط» = `installment`، «سفته» = `promissory_note`، «هزینه مطب / برق / اجاره / خرید» = `expense`.',
    '7) اگر کاربر چند دستور در یک پیام داد (مثلاً هم نوبت ثبت کن هم یادآور و پیامک بگذار)، همه توابع `propose_*` متناظر را با هم فراخوانی کن.',
    '8) برای نام دندان‌ها همیشه از استاندارد پالمر (UR 1..8, UL 1..8, LR 1..8, LL 1..8 یا شیری A..E) استفاده کنید.',
    '9) پاسخ نهایی متنی شما باید کوتاه (۱ تا ۲ جمله)، شفاف، مودبانه و به زبان فارسی روان باشد و فقط بگوید پیش‌نمایش بانکی پایین را بررسی و «تأیید و ثبت نهایی» کند.',
  ].join('\n');
}

export async function runAiAgent(params: {
  ai: GoogleGenAI;
  prompt: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  activePatientId?: string;
  activeModule?: string;
  ctx: AuthorizedStaffContext;
}): Promise<AiAgentResponse> {
  const todayKey = getTodayJalaliKey();
  const grounding = await getAiClinicGroundingSql(todayKey);

  const doctors = grounding.staff.filter((s) => s.active && (s.role === 'doctor' || s.role === 'admin'));
  const allStaff = grounding.staff.filter((s) => s.active);
  const clinicUnits =
    Array.isArray(grounding.reminderPrefs?.clinicUnits) && grounding.reminderPrefs.clinicUnits.length > 0
      ? grounding.reminderPrefs.clinicUnits
      : DEFAULT_CLINIC_UNITS;
  const doctorShifts: DoctorShiftSchedule[] = Array.isArray(grounding.reminderPrefs?.doctorShifts)
    ? grounding.reminderPrefs.doctorShifts
    : [];

  const servicesSummary =
    grounding.services
      .slice(0, 20)
      .map((s) => `${String(s.title || '')} (${toPersianDigits(Number(s.price || 0))} ت)`)
      .join('، ') || 'ویزیت، عصب‌کشی، کامپوزیت';
  const labsSummary =
    grounding.labs
      .slice(0, 12)
      .map((l) => String(l.name || ''))
      .join('، ') || 'لابراتوار ثابت/متحرک مطب';
  const inventorySummary =
    grounding.inventory
      .slice(0, 20)
      .map((i) => `${i.name}: ${toPersianDigits(i.quantity)} ${i.unit}`)
      .join('، ') || 'مواد مصرفی عمومی';

  const systemInstruction = buildSystemInstruction({
    todayKey,
    activeStaff: params.ctx.staff,
    doctors,
    units: clinicUnits,
    servicesSummary,
    labsSummary,
    inventorySummary,
  });

  const historyContents: Content[] = (params.history || []).slice(-8).map((msg) => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.text }],
  }));

  const contextHintParts: string[] = [];
  if (params.activeModule) contextHintParts.push(`ماژول فعال: ${params.activeModule}`);
  if (params.activePatientId) {
    const dossier = await getPatientDossierSql(params.activePatientId).catch(() => null);
    if (dossier?.patient) {
      contextHintParts.push(
        `بیمار بازشده در صفحه: ${dossier.patient.fullName} (پرونده ${dossier.patient.fileNumber}، موبایل ${dossier.patient.phone}، ID=${dossier.patient.id})`
      );
    }
  }

  const finalUserText =
    contextHintParts.length > 0
      ? `[بافت فعلی صفحه: ${contextHintParts.join(' | ')}]\n\nدرخواست کاربر:\n${params.prompt}`
      : params.prompt;

  const contents: Content[] = [
    ...historyContents,
    { role: 'user', parts: [{ text: finalUserText }] },
  ];

  const collectedToolCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  let replyText = '';

  for (let round = 0; round < 3; round++) {
    const response = await params.ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: AGENT_TOOLS }],
      },
    });

    const candidateContent = response.candidates?.[0]?.content;
    const fCalls = response.functionCalls;

    if (!fCalls || fCalls.length === 0) {
      replyText = response.text || '';
      break;
    }

    if (candidateContent) {
      contents.push(candidateContent);
    }

    const toolResponseParts: Array<{ functionResponse: { name: string; response: Record<string, unknown> } }> = [];
    let hasLookup = false;

    for (const fc of fCalls) {
      const fnName = fc.name || '';
      const fnArgs = (fc.args || {}) as Record<string, unknown>;

      if (fnName === 'lookup_clinic_records') {
        hasLookup = true;
        const resultObj: Record<string, unknown> = {};
        if (typeof fnArgs.patientQuery === 'string' && fnArgs.patientQuery.trim()) {
          const pats = await searchPatientsSql(fnArgs.patientQuery.trim());
          resultObj.patients = pats.slice(0, 10).map((p) => ({
            id: p.id,
            fullName: p.fullName,
            fileNumber: p.fileNumber,
            phone: p.phone,
          }));
        }
        if (typeof fnArgs.dateKey === 'string' && fnArgs.dateKey.trim()) {
          const cleanDay = sanitizeJalaliKey(fnArgs.dateKey.trim(), todayKey);
          const apts = await getAppointmentsByDateSql(cleanDay);
          resultObj.appointmentsOnDate = apts.map((a) => ({
            time: a.time,
            durationMin: a.durationMin,
            doctorName: a.doctorName,
            unitName: a.unitName,
            patientName: a.patientName,
            status: a.status,
          }));
        }
        if (typeof fnArgs.includeDossierPatientId === 'string' && fnArgs.includeDossierPatientId.trim()) {
          const d = await getPatientDossierSql(fnArgs.includeDossierPatientId.trim()).catch(() => null);
          if (d) {
            resultObj.dossier = {
              patientName: d.patient.fullName,
              fileNumber: d.patient.fileNumber,
              appointmentsCount: d.appointments.length,
              treatmentsCount: d.treatments.length,
              pendingFinancials: d.financials
                .filter((f) => f.status !== 'paid')
                .map((f) => ({ kind: f.kind, title: f.title, amount: f.amount, dueDateKey: f.dueDateKey })),
            };
          }
        }
        toolResponseParts.push({
          functionResponse: {
            name: 'lookup_clinic_records',
            response: resultObj,
          },
        });
      } else {
        collectedToolCalls.push({ name: fnName, args: fnArgs });
        toolResponseParts.push({
          functionResponse: {
            name: fnName,
            response: {
              queuedForUserPreview: true,
              message: 'پیش‌نمایش آماده شد و برای تأیید نهایی به کاربر نمایش داده می‌شود.',
            },
          },
        });
      }
    }

    if (toolResponseParts.length > 0) {
      contents.push({
        role: 'user',
        parts: toolResponseParts,
      });
    }

    if (!hasLookup) {
      // One short follow-up call to get clean Persian confirmation text
      const summaryResp = await params.ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: { systemInstruction },
      });
      replyText = summaryResp.text || 'پیش‌نمایش عملیات زیر آماده شد. لطفاً جزئیات را بررسی و تأیید کنید.';
      break;
    }
  }

  const proposals: AiActionProposal[] = [];
  for (const tc of collectedToolCalls) {
    const built = await buildValidatedProposal({
      fnName: tc.name,
      args: tc.args,
      userPrompt: params.prompt,
      todayKey,
      ctx: params.ctx,
      doctors,
      allStaff,
      clinicUnits,
      doctorShifts,
      services: grounding.services,
      labs: grounding.labs,
      inventory: grounding.inventory,
    });
    if (built) proposals.push(built);
  }

  return {
    ok: true,
    reply:
      replyText ||
      (proposals.length > 0
        ? 'پیش‌نمایش دستور شما با اطلاعات زنده کلینیک تطبیق داده شد. پس از بررسی، دکمه «تأیید و ثبت نهایی» را بزنید.'
        : 'پاسخی آماده شد.'),
    proposals,
    modelUsed: 'minadental-assistant',
  };
}

async function buildValidatedProposal(params: {
  fnName: string;
  args: Record<string, unknown>;
  userPrompt: string;
  todayKey: string;
  ctx: AuthorizedStaffContext;
  doctors: StaffMember[];
  allStaff: StaffMember[];
  clinicUnits: string[];
  doctorShifts: DoctorShiftSchedule[];
  services: Array<Record<string, unknown>>;
  labs: Array<Record<string, unknown>>;
  inventory: Array<{
    id: string;
    name: string;
    unit: string;
    quantity: number;
    supplier: string;
    unitCost?: number;
  }>;
}): Promise<AiActionProposal | null> {
  const { fnName, args, userPrompt, todayKey, ctx, doctors, clinicUnits, doctorShifts, services, labs, inventory } =
    params;

  // 1. Appointment Proposal
  if (fnName === 'propose_appointment') {
    const permOk = hasStaffPermission(ctx, 'appointments_write');
    const warnings: string[] = [];

    const patRes = await resolvePatientCandidates(
      String(args.patientQuery || ''),
      String(args.patientQuery || '')
    );
    const patient = patRes.best;
    if (patRes.patientMissing) {
      warnings.push(
        `بیمار «${String(args.patientQuery || 'نامشخص')}» در پرونده‌ها پیدا نشد — می‌توانید از کارت پایین پرونده جدید بسازید یا بیمار دیگری انتخاب کنید.`
      );
    } else if (patRes.candidates.length > 1) {
      warnings.push(
        `${toPersianDigits(patRes.candidates.length)} بیمار مشابه پیدا شد؛ لطفاً پرونده صحیح را از لیست زیر مطمئن شوید.`
      );
    }

    const matchedDoc = findMatchingDoctor(doctors, String(args.doctorName || ''));
    const doctorName = matchedDoc?.name || String(args.doctorName || doctors[0]?.name || 'دکتر مهدی امیری');
    if (!matchedDoc && args.doctorName) {
      warnings.push(`پزشک «${String(args.doctorName)}» دقیقاً در لیست پرسنل یافت نشد؛ قابل تغییر در پیش‌نمایش است.`);
    }

    // Deterministic date cross-check on raw user prompt + model dateText
    const nlpDate = parsePersianColloquialDate(
      `${String(args.dateText || '')} ${userPrompt}`,
      todayKey
    );
    const modelDateRaw = String(args.dateKeyJalali || '').trim();
    const resolvedDateKey = nlpDate.matched
      ? nlpDate.dateKey
      : sanitizeJalaliKey(modelDateRaw || nlpDate.dateKey, todayKey);

    if (nlpDate.ambiguousWarning) {
      warnings.push(nlpDate.ambiguousWarning);
    } else if (modelDateRaw && nlpDate.matched && modelDateRaw !== nlpDate.dateKey) {
      warnings.push(
        `تاریخ استخراج‌شده از متن (${toPersianDigits(nlpDate.dateKey)}) با پیشنهاد مدل (${toPersianDigits(modelDateRaw)}) تفاوت داشت؛ تاریخ دقیق مطب تنظیم شد.`
      );
    }

    const nlpTime = parsePersianColloquialTime(`${userPrompt}`);
    const modelTimeRaw = toEnglishDigits(String(args.timeHHMM || '')).trim();
    const resolvedTime = /^\d{1,2}:\d{2}$/.test(modelTimeRaw)
      ? modelTimeRaw.padStart(5, '0')
      : nlpTime || '10:00';
    if (nlpTime && modelTimeRaw && nlpTime !== modelTimeRaw.padStart(5, '0')) {
      warnings.push(
        `ساعت از عبارت محاوره‌ای (${toPersianDigits(nlpTime)}) تشخیص داده شد.`
      );
    }

    const durationMin = Math.max(10, Math.min(240, Number(args.durationMin) || 30));
    const unitName = String(args.unitName || '').trim() || clinicUnits[0] || 'یونیت ۱';

    // Check Iran holiday & doctor shift & live DB overlap
    const parsedD = parseJalaliKey(resolvedDateKey);
    const holiday = getIranHoliday(parsedD.jm, parsedD.jd, parsedD.jy);
    if (holiday) {
      warnings.push(`توجه: تاریخ انتخابی مصادف با تعطیل رسمی (${holiday}) است.`);
    }
    const wdIdx = getPersianWeekdayIndex(parsedD.jy, parsedD.jm, parsedD.jd);
    if (wdIdx === 6) {
      warnings.push('توجه: تاریخ انتخابی روز جمعه است.');
    }

    const shift = doctorShifts.find(
      (s) => normalizePersianPhrase(s.doctorName) === normalizePersianPhrase(doctorName)
    );
    if (shift) {
      if (Array.isArray(shift.blockedDates) && shift.blockedDates.includes(resolvedDateKey)) {
        warnings.push(`این تاریخ در تقویم ${doctorName} به عنوان روز مرخصی/مسدود ثبت شده است.`);
      } else if (Array.isArray(shift.weekdays) && shift.weekdays.length > 0 && !shift.weekdays.includes(wdIdx)) {
        warnings.push(`${doctorName} در روز ${PERSIAN_WEEKDAYS[wdIdx]} شیفت تعریف‌شده ندارد.`);
      }
    }

    const dayApts = await getAppointmentsByDateSql(resolvedDateKey);
    const sStart = toMinutes(resolvedTime);
    const sEnd = sStart + durationMin;
    if (sStart >= 0) {
      for (const a of dayApts) {
        if (a.status === 'cancelled' || a.status === 'no_show') continue;
        const eStart = toMinutes(a.time);
        const eEnd = eStart + Math.max(15, a.durationMin || 30);
        if (eStart < 0) continue;
        const overlaps = sStart < eEnd && sEnd > eStart;
        if (overlaps && normalizePersianPhrase(a.doctorName) === normalizePersianPhrase(doctorName)) {
          warnings.push(
            `تداخل ساعت با نوبت قبلی ${doctorName}: بیمار «${a.patientName}» ساعت ${toPersianDigits(a.time)} (${toPersianDigits(a.durationMin)} دقیقه).`
          );
        }
        if (
          overlaps &&
          a.unitName &&
          normalizePersianPhrase(a.unitName) === normalizePersianPhrase(unitName)
        ) {
          warnings.push(
            `تداخل یونیت «${unitName}» در ساعت ${toPersianDigits(a.time)} (${a.patientName}).`
          );
        }
      }
    }

    const proposal: AiAppointmentProposal = {
      id: genProposalId('apt'),
      kind: 'appointment',
      title: `پیش‌نمایش ثبت نوبت ${String(args.reason || 'ویزیت')}`,
      summary: `${patient?.fullName || String(args.patientQuery || 'بیمار')} · ${doctorName} · ${formatJalaliDisplay(resolvedDateKey, true)} ساعت ${toPersianDigits(resolvedTime)} (${toPersianDigits(durationMin)} دقیقه)`,
      warnings,
      permissionsOk: permOk,
      permissionError: permOk ? undefined : 'حساب فعلی دسترسی ثبت نوبت (`appointments_write`) ندارد.',
      patientMissing: patRes.patientMissing,
      matchedPatientCandidates: patRes.candidates,
      payload: {
        patientId: patient?.id || '',
        patientName: patient?.fullName || String(args.patientQuery || ''),
        patientPhone: patient?.phone || '',
        doctorName,
        unitName,
        dateKey: resolvedDateKey,
        time: resolvedTime,
        durationMin,
        reason: String(args.reason || 'ویزیت و معاینه'),
        toothPalmer: normalizePalmerFromText(String(args.toothPalmer || '')) || undefined,
        notes: String(args.notes || 'ثبت‌شده با دستیار هوشمند مینادنتال'),
      },
    };
    return proposal;
  }

  // 2. Financial / Guarantee Check Proposal
  if (fnName === 'propose_financial_entry') {
    const permOk = hasStaffPermission(ctx, 'finance_manage');
    const warnings: string[] = [];

    const rawKind = String(args.financialKind || 'payment') as FinancialItem['kind'];
    const validKind: FinancialItem['kind'] = [
      'installment',
      'check',
      'guarantee_check',
      'payment',
      'promissory_note',
      'expense',
    ].includes(rawKind)
      ? rawKind
      : 'payment';

    const patRes =
      validKind === 'expense'
        ? { candidates: [], patientMissing: false, best: undefined }
        : await resolvePatientCandidates(String(args.patientQuery || ''), String(args.patientQuery || ''));

    if (validKind !== 'expense' && patRes.patientMissing) {
      warnings.push(
        `پرونده بیمار «${String(args.patientQuery || 'نامشخص')}» یافت نشد — بیمار را از لیست پایین انتخاب یا ابتدا ایجاد کنید.`
      );
    }

    const checkNumber = toEnglishDigits(String(args.checkNumber || '')).trim();
    const sayadiId = toEnglishDigits(String(args.sayadiId || '')).replace(/\D/g, '');
    if (sayadiId && sayadiId.length !== 16) {
      warnings.push(`شناسه صیادی باید ۱۶ رقم باشد (فعلی: ${toPersianDigits(sayadiId.length)} رقم).`);
    }

    if (checkNumber || sayadiId) {
      const dups = await findFinancialDuplicatesSql({ checkNumber, sayadiId });
      if (dups.length > 0) {
        warnings.push(
          `هشدار تکراری: چک با شماره/صیادی مشابه قبلاً برای «${dups[0].patientName}» به مبلغ ${toPersianDigits(dups[0].amount)} تومان ثبت شده است.`
        );
      }
    }

    const nlpDue = parsePersianColloquialDate(
      `${String(args.dueDateText || '')} ${args.dueDateJalali ? '' : userPrompt}`,
      todayKey
    );
    const dueDateKey = args.dueDateJalali
      ? sanitizeJalaliKey(String(args.dueDateJalali), nlpDue.dateKey)
      : nlpDue.dateKey;

    let amount = Number(args.amountToman || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      amount = parseTomanFromPersian(userPrompt) || 0;
    }
    if (amount <= 0) {
      warnings.push('مبلغ سند مالی صفر است؛ لطفاً مبلغ دقیق (تومان) را در پیش‌نمایش وارد کنید.');
    }

    const doc = findMatchingDoctor(doctors, String(args.doctorName || ''));
    const kindLabels: Record<FinancialItem['kind'], string> = {
      guarantee_check: 'چک ضمانت',
      check: 'چک صیادی',
      payment: 'دریافت وجه',
      installment: 'قسط‌بندی',
      promissory_note: 'سفته',
      expense: 'هزینه مطب',
    };

    const status: FinancialItem['status'] =
      validKind === 'payment' || validKind === 'expense' ? 'paid' : 'pending';

    const proposal: AiFinancialProposal = {
      id: genProposalId('fin'),
      kind: 'financial',
      title: `پیش‌نمایش ثبت ${kindLabels[validKind]}`,
      summary: `${patRes.best?.fullName || String(args.patientQuery || 'مطب')} · ${formatPersianNumber(amount)} تومان${checkNumber ? ` · سریال ${toPersianDigits(checkNumber)}` : ''}`,
      warnings,
      permissionsOk: permOk,
      permissionError: permOk ? undefined : 'حساب فعلی دسترسی ثبت اسناد مالی (`finance_manage`) ندارد.',
      patientMissing: validKind !== 'expense' && patRes.patientMissing,
      matchedPatientCandidates: patRes.candidates,
      payload: {
        patientId: patRes.best?.id || '',
        patientName: patRes.best?.fullName || String(args.patientQuery || (validKind === 'expense' ? 'هزینه کلینیک' : '')),
        doctorName: doc?.name || doctors[0]?.name || 'دکتر مهدی امیری',
        toothPalmer: '',
        financialKind: validKind,
        title: String(args.title || kindLabels[validKind]),
        amount,
        issueDateKey: todayKey,
        dueDateKey,
        status,
        paymentMethod: (String(args.paymentMethod || 'card') as FinancialItem['paymentMethod']),
        bankName: String(args.bankName || ''),
        checkNumber,
        sayadiId: sayadiId || undefined,
        sayadiStatus: sayadiId ? 'registered' : undefined,
        checkStage: validKind === 'guarantee_check' ? 'before_work' : undefined,
        guarantorName: args.guarantorName ? String(args.guarantorName) : undefined,
        installmentTotalCount: Number(args.installmentTotalCount) || undefined,
        reminderDaysBefore: validKind === 'payment' || validKind === 'expense' ? 0 : 3,
        notes: String(args.notes || 'ثبت‌شده با دستیار هوشمند مینادنتال'),
      },
    };
    return proposal;
  }

  // 3. Treatment Proposal
  if (fnName === 'propose_treatment') {
    const permOk = hasStaffPermission(ctx, 'treatments_write');
    const warnings: string[] = [];
    const patRes = await resolvePatientCandidates(String(args.patientQuery || ''));
    if (patRes.patientMissing) {
      warnings.push(`بیمار «${String(args.patientQuery || '')}» یافت نشد.`);
    }

    const doc = findMatchingDoctor(doctors, String(args.doctorName || '')) || doctors[0];
    const titleStr = String(args.title || 'درمان دندانپزشکی');
    const matchedSrv = services.find((s) =>
      normalizePersianPhrase(String(s.title || '')).includes(normalizePersianPhrase(titleStr))
    );
    const toothPalmer = normalizePalmerFromText(String(args.toothPalmer || '')) || 'UR 6';
    const basePrice = Number(args.basePriceToman) || Number(matchedSrv?.price || 0);
    const labCost = Number(args.labCostToman) || Number(matchedSrv?.defaultLabCost || 0);
    const nlpDate = parsePersianColloquialDate(String(args.dateText || ''), todayKey);
    const status = (['planned', 'in_progress', 'completed'].includes(String(args.status || ''))
      ? String(args.status)
      : 'completed') as 'planned' | 'in_progress' | 'completed';

    const proposal: AiTreatmentProposal = {
      id: genProposalId('trt'),
      kind: 'treatment',
      title: `پیش‌نمایش ثبت درمان (${titleStr})`,
      summary: `${patRes.best?.fullName || String(args.patientQuery || '')} · دندان ${toothPalmer} · ${doc?.name || ''}`,
      warnings,
      permissionsOk: permOk,
      permissionError: permOk ? undefined : 'حساب فعلی دسترسی ثبت درمان (`treatments_write`) ندارد.',
      patientMissing: patRes.patientMissing,
      matchedPatientCandidates: patRes.candidates,
      payload: {
        patientId: patRes.best?.id || '',
        patientName: patRes.best?.fullName || String(args.patientQuery || ''),
        doctorId: doc?.id || 'st-admin',
        doctorName: doc?.name || 'دکتر مهدی امیری',
        toothPalmer,
        serviceId: String(matchedSrv?.id || services[0]?.id || 'srv-custom'),
        title: titleStr,
        diagnosis: args.diagnosis ? String(args.diagnosis) : undefined,
        basePrice,
        discount: Math.max(0, Number(args.discountToman) || 0),
        labCost,
        paidAmount: Math.max(0, Number(args.paidAmountToman) || 0),
        dateKey: nlpDate.dateKey,
        status,
        notes: String(args.notes || ''),
      },
    };
    return proposal;
  }

  // 4. New Patient Proposal
  if (fnName === 'propose_patient') {
    const permOk = hasStaffPermission(ctx, 'patients_write');
    const warnings: string[] = [];
    const fullName = String(args.fullName || '').trim();
    const phone = toEnglishDigits(String(args.phone || '')).replace(/\D/g, '');
    if (!phone || phone.length < 10) {
      warnings.push('شماره موبایل کامل نیست؛ لطفاً در پیش‌نمایش اصلاح کنید.');
    } else {
      const existing = await searchPatientsSql(phone);
      if (existing.length > 0) {
        warnings.push(`بیماری با این شماره موبایل قبلاً وجود دارد: ${existing[0].fullName}`);
      }
    }

    const proposal: AiPatientProposal = {
      id: genProposalId('pat'),
      kind: 'patient',
      title: 'پیش‌نمایش تشکیل پرونده بیمار جدید',
      summary: `${fullName}${phone ? ` · ${toPersianDigits(phone)}` : ''}`,
      warnings,
      permissionsOk: permOk,
      permissionError: permOk ? undefined : 'دسترسی ثبت پرونده بیمار ندارید.',
      payload: {
        fullName,
        phone,
        nationalId: toEnglishDigits(String(args.nationalId || '')),
        birthYear: toEnglishDigits(String(args.birthYear || '1375')),
        insurance: args.insurance ? String(args.insurance) : undefined,
        medicalAlerts: String(args.medicalAlerts || 'ندارد'),
        notes: String(args.notes || ''),
      },
    };
    return proposal;
  }

  // 5. Custom Reminder Proposal
  if (fnName === 'propose_reminder') {
    const patRes = args.patientQuery
      ? await resolvePatientCandidates(String(args.patientQuery || ''))
      : { candidates: [], patientMissing: false, best: undefined };
    const nlpDate = parsePersianColloquialDate(`${String(args.dueDateText || '')} ${userPrompt}`, todayKey);
    const nlpTime = parsePersianColloquialTime(userPrompt);
    const proposal: AiReminderProposal = {
      id: genProposalId('rem'),
      kind: 'reminder',
      title: 'پیش‌نمایش ثبت یادآوری هوشمند',
      summary: `${String(args.title || 'یادآوری')} · ${formatJalaliDisplay(nlpDate.dateKey, true)}`,
      warnings: nlpDate.ambiguousWarning ? [nlpDate.ambiguousWarning] : [],
      permissionsOk: true,
      matchedPatientCandidates: patRes.candidates,
      payload: {
        title: String(args.title || 'یادآوری پیگیری'),
        patientId: patRes.best?.id,
        patientName: patRes.best?.fullName || (args.patientQuery ? String(args.patientQuery) : undefined),
        dueDateKey: nlpDate.dateKey,
        time: String(args.timeHHMM || nlpTime || '10:00'),
        category: (String(args.category || 'appointment') as AiReminderProposal['payload']['category']),
        priority: (String(args.priority || 'high') as AiReminderProposal['payload']['priority']),
        notes: args.notes ? String(args.notes) : undefined,
      },
    };
    return proposal;
  }

  // 6. Lab Order Proposal
  if (fnName === 'propose_lab_order') {
    const permOk = hasStaffPermission(ctx, 'lab_manage');
    const patRes = await resolvePatientCandidates(String(args.patientQuery || ''));
    const warnings: string[] = [];
    if (patRes.patientMissing) warnings.push(`بیمار «${String(args.patientQuery || '')}» یافت نشد.`);
    const doc = findMatchingDoctor(doctors, String(args.doctorName || '')) || doctors[0];
    const matchedLab = labs.find((l) =>
      normalizePersianPhrase(String(l.name || '')).includes(normalizePersianPhrase(String(args.labName || '')))
    ) || labs[0];
    const dueRes = parsePersianColloquialDate(String(args.dueDateText || ''), todayKey);
    const proposal: AiLabOrderProposal = {
      id: genProposalId('lab'),
      kind: 'labOrder',
      title: 'پیش‌نمایش ثبت سفارش لابراتوار',
      summary: `${patRes.best?.fullName || String(args.patientQuery || '')} · ${String(args.workType || 'پروتز')} · ${String(matchedLab?.name || args.labName || 'لابراتوار')}`,
      warnings,
      permissionsOk: permOk,
      permissionError: permOk ? undefined : 'دسترسی ثبت سفارش لابراتوار ندارید.',
      patientMissing: patRes.patientMissing,
      matchedPatientCandidates: patRes.candidates,
      payload: {
        patientId: patRes.best?.id || '',
        patientName: patRes.best?.fullName || String(args.patientQuery || ''),
        toothPalmer: normalizePalmerFromText(String(args.toothPalmer || '')) || 'UR 6',
        doctorName: doc?.name || 'دکتر مهدی امیری',
        labName: String(matchedLab?.name || args.labName || 'لابراتوار تخصصی'),
        labType: (matchedLab?.type === 'mobile' ? 'mobile' : 'fixed'),
        workType: String(args.workType || 'روکش زیرکونیا'),
        shade: String(args.shade || 'A2'),
        sendDateKey: todayKey,
        dueDateKey: dueRes.matched ? dueRes.dateKey : todayKey,
        cost: Number(args.costToman) || 0,
        notes: String(args.notes || ''),
      },
    };
    return proposal;
  }

  // 7. Implant Proposal
  if (fnName === 'propose_implant_case') {
    const permOk = hasStaffPermission(ctx, 'implant_manage');
    const patRes = await resolvePatientCandidates(String(args.patientQuery || ''));
    const warnings: string[] = [];
    if (patRes.patientMissing) warnings.push(`بیمار «${String(args.patientQuery || '')}» یافت نشد.`);
    const doc = findMatchingDoctor(doctors, String(args.doctorName || '')) || doctors[0];
    const surgDate = parsePersianColloquialDate(String(args.surgeryDateText || ''), todayKey);
    const proposal: AiImplantProposal = {
      id: genProposalId('imp'),
      kind: 'implant',
      title: 'پیش‌نمایش پرونده ایمپلنت',
      summary: `${patRes.best?.fullName || String(args.patientQuery || '')} · برند ${String(args.brand || 'Biotem')}`,
      warnings,
      permissionsOk: permOk,
      permissionError: permOk ? undefined : 'دسترسی ثبت ایمپلنت ندارید.',
      patientMissing: patRes.patientMissing,
      matchedPatientCandidates: patRes.candidates,
      payload: {
        patientId: patRes.best?.id || '',
        patientName: patRes.best?.fullName || String(args.patientQuery || ''),
        toothPalmer: normalizePalmerFromText(String(args.toothPalmer || '')) || 'LR 6',
        doctorName: doc?.name || 'دکتر مهدی امیری',
        brand: String(args.brand || 'Biotem'),
        implantSize: args.implantSize ? String(args.implantSize) : '4.0×10mm',
        surgeryDateKey: surgDate.dateKey,
        osseoMonths: Math.max(1, Number(args.osseoMonths) || 3),
        totalCost: Number(args.totalCostToman) || undefined,
        notes: String(args.notes || ''),
      },
    };
    return proposal;
  }

  // 8. Inventory Proposal
  if (fnName === 'propose_inventory_adjustment') {
    const permOk = hasStaffPermission(ctx, 'inventory_manage');
    const q = normalizePersianPhrase(String(args.itemName || ''));
    const matchedInv = inventory.find((it) => normalizePersianPhrase(it.name).includes(q));
    const action = (['in_purchase', 'out_treatment', 'adjust'].includes(String(args.action || ''))
      ? String(args.action)
      : 'in_purchase') as AiInventoryProposal['payload']['action'];
    const qty = Math.max(1, Math.abs(Number(args.quantityDelta) || 1));
    const expRes = args.expiryDateText
      ? parsePersianColloquialDate(String(args.expiryDateText), todayKey)
      : null;

    const proposal: AiInventoryProposal = {
      id: genProposalId('inv'),
      kind: 'inventory',
      title: action === 'in_purchase' ? 'پیش‌نمایش ورود کالا به انبار' : 'پیش‌نمایش خروج/تعدیل موجودی انبار',
      summary: `${matchedInv?.name || String(args.itemName || 'کالا')} · ${action === 'out_treatment' ? '−' : '+'}${toPersianDigits(qty)} ${matchedInv?.unit || String(args.unit || 'عدد')}`,
      warnings: !matchedInv
        ? [`کالای «${String(args.itemName || '')}» در انبار یافت نشد — در صورت تأیید به عنوان کالای جدید ثبت یا به نزدیک‌ترین کالا متصل می‌شود.`]
        : [],
      permissionsOk: permOk,
      permissionError: permOk ? undefined : 'دسترسی مدیریت انبار (`inventory_manage`) ندارید.',
      payload: {
        itemId: matchedInv?.id,
        itemName: matchedInv?.name || String(args.itemName || ''),
        action,
        quantityDelta: qty,
        unit: matchedInv?.unit || String(args.unit || 'عدد'),
        lotNumber: args.lotNumber ? String(args.lotNumber) : undefined,
        expiryKey: expRes?.matched ? expRes.dateKey : undefined,
        unitCost: Number(args.unitCostToman) || matchedInv?.unitCost || undefined,
        supplier: args.supplier ? String(args.supplier) : matchedInv?.supplier || undefined,
        note: args.note ? String(args.note) : undefined,
      },
    };
    return proposal;
  }

  // 9. SMS Proposal
  if (fnName === 'propose_sms_draft') {
    const patRes = await resolvePatientCandidates(String(args.patientQuery || ''));
    const proposal: AiSmsProposal = {
      id: genProposalId('sms'),
      kind: 'sms',
      title: 'پیش‌نمایش پیامک بیمار',
      summary: `گیرنده: ${patRes.best?.fullName || String(args.patientQuery || 'بیمار')}`,
      warnings: patRes.patientMissing ? ['شماره تماس بیمار در پرونده یافت نشد؛ شماره را وارد کنید.'] : [],
      permissionsOk: true,
      matchedPatientCandidates: patRes.candidates,
      payload: {
        patientId: patRes.best?.id,
        targetName: patRes.best?.fullName || String(args.patientQuery || ''),
        targetPhone: patRes.best?.phone || '',
        title: String(args.title || 'اطلاع‌رسانی کلینیک مینادنتال'),
        body: String(args.body || ''),
      },
    };
    return proposal;
  }

  return null;
}

export async function runVisionAnalysisWithGemini(params: {
  ai: GoogleGenAI;
  imageBase64: string;
  mimeType: string;
  analysisType: 'radiography' | 'check_ocr' | 'invoice_ocr';
  patientName?: string;
  toothPalmer?: string;
  userNote?: string;
  ctx: AuthorizedStaffContext;
}): Promise<AiVisionResponse> {
  const cleanBase64 = params.imageBase64.replace(/^data:[^;]+;base64,/, '');
  const cleanMime = params.mimeType || 'image/jpeg';
  const todayKey = getTodayJalaliKey();

  if (params.analysisType === 'radiography') {
    const promptText = [
      'شما متخصص رادیولوژی دهان، فک و صورت و مشاور بالینی کلینیک دندانپزشکی مینادنتال هستید.',
      'این تصویر رادیوگرافی/بالینی دندانپزشکی را دقیق، ساختارمند و به زبان فارسی تخصصی ولی شفاف تحلیل کنید.',
      params.patientName ? `نام بیمار: ${params.patientName}` : '',
      params.toothPalmer ? `ناحیه/دندان هدف (پالمر): ${params.toothPalmer}` : '',
      params.userNote ? `توضیح پزشک: ${params.userNote}` : '',
      '',
      'خروجی شامل:',
      '۱) یافته‌های اصلی تاج، پوسیدگی بین‌دندانی یا ترمیم‌های موجود (با سیستم پالمر)',
      '۲) وضعیت ریشه، تعداد کانال‌های قابل مشاهده، درمان ریشه قبلی یا ضایعه پری‌اپیکال',
      '۳) سطح استخوان آلوئولار، فورکا یا مجاورت با سینوس/کانال عصب (در صورت دیده‌شدن)',
      '۴) جمع‌بندی و پیشنهاد بررسی‌های تکمیلی بالینی (توجه: تشخیص نهایی بر عهده دندانپزشک معالج است).',
    ]
      .filter(Boolean)
      .join('\n');

    const response = await params.ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { data: cleanBase64, mimeType: cleanMime } },
            { text: promptText },
          ],
        },
      ],
    });

    return {
      ok: true,
      analysisType: 'radiography',
      reply: response.text || 'تحلیل تصویر رادیوگرافی آماده شد.',
      proposals: [],
    };
  }

  // Check OCR or Invoice OCR -> returns BOTH readable summary + editable Preview Card!
  const toolDecl: FunctionDeclaration[] =
    params.analysisType === 'check_ocr'
      ? [AGENT_TOOLS.find((t) => t.name === 'propose_financial_entry')!]
      : [AGENT_TOOLS.find((t) => t.name === 'propose_inventory_adjustment')!];

  const ocrPrompt =
    params.analysisType === 'check_ocr'
      ? [
          `تاریخ امروز شمسی: ${todayKey}`,
          'این تصویر مربوط به یک برگه چک بانکی / چک صیادی ایران است.',
          'تمامی اطلاعات قابل مشاهده شامل: مبلغ (به تومان — اگر به ریال نوشته شده تقسیم بر ۱۰ و به تومان تبدیل کن)، شناسه صیادی ۱۶ رقمی، شماره سریال چک، تاریخ سررسید شمسی (YYYY-MM-DD)، نام بانک و نام صادرکننده/صاحب حساب را استخراج کن.',
          'حتماً ابزار `propose_financial_entry` را فراخوانی کن (پیش‌فرض اگر نوع چک ضمانت یا عادی مشخص نیست، متناسب با متن چک تنظیم شود).',
          params.userNote ? `توضیح کاربر: ${params.userNote}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `تاریخ امروز شمسی: ${todayKey}`,
          'این تصویر فاکتور خرید تجهیزات و متریال دندانپزشکی است.',
          'اقلام کلیدی فاکتور، نام تأمین‌کننده، تاریخ، تعداد و قیمت واحد (به تومان) را استخراج کن و برای اقلام مهم ابزار `propose_inventory_adjustment` با action=`in_purchase` را فراخوانی کن.',
          params.userNote ? `توضیح کاربر: ${params.userNote}` : '',
        ]
          .filter(Boolean)
          .join('\n');

  const response = await params.ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { data: cleanBase64, mimeType: cleanMime } },
          { text: ocrPrompt },
        ],
      },
    ],
    config: {
      tools: [{ functionDeclarations: toolDecl }],
    },
  });

  const grounding = await getAiClinicGroundingSql(todayKey);
  const doctors = grounding.staff.filter((s) => s.active && (s.role === 'doctor' || s.role === 'admin'));
  const allStaff = grounding.staff.filter((s) => s.active);
  const clinicUnits =
    Array.isArray(grounding.reminderPrefs?.clinicUnits) && grounding.reminderPrefs.clinicUnits.length > 0
      ? grounding.reminderPrefs.clinicUnits
      : DEFAULT_CLINIC_UNITS;
  const doctorShifts: DoctorShiftSchedule[] = Array.isArray(grounding.reminderPrefs?.doctorShifts)
    ? grounding.reminderPrefs.doctorShifts
    : [];

  const proposals: AiActionProposal[] = [];
  for (const fc of response.functionCalls || []) {
    const built = await buildValidatedProposal({
      fnName: fc.name || '',
      args: (fc.args || {}) as Record<string, unknown>,
      userPrompt: params.userNote || '',
      todayKey,
      ctx: params.ctx,
      doctors,
      allStaff,
      clinicUnits,
      doctorShifts,
      services: grounding.services,
      labs: grounding.labs,
      inventory: grounding.inventory,
    });
    if (built) proposals.push(built);
  }

  return {
    ok: true,
    analysisType: params.analysisType,
    reply:
      response.text ||
      (proposals.length > 0
        ? 'اطلاعات تصویر با موفقیت خوانده شد. پیش‌نمایش زیر را بررسی و در صورت صحت تأیید کنید.'
        : 'اطلاعاتی از تصویر استخراج شد.'),
    proposals,
  };
}

export async function transcribeAudioWithGemini(params: {
  ai: GoogleGenAI;
  audioBase64: string;
  mimeType: string;
}): Promise<string> {
  const cleanBase64 = params.audioBase64.replace(/^data:[^;]+;base64,/, '');
  const cleanMime = params.mimeType || 'audio/webm';
  const response = await params.ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: 'این فایل صوتی به زبان فارسی و مربوط به دستورات یا یادداشت‌های کلینیک دندانپزشکی است. دقیقاً متن گفته‌شده را به فارسی روان بنویس بدون توضیح اضافه.',
          },
          {
            inlineData: {
              data: cleanBase64,
              mimeType: cleanMime,
            },
          },
        ],
      },
    ],
  });
  return (response.text || '').trim();
}
