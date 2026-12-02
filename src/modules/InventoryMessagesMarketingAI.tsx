import React, { useMemo, useState } from 'react';
import {
  Bot,
  Minus,
  Plus,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import { ModuleChip, ModulePageShell } from '../components/ModulePageShell';
import { PaginatedCardList } from '../components/PaginatedCardList';
import { UnifiedRecordCard } from '../components/UnifiedRecordCard';
import { useClinic } from '../context/ClinicContext';
import { MODULE_THEMES } from '../theme/moduleThemes';
import { buildSmsHref, shareClinicContent } from '../utils/iosCapabilities';
import { formatJalaliDisplay, formatToman, getTodayJalaliKey, toPersianDigits } from '../utils/jalali';

interface InventoryMessagesMarketingAIProps {
  mode: 'inventory' | 'messages' | 'marketing' | 'ai';
  onBack: () => void;
}

export const InventoryMessagesMarketingAI: React.FC<InventoryMessagesMarketingAIProps> = ({
  mode,
  onBack,
}) => {
  const {
    inventory,
    messages,
    patients,
    totalCloudPatients,
    loadingMorePatients,
    loadMorePatientsCloud,
    appointments,
    financials,
    labOrders,
    treatments,
    upsertInventory,
    deleteInventory,
    upsertMessage,
    hasPermission,
    canEditLockedPrices,
  } = useClinic();

  const canManageInventory = hasPermission('inventory_manage');

  const theme = MODULE_THEMES[mode];
  const today = getTodayJalaliKey();

  const [activeChip, setActiveChip] = useState<string>(
    mode === 'inventory'
      ? 'stock'
      : mode === 'messages'
      ? 'compose'
      : mode === 'marketing'
      ? 'campaigns'
      : 'clinical'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState('');

  // Inventory form
  const [invName, setInvName] = useState('');
  const [invCat, setInvCat] = useState('ترمیم و زیبایی');
  const [invQty, setInvQty] = useState(5);
  const [invMin, setInvMin] = useState(3);
  const [invUnit, setInvUnit] = useState('عدد');
  const [invExp, setInvExp] = useState('1407-01-01');

  // Message / Marketing form
  const [msgTargetName, setMsgTargetName] = useState(patients[0]?.fullName ?? '');
  const [msgTargetPhone, setMsgTargetPhone] = useState(patients[0]?.phone ?? '');
  const [msgTitle, setMsgTitle] = useState('یادآوری نوبت کلینیک مینادنتال');
  const [msgBody, setMsgBody] = useState(
    'سلام بیمار گرامی، نوبت ویزیت شما در کلینیک دندانپزشکی مینادنتال ثبت شده است.'
  );

  // AI Assistant state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiReply, setAiReply] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const lowStockItems = inventory.filter((i) => i.quantity <= i.minQuantity);

  const chips: ModuleChip[] =
    mode === 'inventory'
      ? [
          { id: 'stock', label: 'موجودی انبار', count: inventory.length },
          { id: 'low', label: 'آلارم کمبود', count: lowStockItems.length },
          ...(canManageInventory ? [{ id: 'add_inv', label: 'افزودن کالا' }] : []),
          { id: 'settings', label: 'تنظیمات انبار' },
        ]
      : mode === 'messages'
      ? [
          { id: 'compose', label: 'ارسال پیامک' },
          { id: 'templates', label: 'قالب‌های آماده' },
          { id: 'history', label: 'تاریخچه پیام‌ها', count: messages.length },
          { id: 'settings', label: 'تنظیمات پیامک' },
        ]
      : mode === 'marketing'
      ? [
          {
            id: 'campaigns',
            label: 'کمپین‌های فعال',
            count: messages.filter((m) => m.category === 'campaign').length,
          },
          { id: 'new_campaign', label: 'کمپین جدید' },
          {
            id: 'inactive_patients',
            label: 'بیماران پیگیری',
            count: totalCloudPatients ?? patients.length,
          },
          { id: 'settings', label: 'تنظیمات تبلیغات' },
        ]
      : [
          { id: 'clinical', label: 'دستیار کلینیکی' },
          { id: 'palmer_ai', label: 'تحلیل پالمر و ایمپلنت' },
          { id: 'sms_ai', label: 'نگارش پیامک هوشمند' },
          { id: 'finance_ai', label: 'تحلیل مالی مطب' },
        ];

  const filteredInventory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inventory.filter((i) => {
      if (activeChip === 'low' && i.quantity > i.minQuantity) return false;
      if (!q) return true;
      return i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q);
    });
  }, [inventory, activeChip, searchQuery]);

  const handleAddInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invName.trim()) return;
    await upsertInventory({
      name: invName.trim(),
      category: invCat,
      quantity: invQty,
      minQuantity: invMin,
      unit: invUnit,
      expiryKey: invExp,
      supplier: 'تامین‌کننده مطب',
    });
    setInvName('');
    setFeedback('کالا با موفقیت به انبار اضافه شد.');
    setActiveChip('stock');
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgBody.trim()) return;
    await upsertMessage({
      targetName: msgTargetName || 'بیمار کلینیک',
      targetPhone: msgTargetPhone || '',
      category: mode === 'marketing' ? 'campaign' : 'sms',
      title: msgTitle,
      body: msgBody,
      sentDateKey: today,
      status: 'sent',
    });
    setFeedback('پیام با موفقیت ثبت و آماده ارسال شد.');
    setActiveChip(mode === 'marketing' ? 'campaigns' : 'history');
  };

  const handleAskAI = async (customPrompt?: string) => {
    const promptToSend = (customPrompt ?? aiPrompt).trim();
    if (!promptToSend) return;
    setAiLoading(true);
    setAiError('');
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptToSend,
          mode:
            activeChip === 'sms_ai'
              ? 'sms'
              : activeChip === 'finance_ai'
              ? 'finance'
              : 'clinical',
          context: {
            patientsCount: patients.length,
            todayAppointmentsCount: appointments.filter((a) => a.dateKey === today).length,
            pendingChecksAndInstallments: financials.filter((f) => f.status === 'pending').length,
            activeLabOrders: labOrders.filter((l) => l.stage !== 'delivered').length,
            treatmentsCount: treatments.length,
          },
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'خطای ارتباط با هوش مصنوعی');
      setAiReply(data.reply || '');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'خطای غیرمنتظره');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <ModulePageShell
      theme={theme}
      chips={chips}
      activeChip={activeChip}
      onSelectChip={setActiveChip}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="جستجو در این بخش..."
      onBack={onBack}
    >
      {feedback && (
        <div className="mb-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="underline">
            بستن
          </button>
        </div>
      )}

      {/* INVENTORY (UNIFIED FIXED CARD) */}
      {mode === 'inventory' && (activeChip === 'stock' || activeChip === 'low') && (
        <PaginatedCardList
          items={filteredInventory}
          pageSize={30}
          renderItem={(item) => {
            const isLow = item.quantity <= item.minQuantity;
            return (
              <UnifiedRecordCard
                key={item.id}
                patientName={item.name}
                recordTitle={`دسته: ${item.category} · تأمین‌کننده: ${item.supplier || 'مطب'}`}
                toothPalmer={item.unit}
                statusLabel={isLow ? 'آلارم کمبود' : 'موجود'}
                statusTone={isLow ? 'danger' : 'success'}
                doctorName={item.supplier || 'انبار کلینیک'}
                dateLabel="تاریخ انقضا"
                dateText={item.expiryKey ? formatJalaliDisplay(item.expiryKey) : '—'}
                amountLabel="حداقل مجاز"
                amountText={`${toPersianDigits(item.minQuantity)} ${item.unit}`}
                balanceLabel="موجودی فعلی"
                balanceText={`${toPersianDigits(item.quantity)} ${item.unit}`}
                balanceTone={isLow ? 'danger' : 'success'}
                accentHex={isLow ? '#DC2626' : theme.primaryHex}
                footerActions={
                  canManageInventory ? (
                    <div className="flex items-center justify-between w-full gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void upsertInventory({
                              ...item,
                              quantity: Math.max(0, item.quantity - 1),
                            })
                          }
                          className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center"
                          aria-label="کاهش موجودی"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="min-w-[54px] text-center text-xs font-black tabular-nums">
                          {toPersianDigits(item.quantity)} {item.unit}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void upsertInventory({ ...item, quantity: item.quantity + 1 })
                          }
                          className="w-8 h-8 rounded-xl bg-lime-600 text-white flex items-center justify-center"
                          aria-label="افزایش موجودی"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                      {canEditLockedPrices && (
                        <button
                          type="button"
                          onClick={() => void deleteInventory(item.id)}
                          className="p-2 rounded-xl bg-rose-50 text-rose-600"
                          aria-label="حذف کالا"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ) : undefined
                }
              />
            );
          }}
        />
      )}

      {mode === 'inventory' && activeChip === 'add_inv' && (
        <form
          onSubmit={handleAddInventory}
          className="rounded-3xl bg-white p-5 border border-lime-100 space-y-3"
        >
          <h3 className="text-base font-black text-slate-900">افزودن متریال و تجهیزات به انبار</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={invName}
              onChange={(e) => setInvName(e.target.value)}
              placeholder="نام کالا / متریال"
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
            />
            <input
              type="text"
              value={invCat}
              onChange={(e) => setInvCat(e.target.value)}
              placeholder="دسته‌بندی"
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
            />
            <input
              type="number"
              value={invQty}
              onChange={(e) => setInvQty(Number(e.target.value))}
              placeholder="موجودی فعلی"
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
            />
            <input
              type="number"
              value={invMin}
              onChange={(e) => setInvMin(Number(e.target.value))}
              placeholder="حداقل آلارم"
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
            />
            <input
              type="text"
              value={invUnit}
              onChange={(e) => setInvUnit(e.target.value)}
              placeholder="واحد (عدد، بسته، سرنگ)"
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
            />
            <input
              type="text"
              value={invExp}
              onChange={(e) => setInvExp(e.target.value)}
              placeholder="تاریخ انقضا شمسی"
              className="rounded-2xl border border-slate-200 px-3 py-2.5 text-sm tabular-nums"
            />
          </div>
          <button
            type="submit"
            className="w-full py-3 rounded-2xl bg-lime-600 text-white text-sm font-extrabold"
          >
            ثبت در انبار
          </button>
        </form>
      )}

      {/* MESSAGES & MARKETING */}
      {((mode === 'messages' && activeChip === 'compose') ||
        (mode === 'marketing' && activeChip === 'new_campaign')) && (
        <form
          onSubmit={handleSendMessage}
          className="rounded-3xl bg-white p-5 border border-blue-100 space-y-3"
        >
          <h3 className="text-base font-black text-slate-900">
            {mode === 'marketing' ? 'طراحی کمپین تبلیغاتی و تخفیف' : 'ارسال پیامک به بیمار'}
          </h3>
          {mode === 'messages' && (
            <select
              onChange={(e) => {
                const p = patients.find((x) => x.id === e.target.value);
                if (p) {
                  setMsgTargetName(p.fullName);
                  setMsgTargetPhone(p.phone);
                }
              }}
              className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm bg-slate-50"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} — {p.phone}
                </option>
              ))}
            </select>
          )}
          <input
            type="text"
            value={msgTitle}
            onChange={(e) => setMsgTitle(e.target.value)}
            placeholder="عنوان پیام یا کمپین"
            className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
          />
          <textarea
            rows={3}
            value={msgBody}
            onChange={(e) => setMsgBody(e.target.value)}
            className="w-full rounded-2xl border border-slate-200 px-3 py-2.5 text-sm"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="flex-1 py-3 rounded-2xl text-white text-sm font-extrabold flex items-center justify-center gap-1.5"
              style={{ backgroundColor: theme.primaryHex }}
            >
              <Send className="w-4 h-4" />
              ثبت و ارسال
            </button>
            {msgTargetPhone && (
              <a
                href={buildSmsHref(msgTargetPhone, msgBody)}
                className="px-4 py-3 rounded-2xl bg-slate-100 text-slate-800 text-xs font-extrabold"
              >
                باز کردن پیامک گوشی
              </a>
            )}
            <button
              type="button"
              onClick={async () => {
                const res = await shareClinicContent({
                  title: msgTitle,
                  text: msgBody,
                });
                if (res === 'copied') setFeedback('متن پیام در کلیپ‌بورد کپی شد.');
              }}
              className="px-3.5 py-3 rounded-2xl bg-sky-50 text-sky-800 text-xs font-extrabold flex items-center gap-1"
            >
              <Share2 className="w-4 h-4" />
              اشتراک آیفون
            </button>
          </div>
        </form>
      )}

      {mode === 'messages' && activeChip === 'templates' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            {
              title: 'یادآوری نوبت فردا',
              body: 'بیمار گرامی، نوبت دندانپزشکی شما فردا در کلینیک مینادنتال ثبت شده است.',
            },
            {
              title: 'یادآوری سررسید چک / قسط',
              body: 'همراه گرامی کلینیک مینادنتال، سررسید قسط/چک شما نزدیک است. با تشکر از همراهی شما.',
            },
            {
              title: 'آماده شدن روکش لابراتوار',
              body: 'پروتز/روکش دندانی شما از لابراتوار تحویل گرفته شد. لطفاً جهت هماهنگی تحویل تماس بگیرید.',
            },
            {
              title: 'مراقبت پس از جراحی ایمپلنت',
              body: 'تا ۲۴ ساعت از کمپرس سرد استفاده کنید و داروهای تجویزی دکتر را طبق دستور مصرف نمایید.',
            },
          ].map((tpl) => (
            <button
              key={tpl.title}
              type="button"
              onClick={() => {
                setMsgTitle(tpl.title);
                setMsgBody(tpl.body);
                setActiveChip('compose');
              }}
              className="text-right rounded-3xl bg-white p-4 border border-blue-100 hover:border-blue-300 transition"
            >
              <h4 className="text-sm font-black text-slate-900">{tpl.title}</h4>
              <p className="text-xs text-slate-600 mt-1">{tpl.body}</p>
            </button>
          ))}
        </div>
      )}

      {((mode === 'messages' && activeChip === 'history') ||
        (mode === 'marketing' && activeChip === 'campaigns')) && (
        <PaginatedCardList
          items={messages.filter((m) => (mode === 'marketing' ? m.category === 'campaign' : true))}
          pageSize={30}
          renderItem={(m) => (
            <UnifiedRecordCard
              key={m.id}
              patientName={m.targetName || 'مخاطبان کلینیک'}
              recordTitle={`${m.title} — ${m.body}`}
              toothPalmer={m.category === 'campaign' ? 'کمپین' : 'پیامک'}
              statusLabel={m.status === 'sent' ? 'ارسال شد' : m.status === 'scheduled' ? 'زمان‌بندی' : 'پیش‌نویس'}
              statusTone={m.status === 'sent' ? 'success' : 'info'}
              doctorName="پذیرش و ارتباطات"
              dateLabel="تاریخ ارسال"
              dateText={m.sentDateKey ? formatJalaliDisplay(m.sentDateKey) : '—'}
              amountLabel="شماره / گروه"
              amountText={m.targetPhone ? toPersianDigits(m.targetPhone) : 'همه بیماران'}
              balanceLabel="وضعیت"
              balanceText={m.status === 'sent' ? 'تکمیل' : 'آماده ارسال'}
              balanceTone={m.status === 'sent' ? 'success' : 'warning'}
              accentHex={theme.primaryHex}
            />
          )}
        />
      )}

      {mode === 'marketing' && activeChip === 'inactive_patients' && (
        <PaginatedCardList
          items={patients}
          pageSize={30}
          totalCloudCount={totalCloudPatients ?? undefined}
          onLoadMoreCloud={loadMorePatientsCloud}
          loadingMoreCloud={loadingMorePatients}
          renderItem={(p) => {
            const pTrts = treatments.filter((t) => t.patientId === p.id);
            const totalFee = pTrts.reduce((s, t) => s + t.finalPrice, 0);
            const totalPaid = pTrts.reduce((s, t) => s + t.paidAmount, 0);
            const balance = Math.max(0, totalFee - totalPaid);
            const latestTrt = pTrts[0];
            return (
              <UnifiedRecordCard
                key={p.id}
                patientName={p.fullName}
                fileNumber={toPersianDigits(p.fileNumber)}
                recordTitle={`تماس: ${toPersianDigits(p.phone)} · پیگیری چکاپ`}
                toothPalmer={latestTrt?.toothPalmer || 'چکاپ'}
                doctorName={latestTrt?.doctorName || 'دکتر مهدی امیری'}
                dateLabel="آخرین مراجعه"
                dateText={latestTrt ? formatJalaliDisplay(latestTrt.dateKey) : 'تشکیل پرونده'}
                amountLabel="جمع درمان"
                amountText={formatToman(totalFee)}
                balanceLabel="باقیمانده"
                balanceText={balance > 0 ? formatToman(balance) : 'تسویه شده'}
                balanceTone={balance > 0 ? 'danger' : 'success'}
                accentHex={theme.primaryHex}
                footerActions={
                  <div className="flex justify-end w-full">
                    <button
                      type="button"
                      onClick={() => {
                        setMsgTargetName(p.fullName);
                        setMsgTargetPhone(p.phone);
                        setMsgTitle('دعوت چکاپ ۶ ماهه');
                        setMsgBody(
                          `${p.fullName} عزیز، ۶ ماه از آخرین ویزیت شما گذشته است. کلینیک مینادنتال ۱۵٪ تخفیف چکاپ برای شما در نظر گرفته است.`
                        );
                        setActiveChip('new_campaign');
                      }}
                      className="px-3.5 py-2 rounded-2xl bg-pink-600 text-white text-xs font-bold"
                    >
                      ارسال پیشنهاد پیگیری
                    </button>
                  </div>
                }
              />
            );
          }}
        />
      )}

      {/* MINADENTAL GEMINI AI ASSISTANT */}
      {mode === 'ai' && (
        <div className="space-y-4">
          <div className="rounded-3xl bg-white p-4 border border-purple-100 shadow-xs space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900">دستیار هوشمند مطب مینادنتال</h3>
                <p className="text-xs text-slate-500">
                  طرح درمان پالمر، پروتکل ایمپلنت، نگارش پیامک و تحلیل مالی کلینیک
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {[
                'طرح درمان پیشنهادی برای ایمپلنت دندان ۶┐ و مراقبت پس از جراحی بنویس.',
                'یک پیامک مودبانه برای یادآوری قسط بیمار و دعوت به تحویل روکش بنویس.',
                'خلاصه وضعیت مالی، نوبت‌ها و اولویت‌های امروز مطب را تحلیل کن.',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setAiPrompt(q);
                    void handleAskAI(q);
                  }}
                  className="text-right text-xs font-bold px-3 py-2 rounded-2xl bg-purple-50 text-purple-800 hover:bg-purple-100 transition"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <textarea
                rows={2}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="سوال تخصصی دندانپزشکی، متن پیامک یا تحلیل مالی را بنویسید..."
                className="flex-1 rounded-2xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-purple-300"
              />
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleAskAI()}
                className="px-5 py-3 rounded-2xl bg-purple-700 text-white text-sm font-extrabold hover:bg-purple-800 disabled:opacity-50 shrink-0"
              >
                {aiLoading ? 'در حال پردازش...' : 'ارسال به هوش مصنوعی'}
              </button>
            </div>

            {aiError && (
              <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-800">
                {aiError}
              </div>
            )}

            {aiReply && (
              <div className="rounded-2xl bg-purple-50/70 border border-purple-100 p-4 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                {aiReply}
              </div>
            )}
          </div>
        </div>
      )}

      {activeChip === 'settings' && mode !== 'ai' && (
        <div className="rounded-3xl bg-white p-5 border border-slate-200 text-xs text-slate-600 leading-relaxed">
          تنظیمات اختصاصی این بخش به صورت خودکار با تقویم شمسی و حساب کاربری مطب مینادنتال همگام‌سازی می‌شود.
        </div>
      )}
    </ModulePageShell>
  );
};
