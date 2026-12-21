import type { Appointment, FinancialItem, ImplantStage, LabStage, Treatment } from '../types/clinic';

export type ClinicWorkflowId =
  | 'appointments'
  | 'patients'
  | 'treatments'
  | 'payments'
  | 'checks'
  | 'installments'
  | 'lab'
  | 'implant'
  | 'prescription'
  | 'consent'
  | 'sterilization'
  | 'cash_closing'
  | 'insurance'
  | 'inventory'
  | 'imaging'
  | 'recall'
  | 'doctor_settlement'
  | 'lab_settlement'
  | 'pos_transfers';

export interface WorkflowStepSpec {
  readonly id: string;
  readonly order: number;
  readonly shortLabel: string;
  readonly label: string;
  readonly hint: string;
}

export interface ClinicWorkflowSpec {
  readonly id: ClinicWorkflowId;
  readonly title: string;
  readonly subtitle: string;
  readonly accent: 'blue' | 'emerald' | 'violet' | 'green' | 'amber' | 'indigo' | 'pink' | 'cyan';
  readonly steps: readonly WorkflowStepSpec[];
}

/**
 * LOCKED MASTER HIERARCHY (v4.0.0)
 * Canonical, child-simple step order across all 19 Iranian dental clinic workflows.
 * Protected by `npm run gate:workflow-lock` and `scripts/run-domain-audit-tests.ts`.
 */
export const WORKFLOW_LOCK_VERSION = '4.0.0' as const;

export const LOCKED_WORKFLOW_ORDER: readonly ClinicWorkflowId[] = Object.freeze([
  'appointments',
  'patients',
  'treatments',
  'payments',
  'checks',
  'installments',
  'lab',
  'implant',
  'prescription',
  'consent',
  'sterilization',
  'cash_closing',
  'insurance',
  'inventory',
  'imaging',
  'recall',
  'doctor_settlement',
  'lab_settlement',
  'pos_transfers',
]);

