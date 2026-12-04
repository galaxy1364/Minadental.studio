import { formatPalmerUnicode } from '../components/PalmerBadge';

export type PostOpProtocolId =
  | 'implant'
  | 'extraction'
  | 'endo'
  | 'prostho'
  | 'restorative'
  | 'perio';

export interface PostOpProtocol {
  id: PostOpProtocolId;
  title: string;
  shortLabel: string;
  needs24hCallByDefault: boolean;
  instructions: string[];
  warningSigns: string[];
}

export const POST_OP_PROTOCOLS: PostOpProtocol[] = [
  {
    id: 'implant',
    title: 'مراقبت‌های پس از جراحی ایمپلنت و پیوند استخوان',
    shortLabel: 'جراحی ایمپلنت',
    needs24hCallByDefault: true,
    instructions: [
      'گاز استریل روی محل جراحی را به مدت ۴۵ تا ۶۰ دقیقه با فشار ملایم نگه دارید و از تف کردن یا مکیدن با نی خودداری کنید.',
      'تا ۲۴ ساعت اول از کمپرس یخ (۱۵ دقیقه روی صورت، ۱۵ دقیقه استراحت) برای کاهش تورم استفاده کنید.',
      'تا ۲۴ ساعت دهان را شستشو ندهید؛ از روز دوم روزی ۲ بار با سرم شستشو یا دهانشویه کلرهگزیدین به‌آرامی شستشو دهید.',
      'داروهای تجویزشده (آنتی‌بیوتیک و مسکن) را دقیق و سر ساعت مصرف کنید و تا ۷۲ ساعت از غذاهای نرم و خنک استفاده نمایید.',
      'حداقل تا ۷ روز از مصرف سیگار، قلیان و فعالیت ورزشی سنگین خودداری کنید.',
    ],
    warningSigns: [
      'خونریزی فعال و مداوم پس از ۲۴ ساعت',
      'تب بالای ۳۸ درجه یا تورم شدید و رو به افزایش پس از روز سوم',
      'بی‌حسی پایدار لب یا چانه پس از رفع اثر بی‌حسی',
    ],
  },
  {
    id: 'extraction',
    title: 'مراقبت‌های پس از کشیدن و جراحی دندان عقل',
    shortLabel: 'جراحی / کشیدن',
    needs24hCallByDefault: true,
    instructions: [
      'گاز استریل را حداقل ۴۵ دقیقه محکم گاز بگیرید؛ نشت مختصر خونابه تا ۲۴ ساعت طبیعی است.',
      'در ۲۴ ساعت اول از تف کردن، شستشوی شدید دهان، نوشیدن مایعات داغ و استفاده از نی پرهیز کنید تا لخته خون حفظ شود.',
      'کمپرس سرد در ۶ ساعت اول (به‌صورت متناوب) به کاهش تورم کمک می‌کند.',
      'از روز بعد با آب نمک ولرم رقیق به‌آرامی دهان را شستشو دهید و مسواک زدن سایر دندان‌ها را ادامه دهید.',
      'در صورت داشتن بخیه غیرجذبی، ۷ تا ۱۰ روز بعد برای کشیدن بخیه مراجعه نمایید.',
    ],
    warningSigns: [
      'درد شدید و ضربان‌دار ۳ تا ۴ روز پس از کشیدن (احتمال حفره خشک)',
      'خونریزی شدید که با گاز استریل متوقف نشود',
      'تب، بوی بد شدید یا دشواری در باز کردن دهان',
    ],
  },
  {
    id: 'endo',
    title: 'مراقبت‌های پس از درمان ریشه (عصب‌کشی)',
    shortLabel: 'عصب‌کشی',
    needs24hCallByDefault: false,
    instructions: [
      'تا رفع کامل بی‌حسی از جویدن غذا پرهیز کنید تا لب یا گونه گاز گرفته نشود.',
      'درد خفیف یا حساسیت هنگام جویدن تا ۳ الی ۵ روز طبیعی است و با مسکن تجویزشده کنترل می‌شود.',
      'تا زمان انجام ترمیم نهایی یا روکش، با دندان عصب‌کشی‌شده غذای سفت نجوید تا از شکستگی تاج جلوگیری شود.',
      'در صورت افتادن پانسمان موقت، جهت پانسمان مجدد با مطب تماس بگیرید.',
    ],
    warningSigns: [
      'تورم لثه یا صورت',
      'درد شدید که با مسکن آرام نشود یا تشدید شود',
      'احساس بلندی پانسمان هنگام بستن دندان‌ها',
    ],
  },
  {
    id: 'prostho',
    title: 'مراقبت‌های پس از روکش، بریج و لمینت',
    shortLabel: 'روکش / لمینت',
    needs24hCallByDefault: false,
    instructions: [
      'تا ۲ ساعت پس از چسباندن روکش یا لمینت، از خوردن غذا خودداری کنید و در ۲۴ ساعت اول غذاهای سفت نجوید.',
      'حساسیت مختصر به سرما یا گرما در روزهای اول طبیعی است و به‌تدریج برطرف می‌شود.',
      'نخ دندان و مسواک نرم را به‌طور روزانه استفاده کنید (برای بریج از سوپرفلاس یا نخ زیربریج استفاده نمایید).',
      'از شکستن آجیل، یخ یا باز کردن اشیا با دندان‌های روکش و لمینت‌شده اکیداً خودداری کنید.',
    ],
    warningSigns: [
      'احساس بلندی روکش هنگام جویدن یا درد فک',
      'لق شدن روکش موقت یا دائم',
    ],
  },
  {
    id: 'restorative',
    title: 'مراقبت‌های پس از ترمیم و پرکردن دندان',
    shortLabel: 'ترمیم / کامپوزیت',
    needs24hCallByDefault: false,
    instructions: [
      'تا رفع کامل اثر بی‌حسی از خوردن غذا و نوشیدنی داغ خودداری کنید.',
      'در ترمیم همرنگ (کامپوزیت)، تا ۲۴ ساعت مصرف چای، قهوه و خوراکی‌های رنگی را محدود کنید.',
      'در صورت ترمیم آمالگام، تا ۲۴ ساعت با سمت ترمیم‌شده غذای سفت نجوید.',
      'حساسیت خفیف به سرما تا چند روز پس از ترمیم‌های عمیق طبیعی است.',
    ],
    warningSigns: [
      'احساس بلندی پرکردگی هنگام روی‌هم گذاشتن دندان‌ها',
      'درد شدید یا خودبه‌خودی شبانه',
    ],
  },
  {
    id: 'perio',
    title: 'مراقبت‌های پس از جرم‌گیری و درمان لثه',
    shortLabel: 'جرم‌گیری / لثه',
    needs24hCallByDefault: false,
    instructions: [
      'حساسیت خفیف دندان‌ها به آب سرد و خونریزی مختصر لثه تا ۴۸ ساعت طبیعی است.',
      'از خمیردندان ضدحساسیت و مسواک نرم استفاده کرده و شستشو با آب‌نمک ولرم انجام دهید.',
      'تا ۲۴ ساعت از مصرف نوشیدنی‌های خیلی سرد، داغ یا رنگی و دخانیات خودداری کنید.',
    ],
    warningSigns: [
      'خونریزی مداوم یا تورم شدید لثه پس از ۴۸ ساعت',
    ],
  },
];

