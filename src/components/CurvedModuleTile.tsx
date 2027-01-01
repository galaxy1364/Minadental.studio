import React from 'react';
import { ModuleTheme, moduleInk } from '../theme/moduleThemes';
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
  theme, icon, badgeCount, onClick,
}) => {
  const tone=moduleInk[theme.id],glow=theme.primaryHex;
  return (
    <button type="button" className="md-service-tile" data-module={theme.id} style={{'--tone':tone,'--glow':glow} as React.CSSProperties}
      onPointerDown={e=>{
        const el=e.currentTarget, r=el.getBoundingClientRect();
        el.style.setProperty('--spot-x',(e.clientX-r.left)+'px');
        el.style.setProperty('--spot-y',(e.clientY-r.top)+'px');
      }}
      onClick={() => {triggerHaptic('keyPress'); onClick();}}>
      <span className="md-service-top">
      <span className="md-service-icon" aria-hidden="true">{['more','dashboard'].includes(theme.id)?icon:<img alt="" draggable={false} src={'/md37/'+theme.id+'.png'} />}</span>
        {badgeCount !== undefined && badgeCount > 0 &&
          <span className="md-service-count" dir="ltr" aria-label={toPersianDigits(badgeCount)}>{badgeCount>99?"۹۹+":toPersianDigits(badgeCount)}</span>}
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 6l-6 6 6 6"/></svg>
      </span>
      <strong>{theme.title}</strong>
      <span className="md-service-caption">{theme.subtitle}</span>
    </button>
  );
};