export const LOCKED_CLINIC_WORKFLOWS: Readonly<Record<ClinicWorkflowId, ClinicWorkflowSpec>> =
  Object.freeze({
    appointments: Object.freeze({
      id: 'appointments',
      title: 'مسیر نوبت‌دهی و پذیرش',
      subtitle: 'از رزرو وقت تا ورود به مطب، شروع کار روی یونیت و ارجاع به صندوق',
      accent: 'blue',
      steps: Object.freeze([
        { id: 'scheduled', order: 1, shortLabel: 'رزرو', label: 'رزرو نوبت', hint: 'انتخاب بیمار، پزشک، یونیت و ساعت' },
        { id: 'confirmed', order: 2, shortLabel: 'تأیید', label: 'تأیید نوبت', hint: 'تأیید حضور بیمار (تماس یا پیامک)' },
        { id: 'arrived', order: 3, shortLabel: 'ورود', label: 'حاضر در مطب', hint: 'ثبت ورود بیمار در پذیرش' },
        { id: 'in_progress', order: 4, shortLabel: 'یونیت', label: 'شروع درمان', hint: 'بیمار روی یونیت پزشک است' },
        { id: 'completed', order: 5, shortLabel: 'پایان', label: 'پایان و صندوق', hint: 'ثبت درمان انجام‌شده و تسویه' },
      ]),
    }),
    patients: Object.freeze({
      id: 'patients',
      title: 'مسیر ثبت پرونده بیمار',
      subtitle: 'ثبت سریع هویت، بررسی هشدارهای پزشکی و ارجاع مستقیم به نوبت یا طرح درمان',
      accent: 'emerald',
      steps: Object.freeze([
        { id: 'identity', order: 1, shortLabel: 'هویت', label: 'مشخصات و موبایل', hint: 'نام، شماره تماس و شماره پرونده' },
        { id: 'medical', order: 2, shortLabel: 'پزشکی', label: 'هشدار پزشکی و بیمه', hint: 'حساسیت‌ها، داروها و نوع بیمه' },
        { id: 'saved', order: 3, shortLabel: 'ذخیره', label: 'ذخیره پرونده', hint: 'ذخیره همزمان روی دستگاه و ابر' },
        { id: 'handoff', order: 4, shortLabel: 'قدم بعد', label: 'نوبت یا طرح درمان', hint: 'ثبت اولین نوبت یا چارت دندانی' },
      ]),
    }),
    treatments: Object.freeze({
      id: 'treatments',
      title: 'مسیر روند درمان',
      subtitle: 'از ثبت طرح درمان روی دندان تا اجرا، اتمام و ارسال به صندوق',
      accent: 'violet',
      steps: Object.freeze([
        { id: 'planned', order: 1, shortLabel: 'طرح', label: 'طرح درمان', hint: 'انتخاب دندان، خدمت و برآورد هزینه' },
        { id: 'in_progress', order: 2, shortLabel: 'در حال انجام', label: 'شروع کار', hint: 'آغاز جلسات درمانی توسط پزشک' },
        { id: 'completed', order: 3, shortLabel: 'انجام‌شده', label: 'تکمیل درمان', hint: 'ثبت تاریخ انجام و کارکرد پزشک' },
        { id: 'cashier', order: 4, shortLabel: 'صندوق', label: 'دریافت وجه', hint: 'ارجاع تک‌لمسی به صندوق یا اقساط' },
      ]),
    }),
    payments: Object.freeze({
      id: 'payments',
      title: 'مسیر دریافت وجه و صندوق',
      subtitle: 'مشاهده دقیق مانده بیمار، انتخاب روش پرداخت و صدور قبض',
      accent: 'green',
      steps: Object.freeze([
        { id: 'select_patient', order: 1, shortLabel: 'بیمار و مانده', label: 'انتخاب بیمار', hint: 'نمایش خودکار کل کارکرد و مانده بدهی' },
        { id: 'method', order: 2, shortLabel: 'روش پرداخت', label: 'کارتخوان / نقد / واریز', hint: 'انتخاب دستگاه کارتخوان یا پرداخت ترکیبی' },
        { id: 'save', order: 3, shortLabel: 'ثبت دریافت', label: 'ثبت در صندوق', hint: 'کسر خودکار از بدهی پرونده بیمار' },
        { id: 'receipt', order: 4, shortLabel: 'قبض', label: 'چاپ یا ارسال قبض', hint: 'ارائه رسید رسمی به بیمار' },
      ]),
    }),
    checks: Object.freeze({
      id: 'checks',
      title: 'چرخه کامل چک (دریافت ← صیاد ← خرج یا پاس)',
      subtitle: 'هر چک از لحظه دریافت تا تأیید صیادی، خرج کردن به دیگران یا پاس شدن در حساب',
      accent: 'amber',
      steps: Object.freeze([
        { id: 'received', order: 1, shortLabel: 'دریافت چک', label: 'دریافت از بیمار', hint: 'ثبت بانک، شماره چک، مبلغ و سررسید' },
        { id: 'sayadi', order: 2, shortLabel: 'ثبت صیاد', label: 'تأیید صیادی', hint: 'ثبت شناسه ۱۶ رقمی و تأیید در سامانه صیاد' },
        { id: 'action', order: 3, shortLabel: 'خرج / سررسید', label: 'پاس شدن یا خرج چک', hint: 'وصول در حساب مطب یا خرج به لابراتوار/تجهیزات' },
        { id: 'settled', order: 4, shortLabel: 'تسویه نهایی', label: 'پاس‌شده / خرج‌شده', hint: 'ثبت قطعی در حساب بیمار (یا جایگزینی در صورت برگشت)' },
      ]),
    }),
    installments: Object.freeze({
      id: 'installments',
      title: 'مسیر اقساط بیمار',
      subtitle: 'تقسیط خودکار ماهانه، کنترل چک ضمانت ۱۲۰٪ و وصول قسط به قسط',
      accent: 'indigo',
      steps: Object.freeze([
        { id: 'plan', order: 1, shortLabel: 'طرح اقساط', label: 'مبلغ و تعداد ماه', hint: 'محاسبه خودکار مبلغ و سررسید ماهانه' },
        { id: 'guarantee', order: 2, shortLabel: 'ضمانت ۱۲۰٪', label: 'چک ضمانت (اختیاری)', hint: 'کنترل سقف تعهد در برابر چک ضمانت' },
        { id: 'pay_step', order: 3, shortLabel: 'پرداخت قسط', label: 'وصول قسط بعدی', hint: 'پرداخت تک‌لمسی هر قسط در سررسید' },
        { id: 'done', order: 4, shortLabel: 'تسویه کامل', label: 'پایان و عودت ضمانت', hint: 'تسویه کامل طرح و آزادی چک ضمانت' },
      ]),
    }),
    lab: Object.freeze({
      id: 'lab',
      title: 'مسیر سفارش لابراتوار',
      subtitle: 'ردیابی دقیق رفت‌وبرگشت کار پروتزی از قالب‌گیری تا تحویل به بیمار',
      accent: 'pink',
      steps: Object.freeze([
        { id: 'impression', order: 1, shortLabel: 'قالب‌گیری', label: 'ثبت و قالب‌گیری', hint: 'انتخاب بیمار، دندان، رنگ و لابراتوار' },
        { id: 'sent', order: 2, shortLabel: 'ارسال پیک', label: 'ارسال به لابراتوار', hint: 'تحویل به پیک با کد تأیید و پیامک' },
        { id: 'try_in', order: 3, shortLabel: 'ساخت / پرو', label: 'ساخت و جلسه پرو', hint: 'بررسی فریم، رنگ و تطابق در دهان' },
        { id: 'received', order: 4, shortLabel: 'دریافت مطب', label: 'دریافت از لابراتوار', hint: 'بررسی کیفیت کار و آماده تحویل' },
        { id: 'delivered', order: 5, shortLabel: 'تحویل بیمار', label: 'تحویل و تسویه', hint: 'نصب نهایی برای بیمار و تسویه لابراتوار' },
      ]),
    }),
    implant: Object.freeze({
      id: 'implant',
      title: 'مسیر ایمپلنت (۷ مرحله استاندارد)',
      subtitle: 'پیشروی مرحله‌به‌مرحله از طرح و اسکن فیکسچر تا تحویل روکش نهایی',
      accent: 'cyan',
      steps: Object.freeze([
        { id: 'planned', order: 1, shortLabel: 'طرح و اسکن', label: 'برنامه‌ریزی', hint: 'انتخاب دندان، برند و اسکن بارکد فیکسچر' },
        { id: 'surgery', order: 2, shortLabel: 'جراحی', label: 'جراحی کاشت', hint: 'کاشت فیکسچر و ثبت پزشک جراح' },
        { id: 'osseointegration', order: 3, shortLabel: 'جوش‌خوردن', label: 'استئواینتگریشن', hint: 'دوره ترمیم استخوان و یادآور مراجعات' },
        { id: 'healing', order: 4, shortLabel: 'هیلینگ', label: 'بستن هیلینگ', hint: 'شکل‌دهی لثه پیش از قالب‌گیری' },
        { id: 'impression', order: 5, shortLabel: 'قالب‌گیری', label: 'قالب‌گیری پروتز', hint: 'ثبت تری باز/بسته و اسکن بادی' },
        { id: 'lab', order: 6, shortLabel: 'لابراتوار', label: 'سفارش لابراتوار', hint: 'ارسال خودکار به بخش لابراتوار' },
        { id: 'delivered', order: 7, shortLabel: 'روکش نهایی', label: 'تحویل روکش', hint: 'نصب روکش نهایی و تکمیل پرونده' },
      ]),
    }),
    prescription: Object.freeze({
      id: 'prescription',
      title: 'مسیر نسخه الکترونیک، رادیوگرافی و گواهی حضور',
      subtitle: 'تجویز استاندارد با کد رهگیری تأمین اجتماعی/سلامت، بررسی تداخل دارویی و گواهی حضور رسمی',
      accent: 'emerald',
      steps: Object.freeze([
        { id: 'doctor_ep', order: 1, shortLabel: 'پزشک و کدرهگیری', label: 'پزشک و نسخه الکترونیک', hint: 'انتخاب پزشک و ثبت کد رهگیری تأمین اجتماعی/سلامت' },
        { id: 'drugs', order: 2, shortLabel: 'دارو و تداخل', label: 'اقلام دارویی', hint: 'انتخاب دارو و کنترل خودکار حساسیت و تداخل' },
        { id: 'rad_cert', order: 3, shortLabel: 'گرافی / گواهی', label: 'رادیوگرافی یا گواهی حضور', hint: 'درخواست OPG/CBCT یا صدور گواهی حضور/استراحت' },
        { id: 'print', order: 4, shortLabel: 'چاپ رسمی', label: 'چاپ روی سربرگ مطب', hint: 'چاپ رسمی با مهر، نظام پزشکی و کدملی بیمار' },
      ]),
    }),
    consent: Object.freeze({
      id: 'consent',
      title: 'مسیر رضایت‌نامه و برائت قانونی (مواد ۴۹۵ و ۴۹۶)',
      subtitle: 'انتخاب قالب قانونی، احراز هویت بیمار یا ولی و ثبت امضای دیجیتال معتبر',
      accent: 'indigo',
      steps: Object.freeze([
        { id: 'template', order: 1, shortLabel: 'قالب و دندان', label: 'انتخاب قالب قانونی', hint: 'جراحی، ایمپلنت، اندو، اطفال، زیبایی یا مالی' },
        { id: 'channel', order: 2, shortLabel: 'حضوری / لینک', label: 'روش اخذ امضا', hint: 'امضای حضوری روی تبلت یا ارسال لینک پیامکی با OTP' },
        { id: 'sign', order: 3, shortLabel: 'احراز و امضا', label: 'هویت و امضای دیجیتال', hint: 'کد ملی، نام پدر، شاهد و امضای بیمار/ولی' },
        { id: 'archive', order: 4, shortLabel: 'بایگانی و چاپ', label: 'ذخیره و چاپ رسمی', hint: 'بایگانی ابری و چاپ برائت‌نامه با کد رهگیری' },
      ]),
    }),
    sterilization: Object.freeze({
      id: 'sterilization',
      title: 'مسیر کنترل عفونت و دفترچه اتوکلاو کلاس B',
      subtitle: 'مطابق الزامات بازرسی معاونت درمان وزارت بهداشت برای هر سیکل استریلیزاسیون',
      accent: 'cyan',
      steps: Object.freeze([
        { id: 'cycle_meta', order: 1, shortLabel: 'سیکل و دستگاه', label: 'شماره سیکل و زمان', hint: 'ثبت شماره سیکل، دستگاه کلاس B و اپراتور' },
        { id: 'params', order: 2, shortLabel: 'دما و فشار', label: 'دما و فشار استاندارد', hint: 'کنترل ۱۳۴ درجه سانتی‌گراد و فشار ۲.۱ بار' },
        { id: 'indicators', order: 3, shortLabel: 'بووی‌دیک / اسپور', label: 'تست شیمیایی و اسپور', hint: 'تأیید بووی‌دیک روزانه و تست اسپور هفتگی' },
        { id: 'packs', order: 4, shortLabel: 'بارکد و دفترچه', label: 'بارکد پک و چاپ دفترچه', hint: 'تولید بارکد پک استریل و چاپ دفترچه بازرسی' },
      ]),
    }),
    cash_closing: Object.freeze({
      id: 'cash_closing',
      title: 'مسیر تحویل شیفت و بستن صندوق روزانه',
      subtitle: 'مطابقت دقیق کارتخوان، کارت‌به‌کارت، نقدی و چک روز برای شیفت صبح/عصر و تسویه پزشکان',
      accent: 'green',
      steps: Object.freeze([
        { id: 'shift', order: 1, shortLabel: 'شیفت و تاریخ', label: 'انتخاب شیفت', hint: 'شیفت صبح، شیفت عصر یا کل روز' },
        { id: 'reconcile', order: 2, shortLabel: 'مطابقت دریافتی', label: 'کنترل کارتخوان و نقد', hint: 'بررسی جمع کارتخوان، واریز، نقدی و هزینه‌ها' },
        { id: 'count', order: 3, shortLabel: 'شمارش و تراز', label: 'ثبت نقدی شمارش‌شده', hint: 'محاسبه خودکار کسری یا اضافی صندوق' },
        { id: 'handover', order: 4, shortLabel: 'تحویل و چاپ', label: 'ثبت تحویل و گزارش Z', hint: 'بایگانی تحویل شیفت و چاپ گزارش رسمی روزانه' },
      ]),
    }),
    insurance: Object.freeze({
      id: 'insurance',
      title: 'مسیر بیمه تکمیلی و ارسال لیست بیمه',
      subtitle: 'از ثبت سهم بیمه روی درمان و صدور گواهی هزینه رسمی تا ارسال لیست، وصول و کسورات',
      accent: 'blue',
      steps: Object.freeze([
        { id: 'register', order: 1, shortLabel: 'سهم بیمه', label: 'ثبت سهم بیمه', hint: 'ثبت شرکت بیمه، سهم بیمار و سهم بیمه روی درمان' },
        { id: 'invoice', order: 2, shortLabel: 'گواهی و لیست', label: 'چاپ گواهی / لیست', hint: 'صدور گواهی هزینه رسمی و لیست گروهی شرکت بیمه' },
        { id: 'submitted', order: 3, shortLabel: 'ارسال به بیمه', label: 'ارسال سند بیمه', hint: 'ثبت ارسال پرونده به شرکت بیمه و کد پیگیری لیست' },
        { id: 'settled', order: 4, shortLabel: 'وصول / کسورات', label: 'تسویه نهایی بیمه', hint: 'ثبت واریزی شرکت بیمه، کسورات و ورود خودکار به صندوق' },
      ]),
    }),
    inventory: Object.freeze({
      id: 'inventory',
      title: 'مسیر انبار مصرفی، سفارش خرید و یونیت',
      subtitle: 'کنترل موجودی مواد و فیکسچر با تاریخ انقضا (FEFO)، رسید خرید و تحویل به یونیت‌ها',
      accent: 'amber',
      steps: Object.freeze([
        { id: 'catalog', order: 1, shortLabel: 'کالا و بارکد', label: 'تعریف کالا و بارکد', hint: 'ثبت نام کالا، برند، انقضای FEFO و حداقل هشدار' },
        { id: 'purchase', order: 2, shortLabel: 'سفارش و رسید', label: 'سفارش خرید و ورود', hint: 'ثبت فاکتور فروشنده و ورود خودکار به انبار و مالی' },
        { id: 'dispatch', order: 3, shortLabel: 'مصرف / یونیت', label: 'تحویل به یونیت', hint: 'انتقال به یونیت ۱ تا ۴ یا کسر مصرفی با اسکن بارکد' },
        { id: 'audit', order: 4, shortLabel: 'انبارگردانی', label: 'انبارگردانی و کسری', hint: 'شمارش دوره‌ای و کنترل اقلام کمبود و نزدیک انقضا' },
      ]),
    }),
    imaging: Object.freeze({
      id: 'imaging',
      title: 'مسیر رادیوگرافی و مستندسازی بالینی',
      subtitle: 'ثبت استاندارد گرافی‌های OPG/PA/CBCT و تصاویر قبل و بعد درمان روی پرونده بیمار',
      accent: 'indigo',
      steps: Object.freeze([
        { id: 'category', order: 1, shortLabel: 'نوع و دندان', label: 'نوع گرافی و دندان', hint: 'انتخاب OPG، PA/RVG، CBCT یا عکس قبل و بعد درمان' },
        { id: 'capture', order: 2, shortLabel: 'دوربین / فایل', label: 'ثبت یا آپلود تصویر', hint: 'عکس‌برداری با دوربین یا انتخاب فایل با تاریخ شمسی' },
        { id: 'compare', order: 3, shortLabel: 'مقایسه قبل/بعد', label: 'اسلایدر مقایسه', hint: 'مقایسه زنده قبل و بعد با زوم، کنتراست و روشنایی' },
        { id: 'archive', order: 4, shortLabel: 'بایگانی پرونده', label: 'ذخیره امن ابری', hint: 'ذخیره همزمان روی دستگاه و ابر در پرونده بیمار' },
      ]),
    }),
    recall: Object.freeze({
      id: 'recall',
      title: 'مسیر یادآور و پیگیری دوره‌ای بیماران',
      subtitle: 'مدیریت منظم یادآورهای نوبت فردا، سررسید چک و اقساط، چکاپ ۶ماهه و ثبت نتیجه تماس',
      accent: 'violet',
      steps: Object.freeze([
        { id: 'identify', order: 1, shortLabel: 'شناسایی', label: 'شناسایی پیگیری', hint: 'فیلتر موارد امروز، گذشته و فوری (مالی یا درمانی)' },
        { id: 'contact', order: 2, shortLabel: 'تماس / پیامک', label: 'تماس یا پیامک', hint: 'تماس مستقیم یا ارسال یادآور گروهی نوبت‌های فردا' },
        { id: 'outcome', order: 3, shortLabel: 'نتیجه تماس', label: 'ثبت نتیجه پیگیری', hint: 'ثبت پاسخ نداد، قول پرداخت، نوبت گرفت یا تعویق' },
        { id: 'close', order: 4, shortLabel: 'بایگانی / نوبت', label: 'بستن یا نوبت جدید', hint: 'اتمام پیگیری در تاریخچه یا ثبت نوبت جدید بیمار' },
      ]),
    }),
    doctor_settlement: Object.freeze({
      id: 'doctor_settlement',
      title: 'مسیر تسویه ماهانه پزشکان سر هر ماه',
      subtitle: 'محاسبه سهم کارکرد انجام‌شده پزشک مستقل از بدهی بیمار، کسر هزینه لابراتوار و ثبت پرداخت ماهانه',
      accent: 'violet',
      steps: Object.freeze([
        { id: 'calculate', order: 1, shortLabel: 'جمع کارکرد ماه', label: 'انتخاب ماه و پزشک', hint: 'انتخاب ماه شمسی و بررسی کارکرد انجام‌شده پزشک' },
        { id: 'review_deductions', order: 2, shortLabel: 'کسر لابراتوار', label: 'کنترل کسورات و سهم', hint: 'بررسی هزینه لابراتوار، درصد قرارداد و پرداخت‌های قبلی' },
        { id: 'payout', order: 3, shortLabel: 'پرداخت پایان ماه', label: 'ثبت تسویه با تاریخ', hint: 'ثبت مبلغ پرداختی، تاریخ شمسی، روش و شماره پیگیری' },
        { id: 'slip_archive', order: 4, shortLabel: 'فیش تسویه', label: 'چاپ فیش رسمی پزشک', hint: 'صدور فیش ریز کارکرد و تاریخچه واریزهای ماهانه پزشک' },
      ]),
    }),
    lab_settlement: Object.freeze({
      id: 'lab_settlement',
      title: 'مسیر صورت‌حساب و پرداخت لابراتوارها',
      subtitle: 'تطبیق سفارش‌های تحویلی هر لابراتوار، ثبت پرداخت از پوز یا حساب مطب و نگهداری دفتر با تاریخ',
      accent: 'pink',
      steps: Object.freeze([
        { id: 'orders_summary', order: 1, shortLabel: 'سفارش‌ها', label: 'کارهای لابراتوار', hint: 'مشاهده کل کارهای ارسال‌شده و هزینه هر لابراتوار' },
        { id: 'verify_deliveries', order: 2, shortLabel: 'تطبیق فاکتور', label: 'بررسی مانده بدهی', hint: 'کنترل کارهای تسویه‌نشده و اصلاحی‌های لابراتوار' },
        { id: 'pay_lab', order: 3, shortLabel: 'ثبت پرداخت', label: 'تسویه موردی یا جمعی', hint: 'ثبت پرداخت کارت‌به‌کارت، پوز، نقد یا خرج چک با تاریخ' },
        { id: 'statement', order: 4, shortLabel: 'صورت‌حساب', label: 'دفتر تاریخ‌دار و چاپ', hint: 'نگهداری تاریخچه پرداخت‌ها و چاپ صورت‌حساب رسمی' },
      ]),
    }),
    pos_transfers: Object.freeze({
      id: 'pos_transfers',
      title: 'مسیر حساب پوز و جابجایی به حساب خودم',
      subtitle: 'کنترل دقیق ورودی کارتخوان، ثبت مبالغ جابجاشده به حساب دیگر با تاریخ و مشاهده موجودی دقیق مانده در پوز',
      accent: 'blue',
      steps: Object.freeze([
        { id: 'pos_inflow', order: 1, shortLabel: 'ورودی پوز', label: 'جمع دریافتی کارتخوان', hint: 'ثبت خودکار همه دریافتی‌های کارتخوان درمان و صندوق' },
        { id: 'check_balance', order: 2, shortLabel: 'مانده در پوز', label: 'موجودی فعلی پوز', hint: 'محاسبه دقیق مانده در حساب پوز پس از کسر انتقال‌ها' },
        { id: 'transfer_out', order: 3, shortLabel: 'ثبت جابجایی', label: 'انتقال به حساب خودم', hint: 'ثبت مبلغ انتقالی از پوز به کارت/حساب دیگر با تاریخ و ساعت' },
        { id: 'dated_ledger', order: 4, shortLabel: 'ریز با تاریخ', label: 'گردش تاریخ‌دار پوز', hint: 'گزارش ریز تراکنش‌ها به تفکیک تاریخ، مقصد، پیگیری و اکسل' },
      ]),
    }),
  });

