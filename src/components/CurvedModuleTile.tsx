import React from 'react';
import { ModuleTheme } from '../theme/moduleThemes';
import { triggerHaptic } from '../utils/haptics';
import { toPersianDigits } from '../utils/jalali';

/** Filled silhouettes drawn in a 48-unit grid. Accent shapes remain legible at 36px. */
function ServiceArt({id, fallback}:{id:ModuleTheme['id'];fallback:React.ReactNode}) {
  const key='art'+React.useId().replace(/[^a-zA-Z0-9]/g,'');
  const pearl='url(#'+key+'p)',ink='url(#'+key+'i)';
  const sparkle=<path d="M37 3Q38 11 45 12Q38 13 37 21Q36 13 29 12Q36 11 37 3" fill="#ffdd89"/>;
  const tooth=<path d="M24 10C14 3 5 10 8 21C9 26 12 27 13 35C14 44 19 44 20 36Q24 20 28 36C29 44 34 44 35 35C36 27 39 26 40 21C43 10 34 3 24 10Z" fill={pearl}/>;
  const calendar=<><rect x="5" y="9" width="38" height="33" rx="9" fill={pearl}/><path d="M6 19H42" stroke="var(--tone)" strokeOpacity=".36" strokeWidth="2"/><path d="M15 6V13M33 6V13" stroke="white" strokeWidth="5" strokeLinecap="round"/></>;
  let art:React.ReactNode;
  switch(id){
    case 'appointments': art=<>{calendar}<path d="M15 29L21 34L33 23" stroke="var(--tone)" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round"/></>;break;
    case 'calendar': art=<>{calendar}{[14,24,34].map(x=><g key={x}><circle cx={x} cy="26" r="2.6" fill="var(--tone)"/><circle cx={x} cy="33" r="2.6" fill="var(--tone)"/></g>)}</>;break;
    case 'treatments': art=<>{tooth}{sparkle}</>;break;
    case 'implant': art=<><path d="M10 15C7 6 16 4 24 7C32 4 41 6 38 15L34 23H14Z" fill={pearl}/><path d="M17 26H31L27 42L24 45L21 42Z" fill={pearl}/><path d="M15 31L33 27M17 37L31 33M20 42L29 39" stroke="#ffe2a5" strokeWidth="3" strokeLinecap="round"/></>;break;
    case 'finance': art=<><rect x="6" y="10" width="34" height="24" rx="6" transform="rotate(-13 23 22)" fill="#ffdd95"/><rect x="4" y="15" width="40" height="27" rx="7" fill={pearl}/><path d="M4 23H44" stroke="var(--tone)" strokeWidth="5"/><rect x="10" y="30" width="11" height="5" rx="2" fill={ink}/></>;break;
    case 'lab': art=<><path fill={pearl} d="M15 5H33V10H30V20L42 36Q45 43 37 43H11Q3 43 6 36L18 20V10H15Z"/><path d="M12 37L19 26Q25 23 31 28L37 37Z" fill={ink}/><circle cx="23" cy="31" r="2" fill="white"/><circle cx="36" cy="16" r="4" fill="#ffdd95"/></>;break;
    case 'patients': art=<><rect x="5" y="8" width="38" height="35" rx="10" fill={pearl}/><rect x="17" y="5" width="14" height="7" rx="3" fill="#ffdd95"/><circle cx="24" cy="22" r="6" fill={ink}/><path d="M13 37C13 26 35 26 35 37Z" fill={ink}/></>;break;
    case 'reminders': art=<><circle cx="24" cy="37" r="6" fill="#ffde88"/><path d="M6 35Q5 33 10 27L11 19C12 3 36 3 37 19L38 27Q43 33 42 35Q24 39 6 35" fill={pearl}/><circle cx="36" cy="12" r="6" fill="#ffcf62"/></>;break;
    case 'inventory': art=<><rect x="4" y="13" width="40" height="29" rx="8" fill={pearl}/><path d="M16 13V9Q16 6 19 6H29Q32 6 32 9V13" stroke="white" strokeWidth="4" fill="none"/><path d="M24 21V34M17.5 27.5H30.5" stroke="var(--tone)" strokeWidth="5" strokeLinecap="round"/></>;break;
    case 'messages': art=<><path fill={pearl} d="M24 6C-1 6 0 29 10 34L8 43L20 38C51 42 52 6 24 6"/>{[15,24,33].map(x=><circle key={x} cx={x} cy="23" r="2.7" fill="var(--tone)"/>)}</>;break;
    case 'marketing':art=<><path fill="#ffe2a1" d="M11 28H20L24 42H16Z"/><path d="M4 17H16L36 7V38L16 29H4Z" fill={pearl}/><path d="M40 17Q47 23 40 29" fill="none" stroke="white" strokeWidth="3"/></>;break;
    case 'ai':art=<><path fill={pearl} d="M20 5C23 20 25 22 39 25C25 28 23 30 20 45C17 30 15 28 2 25C15 22 17 20 20 5"/>{sparkle}<circle cx="36" cy="37" r="3" fill="white"/></>;break;
    case 'settings':art=<>{[12,24,36].map((y,i)=><g key={y}><path d={'M7 '+y+'H41'} stroke="#e1efff" strokeWidth="4" strokeLinecap="round"/><circle cx={i===1?16:31} cy={y} r="6" fill={i===1?'#ffda8c':'white'} stroke="var(--tone)" strokeWidth="1.5"/></g>)}</>;break;
    default:return <>{fallback}</>;
  }
  return <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={key+'p'} x2=".28" y2="1"><stop stopColor="white"/><stop offset="1" stopColor="#d3edff"/></linearGradient>
      <linearGradient id={key+'i'} x2="0" y2="1"><stop stopColor="var(--glow)"/><stop offset="1" stopColor="var(--tone)"/></linearGradient>
    </defs>{art}
  </svg>;
}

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
        <span className="md-service-icon" aria-hidden="true"><ServiceArt id={theme.id} fallback={icon}/></span>
        {badgeCount !== undefined && badgeCount > 0 &&
          <span className="md-service-count" dir="ltr" aria-label={toPersianDigits(badgeCount)}>{badgeCount>99?"۹۹+":toPersianDigits(badgeCount)}</span>}
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 6l-6 6 6 6"/></svg>
      </span>
      <strong>{theme.title}</strong>
      <span className="md-service-caption">{theme.subtitle}</span>
    </button>
  );
};
