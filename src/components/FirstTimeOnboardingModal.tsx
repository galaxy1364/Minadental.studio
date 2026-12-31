import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Calendar,
  CheckCircle2,
  FlaskConical,
  LayoutDashboard,
  Megaphone,
  MessageSquareText,
  MousePointerClick,
  Package,
  Settings,
  Sparkles,
  Stethoscope,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { ModuleId } from '../types/clinic';
import { triggerHaptic } from '../utils/haptics';
import { toPersianDigits } from '../utils/jalali';

interface FirstTimeOnboardingModalProps {
  activeModule?: ModuleId;
  forceOpen?: boolean;
  onClose?: () => void;
  onVisibilityChange?: (visible: boolean) => void;
}

interface SchematicWalkthroughStep {
  shortNode: string;
  title: string;
  clickHint: string;
  description: string;
  resultHint: string;
}

interface ModuleTourSpec {
  moduleTitle: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  accentBg: string;
  steps: SchematicWalkthroughStep[];
}

const MODULE_TOUR_SPECS: Record<ModuleId, ModuleTourSpec> = {
  dashboard: {
    moduleTitle: 'آشنایی اولیه با مینادنتال',
    subtitle: 'فقط یک‌بار هنگام شروع نمایش داده می‌شود',
    icon: LayoutDashboard,
    accentBg: 'bg-sky-600',
    steps: [
      {
        shortNode: 'نوار پایین و منوها',
        title: '۱. ورود به هر بخش با آموزش اختصاصی همان صفحه',
        clickHint: 'کلیک روی آیکون هر بخش (نوبت‌ها، بیماران، مالی، بیشتر)',
        description:
          'هر بخش فقط در اولین باری که وارد آن می‌شوید یک راهنمای شماتیک کوتاه نشان می‌دهد تا نحوه ثبت را ببینید و بعد برای همیشه پنهان می‌شود تا فضای کار تمیز بماند.',
        resultHint: 'شروع کار بدون شلوغی اضافی در صفحه',
      },
      {
        shortNode: 'انتقال هوشمند اطلاعات',
        title: '۲. اتصال خودکار بیمار، دندان و لابراتوار',
        clickHint: 'انتخاب بیمار یا دندان در یک بخش',
        description:
          'نام بیمار، پزشک معالج، شماره دندان و نیاز لابراتوار به صورت خودکار به مراحل بعدی منتقل می‌شوند تا نیاز به جستجوی تکراری نباشد.',
        resultHint: 'کاهش خطا و سرعت چندبرابری پذیرش',
      },
      {
        shortNode: 'فیلدهای ستاره‌دار (*)',
        title: '۳. انتخاب آگاهانه موارد ضروری',
        clickHint: 'پر کردن فیلدهای ستاره‌دار بدون پیش‌فرض تصادفی',
        description:
          'فیلدهای مهم و ستاره‌دار در حالت خالی قرار دارند تا کاربر حتماً مقدار صحیح را انتخاب کند و هیچ رکورد اشتباهی ثبت نشود.',
        resultHint: 'اطمینان از صحت پرونده و اسناد مالی',
      },
    ],
  },
  appointments: {
    moduleTitle: 'راهنمای شماتیک نوبت‌دهی',
    subtitle: 'ثبت نوبت جدید در ۳ حرکت ساده',
    icon: Calendar,
    accentBg: 'bg-[#0066FF]',
    steps: [
      {
        shortNode: 'دکمه + بالا',
        title: '۱. باز کردن فرم نوبت جدید',
        clickHint: 'کلیک روی دکمه سبز «+» در بالای صفحه یا ساعت خالی',
        description:
          'فرم نوبت‌دهی باز می‌شود. بیمار را انتخاب کنید یا مشخصات بیمار جدید را وارد نمایید؛ در صورت بدهکاری بیمار، هشدار مبلغ بدهی همان لحظه نمایش داده می‌شود.',
        resultHint: 'نمایش فوری سابقه و هشدار بدهی بیمار',
      },
      {
        shortNode: 'فیلدهای ستاره‌دار',
        title: '۲. انتخاب پزشک، یونیت، کار جلسه و ساعت',
        clickHint: 'انتخاب گزینه‌های ستاره‌دار (*) در فرم',
        description:
          'تمامی گزینه‌های ضروری مانند پزشک، یونیت، علت مراجعه، ساعت و وضعیت بدون پیش‌فرض هستند تا دقیقاً مطابق برنامه انتخاب شوند.',
        resultHint: 'بررسی خودکار تداخل ساعت و شیفت پزشک',
      },
      {
        shortNode: 'ثبت نوبت',
        title: '۳. ذخیره نوبت و ادامه مسیر درمان',
        clickHint: 'کلیک روی دکمه ثبت نوبت در پایین فرم',
        description:
          'نوبت در لیست روز و تقویم مطب ثبت می‌شود و اطلاعات بیمار و دندان برای مراحل بعدی درمان آماده می‌ماند.',
        resultHint: 'ثبت قطعی در برنامه روزانه مطب',
      },
    ],
  },
  calendar: {
    moduleTitle: 'راهنمای شماتیک تقویم مطب',
    subtitle: 'مشاهده روزهای کاری، تعطیلات و زمان‌های آزاد',
    icon: Calendar,
    accentBg: 'bg-indigo-600',
    steps: [
      {
        shortNode: 'انتخاب روز',
        title: '۱. انتخاب تاریخ مورد نظر روی تقویم',
        clickHint: 'کلیک روی یکی از روزهای ماه در تقویم',
        description:
          'با کلیک روی هر روز، برنامه نوبت‌های همان تاریخ، ساعات پرشده و ساعات آزاد پزشکان و یونیت‌ها نمایش داده می‌شود.',
        resultHint: 'دید شفاف از ظرفیت خالی مطب',
      },
      {
        shortNode: 'رزرو مستقیم',
        title: '۲. ثبت سریع نوبت روی همان تاریخ',
        clickHint: 'کلیک روی دکمه ثبت نوبت در روز انتخاب‌شده',
        description:
          'فرم نوبت‌دهی دقیقاً با تاریخ انتخاب‌شده باز می‌شود تا بدون وارد کردن مجدد تاریخ، نوبت جدید را ثبت کنید.',
        resultHint: 'نوبت‌دهی سریع از روی تقویم',
      },
    ],
  },
  patients: {
    moduleTitle: 'راهنمای شماتیک بخش بیماران',
    subtitle: 'تشکیل پرونده و دسترسی سریع از روی کارت بیمار',
    icon: Users,
    accentBg: 'bg-sky-600',
    steps: [
      {
        shortNode: 'دکمه + پرونده',
        title: '۱. تشکیل پرونده جدید بیمار',
        clickHint: 'کلیک روی دکمه «+» در بالای لیست بیماران',
        description:
          'نام، موبایل، کد ملی و جنسیت (فیلدهای ستاره‌دار) را وارد کنید. هشدارهای پزشکی و بیمه بیمار نیز در همین پنجره قابل ثبت است.',
        resultHint: 'صدور شماره پرونده و ذخیره پروفایل بیمار',
      },
      {
        shortNode: 'نمای ماهانه / کارتی',
        title: '۲. خواندن وضعیت مالی و آیکون‌های ثابت',
        clickHint: 'مشاهده شماره پرونده در سمت چپ کنار بدهکار/تسویه',
        description:
          'شماره پرونده همیشه در جای ثابت سمت چپ کنار وضعیت مالی قرار دارد و در صورت بدهکاری با فلش رو به پایین نمایش داده می‌شود. در حالت کارتی آیکون تماس، پیام و لامپ‌های چک/اقساط/ایمپلنت/لابراتوار در جای ثابت هستند.',
        resultHint: 'هدایت مستقیم با یک کلیک روی هر آیکون',
      },
      {
        shortNode: 'پرونده کامل',
        title: '۳. باز کردن پرونده جامع بیمار',
        clickHint: 'کلیک روی نام بیمار در لیست',
        description:
          'تمام تب‌های درمان، چارت پالمر، مالی، لابراتوار، ایمپلنت و رضایت‌نامه برای همین بیمار یکجا باز می‌شود.',
        resultHint: 'مدیریت متمرکز سوابق بیمار',
      },
    ],
  },
  treatments: {
    moduleTitle: 'راهنمای شماتیک ثبت درمان',
    subtitle: 'از انتخاب دندان تا ارسال خودکار به لابراتوار و مالی',
    icon: Stethoscope,
    accentBg: 'bg-violet-600',
    steps: [
      {
        shortNode: 'بیمار و دندان',
        title: '۱. انتخاب بیمار، پزشک و شماره دندان (پالمر)',
        clickHint: 'کلیک روی بیمار، پزشک و دندان روی نقشه پالمر',
        description:
          'ابتدا بیمار و دندان را انتخاب کنید. اگر قبلاً درمانی مانند عصب‌کشی ثبت شده باشد، ادامه منطقی آن (مانند پست یا روکش) پیشنهاد می‌شود.',
        resultHint: 'پرشدن هوشمند سابقه دندان',
      },
      {
        shortNode: 'خدمت و تیک لابراتوار',
        title: '۲. انتخاب خدمت و تشخیص خودکار لابراتوار',
        clickHint: 'انتخاب خدمت (مثلاً پست و کور یا روکش)',
        description:
          'اگر درمان نیاز به لابراتوار داشته باشد تیک ارسال خودکار به لابراتوار روشن می‌شود؛ در غیر این صورت فقط ثبت مالی انجام می‌گردد.',
        resultHint: 'انتقال خودکار بیمار و دندان به لابراتوار',
      },
      {
        shortNode: 'پیشنهاد پرداخت مالی',
        title: '۳. انتخاب پرداخت نقدی یا انتقال به بخش مالی',
        clickHint: 'کلیک روی ذخیره درمان',
        description:
          'پس از ثبت، پنجره پیشنهادی باز می‌شود تا بلافاصله هزینه را دریافت کنید یا در صورت عدم پرداخت لحظه‌ای، مانده در حساب بیمار ثبت شود.',
        resultHint: 'عدم فراموشی هزینه یا سفارش لابراتوار',
      },
    ],
  },
  finance: {
    moduleTitle: 'راهنمای شماتیک مالی و صندوق',
    subtitle: 'دریافتی، چک صیادی، اقساط و تسویه',
    icon: Wallet,
    accentBg: 'bg-emerald-600',
    steps: [
      {
        shortNode: 'دکمه + تراکنش',
        title: '۱. ثبت دریافتی، چک یا قسط جدید',
        clickHint: 'کلیک روی دکمه «+» و انتخاب نوع تراکنش',
        description:
          'با انتخاب بیمار، مبلغ بدهی باقی‌مانده به صورت خودکار پر می‌شود. روش پرداخت (کارتخوان، نقد یا انتقال بانکی) را با دقت انتخاب کنید.',
        resultHint: 'به‌روزرسانی آنی بدهی بیمار و تراز صندوق',
      },
      {
        shortNode: 'چک، اقساط و پوز',
        title: '۲. پیگیری چک‌های صیادی و اقساط',
        clickHint: 'انتخاب تب‌های چک‌ها، اقساط یا صندوق و پوز',
        description:
          'سررسید چک‌ها و اقساط معوق مشخص می‌شوند و با یک کلیک می‌توانید وضعیت وصول یا خرج چک به لابراتوار را ثبت کنید.',
        resultHint: 'کنترل کامل جریان نقدی مطب',
      },
    ],
  },
  lab: {
    moduleTitle: 'راهنمای شماتیک بخش لابراتوار',
    subtitle: 'دریافت خودکار از درمان و پیگیری تحویل',
    icon: FlaskConical,
    accentBg: 'bg-pink-600',
    steps: [
      {
        shortNode: 'سفارش هوشمند',
        title: '۱. ثبت سفارش لابراتوار بدون جستجوی تکراری',
        clickHint: 'کلیک روی «+» یا تایید سفارش ارجاعی از درمان',
        description:
          'اگر در بخش درمان کار لابراتواری (مثل پست یا روکش) ثبت کرده باشید، بیمار، شماره دندان و پزشک به صورت خودکار در فرم لابراتوار پر می‌شوند.',
        resultHint: 'تایید سریع و ثبت بدون اشتباه',
      },
      {
        shortNode: 'تغییر مرحله',
        title: '۲. پیگیری مراحل تا تحویل نهایی',
        clickHint: 'کلیک روی کارت سفارش و انتخاب مرحله بعد',
        description:
          'از ارسال قالب تا پرو و تحویل به مطب را ثبت کنید؛ هزینه لابراتوار نیز با تسویه مالی هماهنگ می‌شود.',
        resultHint: 'جلوگیری از تاخیر تحویل کار لابراتواری',
      },
    ],
  },
  implant: {
    moduleTitle: 'راهنمای شماتیک بخش ایمپلنت',
    subtitle: 'ثبت کاشت، بارکد فیکسچر و یادآورهای گرافی',
    icon: Stethoscope,
    accentBg: 'bg-cyan-600',
    steps: [
      {
        shortNode: 'پرونده ایمپلنت',
        title: '۱. ثبت دندان، برند، بارکد و مرحله جراحی',
        clickHint: 'کلیک روی «+» و انتخاب دندان‌های کاشت',
        description:
          'دندان، برند ایمپلنت، پزشک جراح و جراحی‌های مکمل را وارد کنید. تاریخ‌های هیلینگ، قالب‌گیری و تحویل پروتز خودکار محاسبه می‌شوند.',
        resultHint: 'پرونده فنی کامل با شماره ردیابی قطعه',
      },
      {
        shortNode: 'یادآور CBCT / OPG',
        title: '۲. صدور خودکار یادآور گرافی ۲ و ۱ روز قبل',
        clickHint: 'ثبت تاریخ نوبت یا جراحی مرحله‌ای',
        description:
          'سیستم دو روز و یک روز پیش از موعد، نیاز به CBCT یا OPG جدید را یادآوری می‌کند تا بیمار با مدارک کامل مراجعه کند.',
        resultHint: 'آمادگی کامل پیش از جراحی و پروتز',
      },
    ],
  },
  reminders: {
    moduleTitle: 'راهنمای شماتیک یادآورها و پیگیری',
    subtitle: 'چکاپ دوره‌ای، سررسید اقساط و تماس ۲۴ ساعته',
    icon: Bell,
    accentBg: 'bg-amber-600',
    steps: [
      {
        shortNode: 'صف پیگیری امروز',
        title: '۱. بررسی بیماران نیازمند تماس یا پیام',
        clickHint: 'انتخاب فیلتر امروز، چک/قسط یا چکاپ دوره‌ای',
        description:
          'تمام پیگیری‌های روز از جمله بیماران پس از جراحی، چکاپ‌های دوره‌ای و موعد چک‌ها یکجا نمایش داده می‌شوند.',
        resultHint: 'اولویت‌بندی تماس‌های روزانه منشی',
      },
      {
        shortNode: 'تماس یا پیامک مستقیم',
        title: '۲. اقدام سریع و بستن یادآور',
        clickHint: 'کلیک روی دکمه تماس، پیامک یا انجام شد',
        description:
          'پس از برقراری تماس یا ارسال پیام، وضعیت پیگیری را ثبت کنید تا تاریخچه ارتباط بیمار کامل بماند.',
        resultHint: 'افزایش مراجعات منظم بیماران',
      },
    ],
  },
  inventory: {
    moduleTitle: 'راهنمای شماتیک انبار و اتوکلاو',
    subtitle: 'کنترل موجودی یونیت‌ها و سیکل‌های استریل',
    icon: Package,
    accentBg: 'bg-teal-600',
    steps: [
      {
        shortNode: 'کالای جدید +',
        title: '۱. ثبت کالا، حداقل موجودی و محل نگهداری',
        clickHint: 'کلیک روی «+» برای افزودن متریال یا ابزار',
        description:
          'نام کالا، واحد، موجودی فعلی و انبار یا یونیت را ثبت کنید تا در صورت رسیدن به حداقل موجودی هشدار داده شود.',
        resultHint: 'جلوگیری از اتمام ناگهانی متریال درمانی',
      },
      {
        shortNode: 'استریل و کاردکس',
        title: '۲. ثبت سیکل اتوکلاو و گردش مصرف',
        clickHint: 'انتخاب تب اتوکلاو یا گردش انبار',
        description:
          'سیکل‌های استریل اتوکلاو کلاس B و انتقال کالا بین انبار و یونیت‌ها در کاردکس ثبت می‌شوند.',
        resultHint: 'ثبت کامل مستندات بهداشت و مصرف',
      },
    ],
  },
  messages: {
    moduleTitle: 'راهنمای شماتیک پیام‌ها',
    subtitle: 'ارسال پیامک از خط مستقیم گوشی یا پنل',
    icon: MessageSquareText,
    accentBg: 'bg-violet-600',
    steps: [
      {
        shortNode: 'ارسال پیام +',
        title: '۱. انتخاب بیمار و الگوی پیام آماده',
        clickHint: 'کلیک روی «+» یا آیکون پیام کنار کارت بیمار',
        description:
          'نام بیمار یا شماره موبایل را انتخاب کرده و متن یادآور نوبت، بدهی یا پیگیری درمان را با خط مستقیم یا پنل ارسال کنید.',
        resultHint: 'ثبت آرشیو تمام پیام‌های ارسالی بیمار',
      },
    ],
  },
  marketing: {
    moduleTitle: 'راهنمای شماتیک بازاریابی و جذب',
    subtitle: 'تحلیل معرف‌ها و کمپین‌های پیامکی',
    icon: Megaphone,
    accentBg: 'bg-rose-600',
    steps: [
      {
        shortNode: 'گزارش معرف‌ها',
        title: '۱. بررسی منبع آشنایی بیماران و ارسال کمپین',
        clickHint: 'مشاهده بیشترین معرف‌ها و انتخاب گروه هدف',
        description:
          'متوجه می‌شوید کدام مسیر (بیماران قبلی، اینستاگرام و...) بیشترین مراجع را آورده و پیام‌های پیگیری هدفمند ارسال می‌کنید.',
        resultHint: 'رشد هدفمند بیماران کلینیک',
      },
    ],
  },
  ai: {
    moduleTitle: 'راهنمای شماتیک دستیار هوشمند',
    subtitle: 'خلاصه‌سازی پرونده و پاسخ سریع به سوالات مطب',
    icon: Sparkles,
    accentBg: 'bg-indigo-600',
    steps: [
      {
        shortNode: 'گفتگو و دستور',
        title: '۱. پرسش درباره برنامه امروز، بدهکاران یا پرونده‌ها',
        clickHint: 'نوشتن سوال در کادر پایین صفحه',
        description:
          'می‌توانید فهرست بدهکاران، برنامه پزشکان یا خلاصه کارهای باز را مستقیماً بپرسید و پاسخ سریع بگیرید.',
        resultHint: 'دسترسی سریع به آمار و خلاصه‌ها',
      },
    ],
  },
  settings: {
    moduleTitle: 'راهنمای شماتیک تنظیمات مطب',
    subtitle: 'مدیریت پزشکان، تعرفه‌ها، لابراتوارها و پشتیبان',
    icon: Settings,
    accentBg: 'bg-slate-700',
    steps: [
      {
        shortNode: 'تعرفه‌ها و کادر',
        title: '۱. تنظیم فهرست پزشکان، درصد سهم و تعرفه درمان‌ها',
        clickHint: 'کلیک روی تب کارکنان یا تعرفه‌ها',
        description:
          'نام پزشکان، سطح دسترسی، درصد سهم پزشک و قیمت پایه خدمات را یک‌بار تنظیم کنید تا در تمام بخش‌ها به صورت خودکار استفاده شوند.',
        resultHint: 'محاسبه دقیق سهم پزشک و تعرفه درمان‌ها',
      },
      {
        shortNode: 'پشتیبان و کالرآیدی',
        title: '۲. تنظیم کالرآیدی و نسخه پشتیبان امن',
        clickHint: 'انتخاب تب پشتیبان‌گیری یا کالرآیدی',
        description:
          'از اطلاعات مطب بکاپ بگیرید یا اتصال تماس ورودی را فعال کنید تا هنگام زنگ خوردن، پرونده بیمار باز شود.',
        resultHint: 'امنیت داده‌ها و پذیرش سریع تلفنی',
      },
    ],
  },
  more: {
    moduleTitle: 'راهنمای منوی ابزارهای بیشتر',
    subtitle: 'دسترسی سریع به تمام ماژول‌های کلینیک',
    icon: LayoutDashboard,
    accentBg: 'bg-slate-700',
    steps: [
      {
        shortNode: 'انتخاب بخش',
        title: '۱. ورود به بخش‌های تخصصی مطب',
        clickHint: 'کلیک روی هر کارت (لابراتوار، ایمپلنت، انبار، یادآورها)',
        description:
          'بخش‌های تخصصی مانند لابراتوار، ایمپلنت، انبار، پیام‌ها و تنظیمات از این منو باز می‌شوند و هر کدام در اولین ورود راهنمای کوتاه خود را دارند.',
        resultHint: 'دسترسی یکپارچه به تمام ابزارهای مطب',
      },
    ],
  },
};

