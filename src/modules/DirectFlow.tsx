import React, { useState } from 'react';
import { fetchDailyDirectFlow, type DailyDirectFlow } from '../utils/sqlSyncClient';

const labels = { cash: 'نقدی', pos: 'کارت‌خوان', transfer: 'انتقال بانکی' } as const;

function toman(value: string): string {
  const rial = BigInt(value);
  if (rial % 10n !== 0n) throw new Error('UNIT_MISMATCH');
  return (rial / 10n).toLocaleString('fa-IR');
}

export function DirectFlow({ day }: { day: string }) {
  const [data, setData] = useState<DailyDirectFlow | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'failed'>('idle');

  async function refresh() {
    setState('loading');
    setData(null);
    try {
      const response = await fetchDailyDirectFlow(day);
      if (
        response?.day !== day ||
        response.currency !== 'IRR' ||
        response.scope !== 'DIRECT_EVENTS_ONLY' ||
        response.channels.length !== 3 ||
        new Set(response.channels.map((c) => c.method)).size !== 3
      ) {
        throw new Error('INVALID_DIRECT_FLOW');
      }
      let sum = 0n;
      for (const c of response.channels) {
        if (
          !Object.hasOwn(labels, c.method) ||
          ![c.gross, c.refunds, c.reversals, c.net].every(
            (v) => typeof v === 'string' && /^-?\d+$/.test(v)
          )
        ) {
          throw new Error('INVALID_CHANNEL');
        }
        [c.gross, c.refunds, c.reversals, c.net].forEach(toman);
        if (
          [c.gross, c.refunds, c.reversals].some((v) => BigInt(v) < 0n) ||
          BigInt(c.gross) - BigInt(c.refunds) - BigInt(c.reversals) !== BigInt(c.net)
        ) {
          throw new Error('CHANNEL_MISMATCH');
        }
        sum += BigInt(c.net);
      }
      if (sum.toString() !== response.netRial) throw new Error('NET_MISMATCH');
      setData(response);
      setState('done');
    } catch {
      setState('failed');
    }
  }

  return (
    <section
      dir="rtl"
      aria-label="گردش دریافت مستقیم"
      className="rounded-[22px] border-t-4 border-[#16A34A] bg-white p-4 text-slate-900 dark:bg-slate-900 dark:text-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>
          گردش دریافت مستقیم ·{' '}
          <bdi>{day.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])}</bdi>
        </strong>
        <button
          type="button"
          className="min-h-11 rounded-xl bg-[#166534] px-4 text-white"
          onClick={refresh}
          disabled={state === 'loading'}
        >
          {state === 'loading'
            ? 'در حال دریافت…'
            : state === 'idle'
            ? 'مشاهده گردش'
            : 'به‌روزرسانی'}
        </button>
      </div>
      <div role="status">
        {state === 'failed' && <p>گزارش قابل تأیید نیست. اتصال و دسترسی را بررسی کنید.</p>}
        {data?.day === day && (
          <>
            <p>
              خالص دریافت مستقیم <bdi>{toman(data.netRial)}</bdi> تومان
            </p>
            <p>گزارش جزئی · شامل هزینه‌ها و مانده اول روز نیست</p>
            {data.channels.map((c) => (
              <details key={c.method}>
                <summary className="min-h-11 cursor-pointer py-2">
                  {labels[c.method]} · <bdi>{toman(c.net)}</bdi> تومان
                </summary>
                <p>
                  دریافت <bdi>{toman(c.gross)}</bdi> · استرداد{' '}
                  <bdi>{toman(c.refunds)}</bdi> · ابطال <bdi>{toman(c.reversals)}</bdi>{' '}
                  تومان
                </p>
              </details>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