/** Helper: Resolve current 0-based step index for an Appointment */
export function resolveAppointmentStepIndex(status: Appointment['status']): number {
  switch (status) {
    case 'scheduled':
    case 'waitlist':
      return 0;
    case 'confirmed':
      return 1;
    case 'arrived':
      return 2;
    case 'in_progress':
      return 3;
    case 'completed':
      return 4;
    default:
      return 0;
  }
}

/** Helper: Resolve current 0-based step index for a Treatment */
export function resolveTreatmentStepIndex(status: Treatment['status'], remainingDebt = 0): number {
  if (status === 'planned') return 0;
  if (status === 'in_progress') return 1;
  if (status === 'completed') return remainingDebt > 0 ? 2 : 3;
  return 0;
}

/**
 * Helper: Resolve current 0-based step index & human-readable next action for a Check
 * 0: دریافت چک (صیاد ثبت نشده)
 * 1: صیاد ثبت/تأیید شده و در انتظار سررسید (آماده پاس شدن یا خرج چک)
 * 2: در مرحله تعیین تکلیف (سررسید رسیده یا برگشتی نیازمند جایگزینی)
 * 3: تسویه نهایی (پاس‌شده در حساب یا خرج‌شده به گیرنده)
 */
export function resolveCheckLifecycleState(check: Pick<FinancialItem, 'status' | 'sayadiStatus' | 'endorsedTo' | 'dueDateKey'>, todayKey: string): {
  stepIndex: number;
  statusText: string;
  nextActionText: string;
  isEndorsed: boolean;
  isBounced: boolean;
  isSettled: boolean;
} {
  const isEndorsed = Boolean(check.endorsedTo);
  const isBounced = check.status === 'bounced' || check.sayadiStatus === 'bounced';
  const isSettled = check.status === 'paid' || check.status === 'returned';

  if (isSettled) {
    return {
      stepIndex: 3,
      statusText:
        check.status === 'returned'
          ? 'عودت داده شد'
          : isEndorsed
          ? `خرج‌شده به ${check.endorsedTo}`
          : 'پاس‌شده در حساب',
      nextActionText: 'چرخه این چک تکمیل شده است',
      isEndorsed,
      isBounced: false,
      isSettled: true,
    };
  }

  if (isBounced) {
    return {
      stepIndex: 2,
      statusText: 'برگشت‌خورده',
      nextActionText: 'قدم بعد: ثبت چک جایگزین یا پیگیری وصول از بیمار',
      isEndorsed,
      isBounced: true,
      isSettled: false,
    };
  }

  const hasSayadi =
    check.sayadiStatus === 'registered' ||
    check.sayadiStatus === 'confirmed' ||
    check.sayadiStatus === 'cleared';
  const isDueOrPast = Boolean(check.dueDateKey && check.dueDateKey <= todayKey);

  if (!hasSayadi) {
    return {
      stepIndex: 0,
      statusText: 'دریافت‌شده (در انتظار ثبت صیاد)',
      nextActionText: 'قدم بعد: ثبت شناسه صیاد یا در صورت نیاز خرج چک / پاس کردن',
      isEndorsed: false,
      isBounced: false,
      isSettled: false,
    };
  }

  if (isDueOrPast) {
    return {
      stepIndex: 2,
      statusText: 'سررسید رسیده (آماده پاس شدن یا خرج)',
      nextActionText: 'قدم بعد: دکمه «پاس شد» یا «خرج چک» را بزنید',
      isEndorsed: false,
      isBounced: false,
      isSettled: false,
    };
  }

  return {
    stepIndex: 1,
    statusText: 'صیاد تأیید شده · در انتظار سررسید',
    nextActionText: 'قدم بعد: در سررسید «پاس شد» بزنید یا قبل از آن «خرج چک» کنید',
    isEndorsed: false,
    isBounced: false,
    isSettled: false,
  };
}

