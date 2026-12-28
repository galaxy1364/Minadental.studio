# آمادگی انتشار (`RELEASE_READINESS.md`)

- **حکم انتشار عمومی (Production Release Gate):** **`RED / HOLD`** — آماده انتشار انبوه برای مطب‌های واقعی نیست.
- **حکم استفاده عملیاتی کنترل‌شده فعلی (Phase 0):** **`YELLOW`** (توسعه/آزمایش با داده آزمایشی).

## موانع انتشار عمومی (Release Blockers)
1. `BUG-P0-001`: عدم اعمال `migrations/0002..0004` روی DB زنده (`rowsecurity=false`, `EXCLUDE=[]`, `triggers=[]`).
2. `BUG-P1-004`: نبود `STAFF_SESSION_SECRET` در محیط اجرا.
3. `BUG-P1-005` / `BUG-P1-006` / `BUG-P1-009`: Head-of-Line Blocking صف آفلاین، غیبت ۷ جدول در بکاپ snapshot، و خالی بودن `ledger_entries`.
4. `NO_GIT_REPO`: نبود `.git` در محیط فعلی برای قفل Commit/Tree SHA.
5. `BLOCKED`: دستگاه واقعی iPhone/Android، `libwebkit2gtk`، درگاه پیامک زنده، POS فیزیکی و UAT انسانی واقعی.
6. `NOT_RUN`: ماتریس ۱۰٬۰۰۰+ ترکیب داده برای `M01` و `M05` و تمرین بازیابی فاجعه ایزوله.
