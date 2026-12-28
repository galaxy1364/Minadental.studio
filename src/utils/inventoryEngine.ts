import { InventoryItem, InventoryLotBatch } from '../types/clinic';
import { addDaysToJalaliKey, getTodayJalaliKey, toPersianDigits } from './jalali';
import { securePrefixedId } from './secureId';

export const DEFAULT_CLINIC_UNITS = [
  'انبار مرکزی',
  'یونیت ۱',
  'یونیت ۲',
  'یونیت ۳',
  'یونیت ۴',
];

export function sortLotsByFefo(lots: InventoryLotBatch[]): InventoryLotBatch[] {
  return [...lots].sort((a, b) => {
    const expA = a.expiryKey || '9999-12-30';
    const expB = b.expiryKey || '9999-12-30';
    return expA.localeCompare(expB);
  });
}

/**
 * Keeps item top-level `quantity`, `expiryKey`, and `lotNumber` synchronized with FEFO lots
 * whenever lot batches are tracked on the item.
 */
export function syncInventoryWithLots(item: InventoryItem): InventoryItem {
  if (!Array.isArray(item.lots) || item.lots.length === 0) {
    return item;
  }
  const activeLots = sortLotsByFefo(
    item.lots
      .map((l) => ({ ...l, quantity: Math.max(0, Number(l.quantity) || 0) }))
      .filter((l) => l.quantity > 0 || l.lotNumber)
  );
  const totalQty = activeLots.reduce((s, l) => s + l.quantity, 0);
  const earliestWithStock = activeLots.find((l) => l.quantity > 0) || activeLots[0];
  return {
    ...item,
    lots: activeLots,
    quantity: totalQty,
    expiryKey: earliestWithStock?.expiryKey || item.expiryKey,
    lotNumber: earliestWithStock?.lotNumber || item.lotNumber,
  };
}

/**
 * Deducts quantity using FEFO (First-Expired, First-Out) across available lot batches.
 * Accepts either `(item, qtyNumber, preferredLotNumber)` or `(item, { quantity, unitName, preferredLotNumber })`.
 */