/** Helper: Resolve current 0-based step index for an Installment Plan */
export function resolveInstallmentStepIndex(params: {
  paidSteps: number;
  totalSteps: number;
  hasGuarantee: boolean;
}): number {
  const { paidSteps, totalSteps, hasGuarantee } = params;
  if (totalSteps > 0 && paidSteps >= totalSteps) return 3;
  if (paidSteps > 0) return 2;
  if (hasGuarantee) return 2;
  return 1;
}

/** Helper: Resolve current 0-based step index for a Lab Order */
export function resolveLabStepIndex(stage: LabStage): number {
  const idx = LOCKED_CLINIC_WORKFLOWS.lab.steps.findIndex((s) => s.id === stage);
  return idx >= 0 ? idx : 0;
}

/** Helper: Resolve current 0-based step index for an Implant Case */
export function resolveImplantStepIndex(stage: ImplantStage): number {
  const idx = LOCKED_CLINIC_WORKFLOWS.implant.steps.findIndex((s) => s.id === stage);
  return idx >= 0 ? idx : 0;
}

/** Helper: Get the next Implant stage in the locked 7-step progression */
export function getNextImplantStage(current: ImplantStage): { id: ImplantStage; label: string } | null {
  const steps = LOCKED_CLINIC_WORKFLOWS.implant.steps;
  const idx = steps.findIndex((s) => s.id === current);
  if (idx < 0 || idx >= steps.length - 1) return null;
  const next = steps[idx + 1];
  return { id: next.id as ImplantStage, label: next.label };
}

/** Helper: Resolve current 0-based step index for an Iranian Insurance Claim */
export function resolveInsuranceClaimStepIndex(
  status?: Treatment['insuranceClaimStatus']
): number {
  switch (status) {
    case 'submitted':
      return 2;
    case 'settled':
    case 'rejected':
      return 3;
    case 'pending':
      return 1;
    default:
      return 0;
  }
}