export function detectPostOpProtocol(treatmentTitle?: string | null): PostOpProtocol {
  const t = String(treatmentTitle || '').toLowerCase();
  if (t.includes('ایمپلنت') || t.includes('implant') || t.includes('پیوند') || t.includes('فیکسچر')) {
    return POST_OP_PROTOCOLS[0];
  }
  if (t.includes('عقل') || t.includes('جراحی') || t.includes('کشیدن') || t.includes('نهفته') || t.includes('extract')) {
    return POST_OP_PROTOCOLS[1];
  }
  if (t.includes('عصب') || t.includes('ریشه') || t.includes('اندو') || t.includes('endo') || t.includes('پالپ')) {
    return POST_OP_PROTOCOLS[2];
  }
  if (t.includes('روکش') || t.includes('بریج') || t.includes('لمینت') || t.includes('ونیر') || t.includes('پروتز') || t.includes('crown')) {
    return POST_OP_PROTOCOLS[3];
  }
  if (t.includes('جرم') || t.includes('لثه') || t.includes('پریو') || t.includes('بروساژ')) {
    return POST_OP_PROTOCOLS[5];
  }
  return POST_OP_PROTOCOLS[4];
}

export function buildPostOpMessage(params: {
  protocol: PostOpProtocol;
  patientName: string;
  toothPalmer?: string;
  clinicName: string;
  clinicPhone?: string;
}): string {
  const { protocol, patientName, toothPalmer, clinicName, clinicPhone } = params;
  const toothPart = toothPalmer ? ` (دندان ${formatPalmerUnicode(toothPalmer)})` : '';
  const lines = [
    `${patientName} عزیز، با آرزوی سلامتی؛`,
    `${protocol.title}${toothPart}:`,
    ...protocol.instructions.slice(0, 4).map((item, i) => `${i + 1}) ${item}`),
    `در صورت بروز علائم غیرعادی (${protocol.warningSigns[0] || 'درد یا خونریزی شدید'}) با ${clinicName}${clinicPhone ? ` (${clinicPhone})` : ''} تماس بگیرید.`,
  ];
  return lines.join('\n');
}