export function deductInventoryFefo(
  item: InventoryItem,
  qtyOrOpts: number | { quantity: number; unitName?: string; preferredLotNumber?: string },
  preferredLotArg?: string
): {
  updatedItem: InventoryItem;
  deductedLots: Array<{ lotNumber: string; expiryKey: string; quantity: number }>;
  deductedBatches: Array<{ lotNumber: string; expiryKey: string; quantity: number }>;
  shortfall: number;
} {
  const rawQty = Number(typeof qtyOrOpts === 'number' ? qtyOrOpts : qtyOrOpts.quantity);
  const safeQty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 0;
  const unitName = typeof qtyOrOpts === 'number' ? undefined : qtyOrOpts.unitName?.trim();
  const preferredLotNumber =
    preferredLotArg ?? (typeof qtyOrOpts === 'number' ? undefined : qtyOrOpts.preferredLotNumber);

  if (safeQty === 0) {
    return { updatedItem: item, deductedLots: [], deductedBatches: [], shortfall: 0 };
  }

  const nextUnitStock = item.unitStock ? { ...item.unitStock } : undefined;

  if (!Array.isArray(item.lots) || item.lots.length === 0) {
    if (nextUnitStock && unitName) {
      const curUnit = nextUnitStock[unitName] ?? 0;
      if (curUnit > 0) {
        nextUnitStock[unitName] = Math.max(0, curUnit - safeQty);
      }
    } else if (nextUnitStock && Object.keys(nextUnitStock).length > 0) {
      const fallbackUnit = item.location || Object.keys(nextUnitStock)[0];
      if (fallbackUnit && (nextUnitStock[fallbackUnit] ?? 0) > 0) {
        nextUnitStock[fallbackUnit] = Math.max(0, (nextUnitStock[fallbackUnit] ?? 0) - safeQty);
      }
    }
    const baseItemQty = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 0;
    const taken = Math.min(baseItemQty, safeQty);
    const nextQty = Math.max(0, baseItemQty - safeQty);
    const lotsOut =
      taken > 0
        ? [{ lotNumber: item.lotNumber || 'عمومی', expiryKey: item.expiryKey || '', quantity: taken }]
        : [];
    return {
      updatedItem: { ...item, quantity: nextQty, unitStock: nextUnitStock },
      deductedLots: lotsOut,
      deductedBatches: lotsOut,
      shortfall: Math.max(0, safeQty - taken),
    };
  }

  let remaining = safeQty;
  const sorted = sortLotsByFefo(item.lots);
  const ordered = preferredLotNumber
    ? [
        ...sorted.filter((l) => l.lotNumber === preferredLotNumber),
        ...sorted.filter((l) => l.lotNumber !== preferredLotNumber),
      ]
    : unitName
    ? [
        ...sorted.filter((l) => (l.unitName || l.unitLocation) === unitName),
        ...sorted.filter((l) => (l.unitName || l.unitLocation) !== unitName),
      ]
    : sorted;

  const deductedLots: Array<{ lotNumber: string; expiryKey: string; quantity: number }> = [];
  const nextLots = ordered.map((lot) => {
    const lotQty = Number.isFinite(lot.quantity) && lot.quantity > 0 ? lot.quantity : 0;
    if (remaining <= 0 || lotQty <= 0) return { ...lot, quantity: lotQty };
    const take = Math.min(lotQty, remaining);
    remaining -= take;
    deductedLots.push({
      lotNumber: lot.lotNumber || '—',
      expiryKey: lot.expiryKey || '',
      quantity: take,
    });
    if (nextUnitStock) {
      const lotUnit = (lot.unitName || lot.unitLocation || item.location || '').trim();
      if (lotUnit && (nextUnitStock[lotUnit] ?? 0) > 0) {
        nextUnitStock[lotUnit] = Math.max(0, (nextUnitStock[lotUnit] ?? 0) - take);
      } else if (Object.keys(nextUnitStock).length > 0) {
        const fallbackUnit =
          (unitName && (nextUnitStock[unitName] ?? 0) > 0 ? unitName : undefined) ||
          Object.keys(nextUnitStock).find((k) => (nextUnitStock[k] ?? 0) > 0);
        if (fallbackUnit) {
          nextUnitStock[fallbackUnit] = Math.max(0, (nextUnitStock[fallbackUnit] ?? 0) - take);
        }
      }
    }
    return { ...lot, quantity: lotQty - take };
  });

  const remainingLots = nextLots.filter((l) => l.quantity > 0);
  const updated =
    remainingLots.length === 0
      ? {
          ...item,
          unitStock: nextUnitStock,
          lots: [],
          quantity: 0,
        }
      : syncInventoryWithLots({
          ...item,
          unitStock: nextUnitStock,
          lots: remainingLots,
        });

  return {
    updatedItem: updated,
    deductedLots,
    deductedBatches: deductedLots,
    shortfall: remaining,
  };
}

export function addInventoryLot(
  item: InventoryItem,
  newLot: Omit<InventoryLotBatch, 'id'> & { id?: string }
): InventoryItem {
  const safeLotQty = Number.isFinite(Number(newLot.quantity))
    ? Math.max(0, Number(newLot.quantity))
    : 0;
  if (safeLotQty <= 0) {
    return item;
  }
  const safeUnitCost =
    newLot.unitCost !== undefined && Number.isFinite(Number(newLot.unitCost))
      ? Math.max(0, Number(newLot.unitCost))
      : undefined;

  const existingLots: InventoryLotBatch[] =
    Array.isArray(item.lots) && item.lots.length > 0
      ? [...item.lots]
      : item.quantity > 0
      ? [
          {
            id: `lot-base-${item.id}`,
            lotNumber: item.lotNumber || 'LOT-1',
            expiryKey: item.expiryKey || addDaysToJalaliKey(getTodayJalaliKey(), 365),
            quantity: item.quantity,
            unitCost: item.unitCost,
            unitLocation: item.location || 'انبار مرکزی',
            unitName: item.location || 'انبار مرکزی',
          },
        ]
      : [];

  const targetUnit = (newLot.unitName || newLot.unitLocation || item.location || 'انبار مرکزی').trim();
  const matchIdx = existingLots.findIndex(
    (l) =>
      l.lotNumber.trim().toLowerCase() === newLot.lotNumber.trim().toLowerCase() &&
      l.expiryKey === newLot.expiryKey &&
      (l.unitName || l.unitLocation || item.location || 'انبار مرکزی').trim() === targetUnit
  );
  if (matchIdx >= 0) {
    existingLots[matchIdx] = {
      ...existingLots[matchIdx],
      quantity: Math.max(0, Number(existingLots[matchIdx].quantity) || 0) + safeLotQty,
      unitCost: safeUnitCost ?? existingLots[matchIdx].unitCost,
      unitName: targetUnit,
      unitLocation: targetUnit,
    };
  } else {
    existingLots.push({
      ...newLot,
      quantity: safeLotQty,
      unitCost: safeUnitCost,
      unitName: targetUnit,
      unitLocation: targetUnit,
      id: newLot.id || securePrefixedId('lot', 8),
    });
  }

  const nextUnitStock: Record<string, number> = {
    ...(item.unitStock && Object.keys(item.unitStock).length > 0
      ? item.unitStock
      : item.quantity > 0
      ? { [item.location || 'انبار مرکزی']: item.quantity }
      : {}),
  };
  nextUnitStock[targetUnit] = Math.max(0, Number(nextUnitStock[targetUnit]) || 0) + safeLotQty;

  return syncInventoryWithLots({
    ...item,
    unitCost: safeUnitCost ?? item.unitCost,
    unitStock: nextUnitStock,
    lots: existingLots,
  });
}

