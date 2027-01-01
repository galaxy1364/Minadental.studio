export const widths=[320,360,372,393,412];
export function headerOK(id,s){
 return s.route===id && s.count===1 && s.logo>0 && s.src==='/md37/'+id+'.png' &&
 Number.isFinite(s.overflow) && s.overflow<=2 && s.overflow>=0 && s.w>=44 && s.h>=44 && s.x>=0 &&
 s.x<=84 && s.y>=0 && s.right<=s.vw && s.bottom<=s.vh && s.hit===true;
}
