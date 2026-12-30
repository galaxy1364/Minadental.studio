# موتور خودمختار پشتیبان هوش مصنوعی رایگان (`MD-INFRA-AI-001`)

**بودجه:** **`$0.00`** · **سیاست:** `FREE_ONLY=true` / `ALLOW_PAID_MODELS=false` / `ALLOW_PAID_FALLBACK=false` / `ALLOW_AUTO_BILLING=false` / `MAX_BUDGET_USD=0` / `FAIL_CLOSED=true`.

## ۱. فایل‌ها
- [`src/types.ts`](./src/types.ts): قراردادهای نوع و `STRICT_ZERO_COST_POLICY`.
- [`src/policyAndSanitizer.ts`](./src/policyAndSanitizer.ts): اعتبارسنج صفر-هزینه (رد مدل پولی و قیمت نامعلوم) + مسدودسازی اسرار و اطلاعات حساس بیمار ایرانی (موبایل، کدملی، کارت بانکی، PHI).
- [`src/providerRegistry.ts`](./src/providerRegistry.ts): رجیستری ۱۴ ارائه‌دهنده رسمی با لینک ثبت‌نام و وضعیت دقیق `VERIFIED_FREE` / `LOCAL_FREE` / `REQUIRES_ACCOUNT_CHECK` / `EXCLUDED_PAID_OR_UNVERIFIED`.
- [`src/checkpointStore.ts`](./src/checkpointStore.ts): ذخیره اتمیک (`write → fsync → rename`)، بازیابی پس از crash، جلوگیری از task تکراری و قفل هم‌زمانی worker.
- [`src/routerAndEngine.ts`](./src/routerAndEngine.ts): مسیریاب آگاه از سهمیه، آداپتورهای واقعی HTTP (`gemini` / `openai_compatible` / `ollama`)، `Retry-After`، circuit breaker، failover و صف انتظار دائمی.
- [`src/worker.ts`](./src/worker.ts): Worker مستقل از Antigravity.
- [`.env.example`](./.env.example): فقط placeholder (هیچ کلید واقعی در مخزن ذخیره نمی‌شود).
- [`../../.github/workflows/ai-fallback-control.yml`](../../.github/workflows/ai-fallback-control.yml): کنترل موبایل‌محور با GitHub Actions و GitHub Secrets.
- [`tests/fallback-engine.test.ts`](./tests/fallback-engine.test.ts): ۲۵ آزمون `MD-AI-T001` تا `MD-AI-T025`.

## ۲. ثبت‌نام رسمی و نام دقیق Secret در GitHub Actions
| اولویت | ارائه‌دهنده | لینک رسمی | نام Secret | وضعیت پیش‌فرض |
|---:|---|---|---|---|
| 2 | Google Gemini API | https://aistudio.google.com/apikey | `GEMINI_API_KEY` | `VERIFIED_FREE` (فعال) |
| 3 | OpenRouter (`:free`) | https://openrouter.ai/keys | `OPENROUTER_API_KEY` | `VERIFIED_FREE` (فعال) |
| 5 | GroqCloud | https://console.groq.com/keys | `GROQ_API_KEY` | `VERIFIED_FREE` (فعال) |
| 90 | Ollama (محلی) | https://ollama.com/download | — | `LOCAL_FREE` (فعال) |
| 4–14 | Z.ai / Cerebras / NVIDIA / Cloudflare / Mistral / HF / Cohere / SambaNova / GitHub Models | داخل `providerRegistry.ts` | متناظر در `.env.example` | `REQUIRES_ACCOUNT_CHECK` (غیرفعال تا تأیید صورتحساب صفر) |
| 9 | Vercel AI Gateway | https://vercel.com/ | `VERCEL_AI_GATEWAY_API_KEY` | `EXCLUDED_PAID_OR_UNVERIFIED` (مسدود) |

## ۳. قانون امنیتی حیاتی
- هرگز کلید API را در چت، کد، Git یا کلاینت موبایل قرار ندهید. کلیدها فقط در **GitHub → Settings → Secrets and variables → Actions** ذخیره شوند.
- هرگز اطلاعات واقعی بیمار، پزشکی، مالی یا بکاپ تولید به ارائه‌دهندگان رایگان خارجی ارسال نمی‌شود.
- هیچ ادعای «تعویض خودکار native از سهمیه Antigravity» نداریم: چون سهمیه داخلی Antigravity به‌صورت برنامه‌ای خوانده نمی‌شود، صف مستقل و trigger دستی/موبایل GitHub Actions پیاده‌سازی شده است.