export function transferInventoryBetweenUnits(
  item: InventoryItem,
  fromUnitRaw: string,
  toUnitRaw: string,
  qty: number
): { ok: boolean; updatedItem: InventoryItem; error?: string } {
  const fromUnit = String(fromUnitRaw || '').trim();
  const toUnit = String(toUnitRaw || '').trim();
  const numQty = Number(qty);
  if (!Number.isFinite(numQty)) {
    return { ok: false, updatedItem: item, error: 'تعداد انتقال نامعتبر است.' };
  }
  const cleanQty = Math.max(0, Math.round(numQty));
  if (cleanQty <= 0) return { ok: false, updatedItem: item, error: 'تعداد انتقال باید بیشتر از صفر باشد.' };
  if (!fromUnit || !toUnit) {
    return { ok: false, updatedItem: item, error: 'نام یونیت مبدا و مقصد الزامی است.' };
  }
  if (fromUnit === toUnit) return { ok: false, updatedItem: item, error: 'مبدا و مقصد نمی‌توانند یکسان باشند.' };

  const currentMap: Record<string, number> = { ...(item.unitStock || {}) };
  if (Object.keys(currentMap).length === 0) {
    currentMap['انبار مرکزی'] = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 0;
  }

  const avail = Number.isFinite(Number(currentMap[fromUnit])) ? Math.max(0, Number(currentMap[fromUnit])) : 0;
  if (avail < cleanQty) {
    return {
      ok: false,
      updatedItem: item,
      error: `موجودی «${fromUnit}» فقط ${toPersianDigits(avail)} ${item.unit} است.`,
    };
  }

  currentMap[fromUnit] = avail - cleanQty;
  const curDest = Number.isFinite(Number(currentMap[toUnit])) ? Math.max(0, Number(currentMap[toUnit])) : 0;
  currentMap[toUnit] = curDest + cleanQty;

  return {
    ok: true,
    updatedItem: {
      ...item,
      unitStock: currentMap,
    },
  };
}

export function computeInventoryValuation(items: InventoryItem[]): {
  totalStockValueToman: number;
  valuedItemsCount: number;
  totalUnits: number;
} {
  let totalStockValueToman = 0;
  let valuedItemsCount = 0;
  let totalUnits = 0;

  const nonNeg = (v: unknown): number => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  for (const item of items) {
    totalUnits += nonNeg(item.quantity);
    if (Array.isArray(item.lots) && item.lots.length > 0 && item.lots.some((l) => nonNeg(l.unitCost) > 0)) {
      valuedItemsCount += 1;
      for (const lot of item.lots) {
        const unitCost = nonNeg(lot.unitCost) || nonNeg(item.unitCost);
        totalStockValueToman += nonNeg(lot.quantity) * unitCost;
      }
    } else if (nonNeg(item.unitCost) > 0) {
      valuedItemsCount += 1;
      totalStockValueToman += nonNeg(item.quantity) * nonNeg(item.unitCost);
    }
  }

  return { totalStockValueToman: Math.round(totalStockValueToman), valuedItemsCount, totalUnits };
}

export function formatPackAndPieces(
  qty: number,
  packSize?: number,
  unit = 'بسته',
  baseUnitName = 'عدد'
): string {
  const safeQty = Math.max(0, qty || 0);
  if (!packSize || packSize <= 1) {
    return `${toPersianDigits(safeQty)} ${unit}`;
  }
  const totalBase = safeQty * packSize;
  return `${toPersianDigits(safeQty)} ${unit} (${toPersianDigits(totalBase)} ${baseUnitName})`;
}
