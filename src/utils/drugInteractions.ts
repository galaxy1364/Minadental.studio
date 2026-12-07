import type { Patient, PrescriptionLine } from '../types/clinic';

export type InteractionSeverity = 'critical' | 'major' | 'moderate';

export interface DrugInteractionAlert {
  id: string;
  severity: InteractionSeverity;
  title: string;
  mechanism: string;
  recommendation: string;
  matchedTokens: string[];
}

export interface ClinicalRiskEvaluation {
  alerts: DrugInteractionAlert[];
  anesthesiaAlerts: DrugInteractionAlert[];
  highestSeverity: InteractionSeverity | null;
}

type DrugClass =
  | 'penicillin'
  | 'nsaid'
  | 'acetaminophen'
  | 'metronidazole'
  | 'macrolide'
  | 'clindamycin'
  | 'corticosteroid'
  | 'tetracycline'
  | 'fluoroquinolone'
  | 'local_epi';

const DRUG_CLASS_PATTERNS: Array<{ cls: DrugClass; regex: RegExp }> = [
  {
    cls: 'penicillin',
    regex: /آموکسی|کوآموکسی|پنی|پنی‌سیلین|آمپی|amox|co-?amox|augmentin|penicillin|ampicillin/i,
  },
  {
    cls: 'nsaid',
    regex: /ژلوفن|ایبوپروفن|ناپروکسن|مفنامیک|دیکلوفناک|کتوبروفن|کتورو|نوافن|ملوکسیکام|سلکوکسیب|ibuprofen|gelofen|novafen|naproxen|mefenamic|diclofenac|ketorolac|celecoxib|nsaid/i,
  },
  {
    cls: 'acetaminophen',
    regex: /استامینوفن|نوافن|اپاپ|پاراستامول|acetaminophen|paracetamol|apap|novafen/i,
  },
  {
    cls: 'metronidazole',
    regex: /مترونیدازول|فلاژیل|metronidazole|flagyl/i,
  },
  {
    cls: 'macrolide',
    regex: /آزیترو|کلاریترو|اریترو|azithro|clarithro|erythro/i,
  },
  {
    cls: 'clindamycin',
    regex: /کلیندامایسین|clindamycin|dalacin/i,
  },
  {
    cls: 'corticosteroid',
    regex: /دگزامتازون|بتامتازون|پردنیزولون|دگزا|dexa|predniso|betametha|cortico/i,
  },
  {
    cls: 'tetracycline',
    regex: /داکسی|تتراسایکلین|مینوسایکلین|doxy|tetracycline|minocycline/i,
  },
  {
    cls: 'fluoroquinolone',
    regex: /سیپروفلوکساسین|لووفلوکساسین|cipro|levoflox/i,
  },
  {
    cls: 'local_epi',
    regex: /اپی‌نفرین|آدرنالین|لیدوکائین با اپی|epinephrine|adrenaline|lidocaine/i,
  },
];

export function detectDrugClasses(text: string): DrugClass[] {
  const src = String(text || '');
  const found = new Set<DrugClass>();
  for (const item of DRUG_CLASS_PATTERNS) {
    if (item.regex.test(src)) found.add(item.cls);
  }
  return Array.from(found);
}

/**
 * موتور بالینی تداخل دارویی و ریسک سیستمیک دندانپزشکی:
 * بررسی تداخل داروهای نسخه با هم + داروهای مصرفی مزمن بیمار + بیماری‌های زمینه‌ای + بی‌حسی و جراحی
 */
