import React, { useId } from 'react';
import { motion } from 'motion/react';
import { triggerHaptic } from '../utils/haptics';
import { toPersianDigits } from '../utils/jalali';

export interface IOS27ChipItem {
  id: string;
  label: string;
  count?: number;
  icon: React.ReactNode;
  color: string;
}

interface IOS27ChipBarProps {
  items: IOS27ChipItem[];
  activeId: string;
  onSelect: (id: string) => void;
  size?: 'sm' | 'md';
  stretch?: boolean;
  className?: string;
  layoutNamespace?: string;
}

/**
 * Global Unified iOS 27 Liquid Glass Chip Bar:
 * - Every chip displays its own unique non-repeating accent color & always-colored icon
 * - Live Persian numeric badge on every countable chip (vivid when > 0, softly tinted when 0)
 * - Spring-animated Liquid Glass sliding capsule (`layoutId`) & tactile tap feedback
 */
export const IOS27ChipBar: React.FC<IOS27ChipBarProps> = ({
  items,
  activeId,
  onSelect,
  size = 'md',
  stretch = false,
  className = '',
  layoutNamespace,
}) => {
  const autoId = useId();
  const groupKey = layoutNamespace || autoId;

  if (items.length === 0) return null;

  const isSmall = size === 'sm';

  return (
    <div
      className={`overflow-x-auto no-scrollbar ios-momentum-scroll rounded-[17px] ios27-chip-track p-1 ${className}`}
    >
      <div className={`flex items-center gap-1 w-max ${stretch ? 'min-w-full' : ''}`}>
        {items.map((chip) => {
          const isActive = chip.id === activeId;
          const hasCount = chip.count !== undefined;
          const isPositive = (chip.count ?? 0) > 0;

          return (
            <motion.button
              key={chip.id}
              type="button"
              whileTap={{ scale: 0.95, y: 1 }}
              transition={{ type: 'spring', stiffness: 520, damping: 30 }}
              onClick={() => {
                triggerHaptic('selection');
                onSelect(chip.id);
              }}
              className={`relative ${stretch ? 'flex-1' : ''} ${
                isSmall
                  ? 'px-2.5 py-1.5 rounded-[12px] text-[11px] min-h-[32px]'
                  : 'px-3 py-1.5 rounded-[13px] text-[11.5px] min-h-[36px]'
              } font-extrabold whitespace-nowrap shrink-0 transition-colors flex items-center justify-center gap-1.5 ${
                isActive ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={`ios27-chip-pill-${groupKey}`}
                  transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.78 }}
                  className={`absolute inset-0 ${
                    isSmall ? 'rounded-[12px]' : 'rounded-[13px]'
                  } ios27-active-pill`}
                  style={{
                    boxShadow: `0 3px 12px ${chip.color}24, 0 1px 2px rgba(15,23,42,0.06), inset 0 1px 0 rgba(255,255,255,0.96)`,
                    borderColor: `${chip.color}38`,
                  }}
                />
              )}

              <span
                className="relative z-10 flex items-center justify-center shrink-0"
                style={{ color: chip.color }}
              >
                {chip.icon}
              </span>

              <span
                className="relative z-10"
                style={isActive ? { color: chip.color } : undefined}
              >
                {chip.label}
              </span>

              {hasCount && (
                <span
                  className={`relative z-10 ${
                    isSmall ? 'text-[9.5px] min-w-[18px] h-[18px] px-1' : 'text-[10px] min-w-[20px] h-[20px] px-1.5'
                  } font-black tabular-nums rounded-full flex items-center justify-center transition-colors`}
                  style={{
                    backgroundColor: isActive
                      ? isPositive
                        ? chip.color
                        : `${chip.color}1E`
                      : isPositive
                      ? `${chip.color}1D`
                      : `${chip.color}12`,
                    color: isActive
                      ? isPositive
                        ? '#FFFFFF'
                        : chip.color
                      : isPositive
                      ? chip.color
                      : `${chip.color}B8`,
                  }}
                >
                  {toPersianDigits(chip.count!)}
                </span>
              )}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
};
