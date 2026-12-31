import React from 'react';
import { ModuleTheme } from '../theme/moduleThemes';
import { triggerHaptic } from '../utils/haptics';
import { toPersianDigits } from '../utils/jalali';

interface CurvedModuleTileProps {
  theme: ModuleTheme;
  icon: React.ReactNode;
  badgeCount?: number;
  onClick: () => void;
  index?: number;
}

export const CurvedModuleTile: React.FC<CurvedModuleTileProps> = ({
  theme, icon, badgeCount, onClick, index = 0,
}) => {
  const tones = ['#006b65','#325689','#14664c','#934765','#226475','#904219'];
  const tone = tones[index % tones.length];
  return (
    <button type="button" className="md-service-tile" style={{'--tone':tone} as React.CSSProperties}
      onClick={() => {triggerHaptic('keyPress'); onClick();}}>
      <span className="md-service-top">
        <span className="md-service-icon">{icon}</span>
        {badgeCount !== undefined && badgeCount > 0 &&
          <span className="md-service-count">{toPersianDigits(badgeCount)}</span>}
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 6l-6 6 6 6"/></svg>
      </span>
      <strong>{theme.title}</strong>
      <span className="md-service-caption">{theme.subtitle}</span>
    </button>
  );
};
