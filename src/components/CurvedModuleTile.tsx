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
  theme, icon, badgeCount, onClick,
}) => {
  const palette: Record<string,string[]> = {
    appointments:['#064c97','#1484ed'], treatments:['#45319b','#8865ef'],
    finance:['#035f53','#0bac83'], lab:['#9a2559','#eb5083'],
    implant:['#035a76','#04accc'], reminders:['#a2391f','#fa7145'],
    patients:['#175586','#459be1'], calendar:['#6233ac','#b065e6'],
    inventory:['#884613','#ef902c'], ai:['#3a38a8','#7679fe'],
    messages:['#026362','#1abbb2'], marketing:['#9b2951','#ef6294'],
    settings:['#2e4360','#708aa9']
  };
  const [tone,glow]=palette[theme.id]??[theme.textDarkHex,theme.primaryHex];
  return (
    <button type="button" className="md-service-tile" data-module={theme.id} style={{'--tone':tone,'--glow':glow} as React.CSSProperties}
      onPointerDown={e=>{
        const el=e.currentTarget, r=el.getBoundingClientRect();
        el.style.setProperty('--spot-x',(e.clientX-r.left)+'px');
        el.style.setProperty('--spot-y',(e.clientY-r.top)+'px');
      }}
      onClick={() => {triggerHaptic('keyPress'); onClick();}}>
      <span className="md-service-top">
        <span className="md-service-icon" aria-hidden="true">{icon}</span>
        {badgeCount !== undefined && badgeCount > 0 &&
          <span className="md-service-count">{toPersianDigits(badgeCount)}</span>}
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 6l-6 6 6 6"/></svg>
      </span>
      <strong>{theme.title}</strong>
      <span className="md-service-caption">{theme.subtitle}</span>
    </button>
  );
};