export function evaluateDentalDrugInteractions(
  patient: Partial<Patient> | null | undefined,
  rxLines: PrescriptionLine[],
  plannedProcedureTitle = ''
): ClinicalRiskEvaluation {
  const alerts: DrugInteractionAlert[] = [];
  const anesthesiaAlerts: DrugInteractionAlert[] = [];
  const seenIds = new Set<string>();

  const pushAlert = (target: DrugInteractionAlert[], alert: DrugInteractionAlert) => {
    if (seenIds.has(alert.id)) return;
    seenIds.add(alert.id);
    target.push(alert);
  };

  const checklist = patient?.medicalChecklist || {};
  const patientMedText = `${patient?.medications || ''} ${patient?.medicalAlerts || ''} ${patient?.notes || ''}`;
  const rxNamesText = rxLines.map((r) => `${r.drugName} ${r.dosage} ${r.instructions}`).join(' | ');
  const rxClasses = new Set(detectDrugClasses(rxNamesText));
  const procedureIsSurgical = /جراحی|ایمپلنت|کشیدن|عقل|سینوس|گرفت|پیوند|surgery|implant|extract/i.test(
    plannedProcedureTitle
  );

  // 1) Allergies & Critical Contraindications
  const penicillinAllergy =
    Boolean(checklist.penicillinAllergy) || /پنی|پنی‌سیلین|penicillin|amox/i.test(patient?.medicalAlerts || '');
  if (penicillinAllergy && rxClasses.has('penicillin')) {
    pushAlert(alerts, {
      id: 'crit-penicillin-allergy',
      severity: 'critical',
      title: 'منع مصرف قطعی: آلرژی به خانواده پنی‌سیلین',
      mechanism: 'بیمار سابقه حساسیت به پنی‌سیلین دارد و آموکسی‌سیلین/کوآموکسی‌کلاو خطر شوک آنافیلاکسی ایجاد می‌کند.',
      recommendation: 'داروی پنی‌سیلینی را حذف و از کلیندامایسین ۳۰۰mg یا آزیترومایسین ۲۵۰mg استفاده کنید.',
      matchedTokens: ['آلرژی پنی‌سیلین', 'آموکسی‌سیلین'],
    });
  }

  // 2) Blood thinners / Anticoagulants + NSAIDs / Metronidazole / Macrolides
  const onWarfarin = /وارفارین|warfarin|coumadin/i.test(patientMedText);
  const onAntiplatelet =
    Boolean(checklist.bloodThinners) ||
    /آسپرین|پلاویکس|کلوپیدوگرل|ریواروکسابان|آپیکسابان|زارلتو|aspirin|asa|plavix|clopidogrel|rivaroxaban|apixaban|eliquis|xarelto/i.test(
      patientMedText
    );

  if ((onWarfarin || onAntiplatelet) && rxClasses.has('nsaid')) {
    pushAlert(alerts, {
      id: 'crit-anticoag-nsaid',
      severity: onWarfarin ? 'critical' : 'major',
      title: 'تداخل شدید خونریزی: رقیق‌کننده خون + مسکن NSAID',
      mechanism:
        'مصرف همزمان ایبوپروفن/ژلوفن/ناپروکسن/نوافن با وارفارین یا پلاویکس خطر خونریزی گوارشی و خونریزی پس از جراحی را به شدت افزایش می‌دهد.',
      recommendation: 'به جای NSAID از استامینوفن ۵۰۰mg استفاده کرده و هموستاز موضعی (ترانگزامیک اسید/ژلفوم) آماده کنید.',
      matchedTokens: [onWarfarin ? 'وارفارین' : 'رقیق‌کننده خون', 'NSAID'],
    });
  }

  if (onWarfarin && (rxClasses.has('metronidazole') || rxClasses.has('macrolide'))) {
    pushAlert(alerts, {
      id: 'crit-warfarin-metro-macro',
      severity: 'critical',
      title: 'تداخل خطرناک افزایش INR: وارفارین + مترونیدازول/ماکرولید',
      mechanism: 'مترونیدازول و آزیترومایسین متابولیسم کبدی وارفارین (CYP2C9) را مهار کرده و INR را به سطح خطرناک می‌رسانند.',
      recommendation: 'پایش فوری INR یا انتخاب آنتی‌بیوتیک جایگزین با مشورت پزشک معالج قلب.',
      matchedTokens: ['وارفارین', 'مترونیدازول / آزیترومایسین'],
    });
  }

  // 3) Duplicate / Same-Class Overdose Risk
  const nsaidCount = rxLines.filter((r) => detectDrugClasses(r.drugName).includes('nsaid')).length;
  if (nsaidCount >= 2) {
    pushAlert(alerts, {
      id: 'maj-duplicate-nsaid',
      severity: 'major',
      title: 'تکرار هم‌رده مسکن NSAID (تداخل تجمعی کلیوی/گوارشی)',
      mechanism: 'تجویز همزمان دو داروی NSAID (مثلاً ژلوفن + نوافن یا مفنامیک) باعث سمیت گوارشی و کلیوی مضاعف می‌شود.',
      recommendation: 'فقط یک نوع مسکن NSAID نگه دارید یا در صورت نیاز با استامینوفن خالص ترکیب کنید.',
      matchedTokens: ['چند NSAID همزمان'],
    });
  }

  const apapCount = rxLines.filter((r) => detectDrugClasses(r.drugName).includes('acetaminophen')).length;
  if (apapCount >= 2) {
    pushAlert(alerts, {
      id: 'maj-duplicate-apap',
      severity: 'major',
      title: 'خطر دوز بیش از حد استامینوفن (هپاتوتوکسیسیتی)',
      mechanism: 'بیش از یک قلم حاوی استامینوفن در نسخه وجود دارد (توجه: نوافن نیز حاوی استامینوفن است).',
      recommendation: 'مجموع دوز روزانه استامینوفن نباید از ۳۰۰۰ تا ۴۰۰۰ میلی‌گرم (یا ۲۰۰۰mg در بیماری کبدی) بیشتر شود.',
      matchedTokens: ['استامینوفن تکراری'],
    });
  }

  // 4) Pregnancy & Lactation Alerts
  const isPregnant =
    Boolean(checklist.pregnantOrNursing) || /باردار|حامله|شیرد|pregnant|lactat/i.test(patientMedText);
  if (isPregnant && (rxClasses.has('nsaid') || rxClasses.has('tetracycline') || rxClasses.has('fluoroquinolone'))) {
    pushAlert(alerts, {
      id: 'crit-pregnancy-drugs',
      severity: 'critical',
      title: 'هشدار بارداری / شیردهی: داروهای پرخطر برای جنین',
      mechanism:
        'NSAIDها (به‌ویژه سه‌ماهه سوم خطر بسته شدن مجرای شریانی جنین)، داکسی‌سایکلین (تغییر رنگ دندان جنین) و سیپروفلوکساسین در بارداری منع دارند.',
      recommendation: 'مسکن ایمن استامینوفن و آنتی‌بیوتیک ایمن آموکسی‌سیلین/آزیترومایسین (در صورت نبود آلرژی) جایگزین شود.',
      matchedTokens: ['بارداری', 'NSAID / تتراسایکلین'],
    });
  }

  // 5) Lithium / SSRI / Hypertension + NSAID
  const onLithium = /لیتیوم|lithium/i.test(patientMedText);
  const hasHypertensionOrCardiac =
    Boolean(checklist.hypertension) ||
    Boolean(checklist.heartOrValve) ||
    /فشار\s*خون|لوزارتان|آملودیپین|پروپرانولول|متوپرولول|بتابلاکر|hypertension|losartan|beta/i.test(
      patientMedText
    );
  const onNonSelectiveBetaBlocker = /پروپرانولول|نادولول|تیمولول|کارودیلول|propranolol|carvedilol/i.test(
    patientMedText
  );

  if (onLithium && rxClasses.has('nsaid')) {
    pushAlert(alerts, {
      id: 'crit-lithium-nsaid',
      severity: 'critical',
      title: 'تداخل شدید: لیتیوم + NSAID (مسمومیت لیتیوم)',
      mechanism: 'داروهای NSAID کلیرانس کلیوی لیتیوم را کاهش داده و سطح سرمی آن را سمی می‌کنند.',
      recommendation: 'از تجویز ژلوفن/ایبوپروفن/نوافن خودداری و استامینوفن جایگزین شود.',
      matchedTokens: ['لیتیوم', 'NSAID'],
    });
  }

  if (hasHypertensionOrCardiac && rxClasses.has('nsaid')) {
    pushAlert(alerts, {
      id: 'mod-htn-nsaid',
      severity: 'moderate',
      title: 'احتیاط فشار خون: کاهش اثر داروهای ضد فشار توسط NSAID',
      mechanism: 'مصرف طولانی‌تر از ۳–۵ روز NSAID اثر داروهای لوزارتان/بتابلاکر را کاهش و فشار خون را بالا می‌برد.',
      recommendation: 'حداکثر دوره ۳ روزه با کمترین دوز یا استفاده از استامینوفن توصیه می‌شود.',
      matchedTokens: ['فشار خون بالا', 'NSAID'],
    });
  }

  // 6) Bisphosphonates / Osteonecrosis Alert
  const onBisphosphonate =
    Boolean(checklist.bisphosphonates) ||
    /بیس‌فسفونات|آلندرونات|زولدرونیک|پامیدرونات|پرولیا|دنوسوماب|alendronate|zoledronic|bisphosphonate|prolia|denosumab/i.test(
      patientMedText
    );
  if (onBisphosphonate && (procedureIsSurgical || rxClasses.has('corticosteroid'))) {
    pushAlert(alerts, {
      id: 'crit-mronj-bisphosphonate',
      severity: 'critical',
      title: 'هشدار MRONJ (نکروز استخوان فک): سابقه بیس‌فسفونات / دنوسوماب',
      mechanism:
        'در بیماران مصرف‌کننده بیس‌فسفونات یا پروولیا، کشیدن دندان یا جراحی ایمپلنت و مصرف کورتون ریسک استئونکروز فک دارد.',
      recommendation: 'قبل از جراحی استخوانی حتماً تست CTX / مشاوره پزشک معالج و پروفیلاکسی دقیق ثبت شود.',
      matchedTokens: ['بیس‌فسفونات', 'جراحی / کورتون'],
    });
  }

  // 7) Corticosteroid + Diabetes Alert
  if (Boolean(checklist.diabetes) && rxClasses.has('corticosteroid')) {
    pushAlert(alerts, {
      id: 'mod-diabetes-steroid',
      severity: 'moderate',
      title: 'افزایش قند خون ناشی از دگزامتازون در بیمار دیابتی',
      mechanism: 'کورتیکواستروئیدها قند خون ناشتا و پس از غذا را به طور موقت افزایش می‌دهند.',
      recommendation: 'به بیمار پایش قند خون طی ۴۸ ساعت آینده گوشزد شود.',
      matchedTokens: ['دیابت', 'دگزامتازون'],
    });
  }

  // 8) Local Anesthetic & Vasoconstrictor (Epinephrine) Safety
  if (checklist.anestheticAllergy) {
    pushAlert(anesthesiaAlerts, {
      id: 'crit-anesthetic-allergy',
      severity: 'critical',
      title: 'هشدار حساسیت به بی‌حسی موضعی',
      mechanism: 'در پرونده بیمار حساسیت به ماده بی‌حسی ثبت شده است.',
      recommendation: 'از کارپول با پایه متفاوت (مثلاً آرتیکائین/مپی‌واکائین پس از تست) یا مشاوره آلرژی استفاده کنید.',
      matchedTokens: ['آلرژی بی‌حسی'],
    });
  }

  if (onNonSelectiveBetaBlocker || Boolean(checklist.heartOrValve) || Boolean(checklist.hypertension)) {
    pushAlert(anesthesiaAlerts, {
      id: 'maj-epi-cardiac',
      severity: onNonSelectiveBetaBlocker ? 'major' : 'moderate',
      title: onNonSelectiveBetaBlocker
        ? 'تداخل اپی‌نفرین با بتابلاکر غیرانتخابی (بحران فشار خون)'
        : 'محدودیت دوز اپی‌نفرین در بیمار قلبی / پرفشاری خون',
      mechanism:
        onNonSelectiveBetaBlocker
          ? 'تزریق اپی‌نفرین در بیمار مصرف‌کننده پروپرانولول می‌تواند باعث جهش ناگهانی فشار خون و برادیکاردی شود.'
          : 'دوز بالای آدرنالین خطر تاکی‌کاردی و آریتمی در بیماران قلبی ایجاد می‌کند.',
      recommendation: 'حداکثر ۲ کارپول لیدوکائین ۱:۱۰۰٬۰۰۰ با آسپیراسیون دقیق، یا مپی‌واکائین ۳٪ بدون اپی‌نفرین.',
      matchedTokens: ['بیماری قلبی / بتابلاکر', 'اپی‌نفرین'],
    });
  }

  if (/سندرم متابولیک|پرکاری تیروئید|hyperthyroid|گریوز/i.test(patientMedText)) {
    pushAlert(anesthesiaAlerts, {
      id: 'maj-hyperthyroid-epi',
      severity: 'major',
      title: 'احتیاط اپی‌نفرین در پرکاری تیروئید',
      mechanism: 'در پرکاری تیروئید کنترل‌نشده، اپی‌نفرین می‌تواند طوفان تیروئیدی ایجاد کند.',
      recommendation: 'از بی‌حسی بدون منقبض‌کننده عروق (مپی‌واکائین ۳٪) استفاده شود.',
      matchedTokens: ['تیروئید', 'اپی‌نفرین'],
    });
  }

  // Determine highest severity across all alerts
  const all = [...alerts, ...anesthesiaAlerts];
  const highestSeverity: InteractionSeverity | null = all.some((a) => a.severity === 'critical')
    ? 'critical'
    : all.some((a) => a.severity === 'major')
    ? 'major'
    : all.length > 0
    ? 'moderate'
    : null;

  return { alerts, anesthesiaAlerts, highestSeverity };
}
