# MinaDental (مینادنتال) — Permanent Design System Lock

This specification permanently locks the visual architecture, typography, spacing, component patterns, clinical notation rules, and copy discipline for **MinaDental (مینادنتال)** and any future modules or projects derived from it.

---

## 1. Core Visual Principles
- **Clarity & Zero Clutter (`بدون شلوغی و بدون توضیحات اضافه`)**: Never place explanatory paragraphs, helper prose, or telemetry/system logs inside UI cards or sheets. Every label is short, scannable, and action-oriented.
- **Edge-to-Edge Mobile Ergonomics**: Main module shells use tight outer horizontal padding (`px-1.5 sm:px-3`), leaving maximum horizontal breathing room inside cards.
- **Frosted Glass + Clean White Cards**:
  - Header & segmented tab card: `.glass-surface` with `rounded-[22px]` (`p-3 sm:p-3.5`).
  - Record cards: `rounded-[22px] bg-white/95 border border-slate-200/80 shadow-[0_3px_14px_rgba(15,23,42,0.04)]`.
  - Summary / KPI / Hero cards: `rounded-[24px]` or `rounded-[26px]` with optional colored top accent strip (`border-t-4`) or vibrant module gradient.
  - Creation & Edit Modals: Always use `GlassBottomSheet` (`rounded-t-[28px]`, `border-t-4` in module color, solid sticky header with handle bar, colored `w-11 h-11 rounded-[15px]` icon squircle, title, circular `X` button, `#E8EDF2` backdrop with pure white `rounded-2xl` fields).

---

## 2. Typography & Numeric Discipline
- **Font Family**: `'Vazirmatn', system-ui, -apple-system, sans-serif`, `direction: rtl`.
- **Scale**:
  - Module header title: `text-base sm:text-lg font-black text-slate-900 leading-tight`
  - Module header subtitle: `text-[11px] font-bold text-slate-500`
  - Card primary title (patient/record name): `text-sm font-black text-slate-900`
  - Card secondary metadata (phone, date, subtitle): `text-[11px] font-bold text-slate-500`
  - Micro badges / status pills: `text-[10.5px] font-black rounded-full px-2.5 py-1`
  - Tab chip labels: `text-xs font-extrabold whitespace-nowrap`
  - Hero metric amounts: `text-xl sm:text-2xl font-black tabular-nums`
- **Numbers & Currency**:
  - Always use Persian digits (`toPersianDigits`) and `tabular-nums`.
  - Always use **Integer Toman** (`TomanAmountInput` / `formatToman` / compact `ت` suffix), never decimals or Rials.
  - All dates and calendars must be **100% Iranian Jalali (شمسی)** via `JalaliDatePicker`, `formatJalaliDisplay`, and `jalaali-js` (never display Gregorian years like `2026`).

---

## 3. Non-Repeating Module Color Palette (`src/theme/moduleThemes.ts`)
Each module owns a distinct primary color (`primaryHex`), soft surface (`lightHex`), animated background blobs (`blobAHex` / `blobBHex`), and dark ink (`textDarkHex`):
- **Dashboard**: `#0EA5E9` (Sky)
- **Appointments**: `#0284C7` (Ocean Blue)
- **Patients**: `#10B981` (Emerald)
- **Treatments**: `#8B5CF6` (Violet)
- **Lab**: `#EC4899` (Pink)
- **Implant**: `#06B6D4` (Cyan)
- **Finance**: `#16A34A` (Green)
- **Calendar**: `#C026D3` (Fuchsia)
- **Reminders**: `#EF4444` (Red)
- **Inventory**: `#D97706` (Amber)
- **Messages**: `#0284C7` (Sky Blue)
- **Marketing**: `#DB2777` (Deep Pink)
- **AI Assistant**: `#7C3AED` (Deep Purple)
- **Settings & Staff**: `#6366F1` (Indigo)
- **More**: `#9333EA` (Purple)

---

## 4. Locked Clinical Rules
1. **L-Shaped Palmer Dental Notation (`┘ └ ┐ ┌`) — PERMANENT LOCK**:
   - Never switch to FDI (`11–48`) or Universal (`1–32`) numbering anywhere in cards, forms, pickers, print slips, or patient charts.
   - Always use `PalmerToothPicker`, `PalmerBadge`, `PalmerChart`, and `formatPalmerUnicode`.