const MODULE_TOUR_STORAGE_PREFIX = 'minadental_module_tour_seen_v1_';
const LEGACY_DASHBOARD_KEY = 'minadental_first_install_walkthrough_shown_v1';

function hasSeenModuleTour(mod: ModuleId): boolean {
  try {
    if (localStorage.getItem(`${MODULE_TOUR_STORAGE_PREFIX}${mod}`) === 'true') {
      return true;
    }
    if (mod === 'dashboard' && localStorage.getItem(LEGACY_DASHBOARD_KEY) === 'true') {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function markModuleTourSeen(mod: ModuleId): void {
  try {
    localStorage.setItem(`${MODULE_TOUR_STORAGE_PREFIX}${mod}`, 'true');
    if (mod === 'dashboard') {
      localStorage.setItem(LEGACY_DASHBOARD_KEY, 'true');
    }
  } catch {
    // ignore storage errors
  }
}

export const FirstTimeOnboardingModal: React.FC<FirstTimeOnboardingModalProps> = ({
  activeModule = 'dashboard',
  forceOpen = false,
  onVisibilityChange,
  onClose,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeStepIdx, setActiveStepIdx] = useState(0);

  const effectiveModule: ModuleId = MODULE_TOUR_SPECS[activeModule] ? activeModule : 'dashboard';
  const spec = MODULE_TOUR_SPECS[effectiveModule];
  const steps = spec.steps;
  const currentStep = steps[Math.min(activeStepIdx, steps.length - 1)];

  useEffect(() => {
    setActiveStepIdx(0);
    if (forceOpen) {
      setIsOpen(true);
      return;
    }
    setIsOpen(!hasSeenModuleTour(effectiveModule));
  }, [effectiveModule, forceOpen]);

  React.useLayoutEffect(() => {
    onVisibilityChange?.(isOpen && Boolean(currentStep));
  }, [isOpen, currentStep, onVisibilityChange]);

  const handleFinish = () => {
    triggerHaptic('success');
    markModuleTourSeen(effectiveModule);
    setIsOpen(false);
    onClose?.();
  };

  if (!isOpen || !currentStep) return null;

  const HeaderIcon = spec.icon;

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={spec.moduleTitle}
      className="fixed inset-0 z-[70] bg-slate-900/80 flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div className="w-full max-w-md rounded-[28px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 pt-5 pb-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-10 h-10 rounded-2xl ${spec.accentBg} text-white flex items-center justify-center shrink-0 shadow-sm`}
            >
              <HeaderIcon className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-slate-900 dark:text-slate-100 truncate">
                {spec.moduleTitle}
              </h2>
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 leading-snug">
                {spec.subtitle} ·{' '}
                <span className="whitespace-nowrap">
                  گام {toPersianDigits(activeStepIdx + 1)} از {toPersianDigits(steps.length)}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleFinish}
            aria-label="بستن راهنما"
            className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Schematic Interactive Preview + Persian Explanation */}
        <div className="p-4 sm:p-5 space-y-4">
          {/* Interactive Schematic Wireframe Flow */}
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-3 sm:p-3.5 space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {steps.map((st, idx) => {
                const active = idx === activeStepIdx;
                const passed = idx < activeStepIdx;
                return (
                  <button
                    key={st.shortNode}
                    type="button"
                    onClick={() => {
                      triggerHaptic('selection');
                      setActiveStepIdx(idx);
                    }}
                    aria-current={active ? 'step' : undefined}
                    className={`relative min-w-0 rounded-xl border px-2 py-2.5 text-center transition focus-visible:outline-2 focus-visible:outline-violet-500 flex flex-col items-center justify-center gap-0.5 ${
                      active
                        ? 'bg-white dark:bg-slate-900 border-violet-500 ring-2 ring-violet-500/20 text-violet-900 dark:text-violet-100 shadow-sm'
                        : passed
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                        : 'bg-white/80 dark:bg-slate-900/50 border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 text-[11px] font-black tabular-nums">
                      <span>گام {toPersianDigits(idx + 1)}</span>
                      {passed && <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" aria-hidden="true" />}
                    </span>
                    <span className="block text-[11px] font-bold leading-snug text-center">
                      {st.shortNode}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pt-1 space-y-2.5">
              <div className="rounded-xl bg-violet-50/90 dark:bg-violet-950/50 border border-violet-200/80 dark:border-violet-800/70 px-3 py-2 flex items-center gap-2 text-violet-900 dark:text-violet-200">
                <MousePointerClick className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />
                <span className="text-[11px] font-black leading-snug">
                  کلیک روی صفحه: {currentStep.clickHint}
                </span>
              </div>

              <div className="space-y-1.5 px-0.5">
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 leading-snug">
                  {currentStep.title}
                </h3>
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300 leading-relaxed">
                  {currentStep.description}
                </p>
              </div>

              <div className="rounded-xl bg-emerald-50/85 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 px-3 py-2 flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-[11px] font-black leading-snug">نتیجه: {currentStep.resultHint}</span>
              </div>
            </div>
          </div>

          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 text-center leading-relaxed">
            این آموزش فقط همین یک‌بار برای این بخش نمایش داده می‌شود و پس از تایید ناپدید می‌گردد.
          </p>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2.5">
          {steps.length > 1 && (
            <button
              type="button"
              disabled={activeStepIdx === 0}
              onClick={() => {
                triggerHaptic('light');
                setActiveStepIdx((prev) => Math.max(0, prev - 1));
              }}
              className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-black text-slate-700 dark:text-slate-200 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1 transition"
            >
              <ArrowRight className="w-4 h-4" />
              <span>قبلی</span>
            </button>
          )}

          {activeStepIdx < steps.length - 1 ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setActiveStepIdx((prev) => Math.min(steps.length - 1, prev + 1));
              }}
              className="flex-1 py-2.5 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black shadow-md flex items-center justify-center gap-1.5 transition"
            >
              <span>مرحله بعد</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="flex-1 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-md flex items-center justify-center gap-1.5 transition"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>فهمیدم، دیگر نمایش نده</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
