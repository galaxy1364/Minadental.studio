# V8 Clinical Hazard Register (`docs/engineering/V8_CLINICAL_HAZARD_REGISTER.md`)

| شناسه | خطر بالینی | علت محتمل | کنترل / کاهش خطر فعلی | آزمون / مدرک | وضعیت باقیمانده | بازبین بالینی |
|---|---|---|---|---|---|---|
| `HZ-001` | انتخاب یا اتصال بیمار اشتباه | نام‌های تکراری یا تلفن مشترک | تطبیق اجباری فقط با `patientId` تغییرناپذیر در `clinicalIdentity.ts`, `LabAndImplantModule`, `ImplantOrderFormSheet`, `FullMouthVisitPlannerSheet`, `patientTags.ts` | `scripts/v8-clinical-integrity.test.ts` (`IMP-T001`), `M04-M05-REG-001` | پایین (نیازمند UAT انسانی) | `PENDING` |
| `HZ-002` | انتخاب یا جابه‌جایی دندان اشتباه | اشتباه چپ/راست یا شیری/دائمی | نرمال‌سازی یکتای ۳۲ دندان دائمی و ۲۰ دندان شیری (`normalizeToothPalmerKey`) | `scripts/v8-clinical-integrity.test.ts` (`MD-V8-004`) | پایین (نیازمند تأیید دندانپزشک) | `PENDING` |
| `HZ-003` | نبود هشدار پزشکی | یکی دانستن اطلاعات دریافت‌نشده با سالم بودن | تفکیک `not_collected` و `confirmed_none` در pack/unpack SQL | `scripts/v8-clinical-integrity.test.ts` (`MD-V8-003`), `V4-MED-001` | پایین | `PENDING` |
| `HZ-004` | از دست رفتن پرونده بالینی | قطع شبکه، حذف زودهنگام صف آفلاین | تأیید صریح `ack.ok === true` روی هر ۷ نوع outbox + Supabase PG17 `27/27 RLS` و `21` تریگر | `tests/patient-ui-v5.mjs` (`3/3 MD_UI_DROP=1`), `v6-bug-v5-004-replay-audit.ts` (Supabase PG17) | متوسط تا تنظیم `STAFF_SESSION_SECRET` | `PENDING` |
| `HZ-005` | تکمیل اشتباه درمان | برداشت تکمیل درمان از تسویه مالی | جداسازی کامل FSM بالینی (`stateMachines.ts`) از وضعیت پرداخت | `scripts/v8-clinical-integrity.test.ts` (`MD-V8-022`) | پایین | `PENDING` |
| `HZ-006` | ویرایش غیرمجاز بالینی | نبود کنترل نقش در API | RBAC سمت سرور + RLS `27/27` جدول روی Supabase PG17 | `MD-TC-HTTP-01..03`, CSV Supabase | نیازمند `STAFF_SESSION_SECRET` در تولید | `PENDING` |
| `HZ-007` | تخصیص مالی اشتباه به ایمپلنت | چند ایمپلنت یا نام مشابه | شکست بسته (`ImplantAllocationError`) در تخصیص مبهم | `scripts/v8-clinical-integrity.test.ts` (`IMP-T002/T003`) | پایین | `PENDING` |
| `HZ-008` | تخصیص اشتباه لابراتوار | تکیه بر نام بیمار در فرم لابراتوار | حذف fallback نام در `LabAndImplantModule` | `6875a84` + `MD-REAL-02` | پایین | `PENDING` |
| `HZ-009` | ثبت تکراری بالینی/مالی | کلیک چندباره یا بازپخش شبکه | `Idempotency-Key` در سرور و دیتابیس + lock در UI | `MD-TC-PG-02`, `MD-TC-HTTP-04` | پایین | `PENDING` |
| `HZ-010` | پیام موفقیت کاذب ذخیره | تکیه بر وضعیت شبکه به‌جای ack سرور | `operationTrust.ts` (۱۷ وضعیت) + `ack.ok` اجباری | `V4-TRUST-001..007`, `tests/patient-ui-v5.mjs` | پایین | `PENDING` |