2. **Role & Price Lock**:
   - Only doctors/admin with `canEditLockedPrices` (`edit_locked_prices`) can alter locked treatment prices/discounts, change doctor revenue share models, or delete protected financial/clinical records.
3. **2-Step Safety & Zero Browser Popups**:
   - Never call `window.alert`, `window.confirm`, or `window.open`.
   - Use `GlassBottomSheet`, `PrintSlipModal` (`window.print()`), and custom RTL confirmation modals.
4. **Triple-Platform Sync**:
   - Maintain full parity for **PWA**, **Android APK**, and **iOS IPA** (`ios27-glass`, safe-area insets, Haptics, `navigator.share`, `sms:`/`tel:` launchers).

---

## 5. Card & Shell Anatomy
- **Header (`ModulePageShell`)**:
  - Colored icon squircle (`w-11 h-11 rounded-[16px]`) + title & short subtitle on the right.
  - Circular `+` primary action (`w-10 h-10 rounded-full`), circular expandable Search button (`w-10 h-10 rounded-full`), and Back arrow button on the left.
  - Inside header: horizontal scrollable segmented pill track (`bg-slate-200/75 p-1 rounded-[18px]`) with animated white active pill (`rounded-[14px]`).
- **List Cards**:
  - **Patients**: Colored initial squircle avatar (`w-12 h-12 rounded-[16px]`), file number, phone + micro-indicators (allergy/installments/checks), Toman balance or `تسویه`, treatment count, collapsible `دسترسی سریع` 6-cell grid + `چاپ صورت‌حساب` + `پرونده کامل`.
  - **Lab**: Pink flask squircle (`w-11 h-11 rounded-[15px]`), patient + lab name, work type + L-shaped `PalmerBadge` + shade, send/due date + cost, status pill, full-width stage advance button, `چاپ دستور کار` + delete.
  - **Implant**: Cyan anchor squircle (`w-11 h-11 rounded-[15px]`), patient + brand + `PalmerBadge` + status pill, 7-step horizontal progress dots (`planned`, `surgery`, `osseointegration` / `استئواینتگریشن`, `healing`, `impression`, `lab`, `delivered`), placement date + total/remaining Toman, clean stage stepper & delete.
  - **Finance**:
    - Overview: 2 KPI cards (`درآمد کل`, `هزینه‌ها`) + full-width net profit/loss card with top status accent + 4-week Jalali bar chart (`هفته ۱`..`هفته ۴`) + search/filter card + transaction rows with `چاپ قبض`.
    - Installments (`اقساط`): Green top-accent summary hero card (`باقیمانده اقساط فعال`), green `+` button, progress bar + `ثبت پرداخت قسط`.
    - Checks (`چک‌ها`) & Guarantee Checks (`چک ضمانت`) & Promissory Notes (`سفته`): Colored top-accent summary hero card, guarantor/bank metadata, `تسویه` / `برگشت` / `چاپ قبض` / delete.
    - Doctor Shares (`کارکرد پزشک`): Jalali month stepper, purple gradient hero card (`دستمزد پزشک`), itemized breakdown (`دستمزد پزشک`, `لابراتوار`, `مواد مصرفی`, `سایر`, `تخفیف`, `درآمد کل درمان‌ها`), and per-doctor share cards.
  - **Reminders**: 3 KPI cards (`امروز`, `گذشته`, `فوری`), reminder cards with status pill, patient/date/time, `مشاهده بخش`, `تعویق`, `انجام شد`, and `یادآوری جدید` `GlassBottomSheet`.
  - **Staff**: 3-tab switcher (`پرسنل` | `حقوق` | `سهم‌بندی`), circular `+` button opening `GlassBottomSheet`, initial avatars, role + `٪ سهم` badges (never typo `سفع`).
  - **Messages**: Unread/All pill filter (`همه` / `خوانده‌نشده`), priority pills (`فوری` / `مهم` / `عادی`), mark read/unread, SMS link, and `پیام جدید` `GlassBottomSheet`.

---

## 6. Banned UI Copy Lock
Never include marketing hype strings anywhere in UI modules or theme config:
- `فوق هوشمند`
- `فوق پیشرفته`
- `صفر تا صد`
- `جهانی`
