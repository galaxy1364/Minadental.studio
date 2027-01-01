type Visit={patientId?:string;doctorName:string;dateKey:string;status:string}
export function linkedVisit<T extends Visit>(list:T[],patientId:string,doctor:string,date:string){
  const rows=list.filter(a=>patientId && doctor && a.patientId===patientId && a.dateKey===date && a.doctorName===doctor && ['in_progress','arrived'].includes(a.status));
  return rows.length===1?rows[0]:undefined;
}
export function amountIssue(price:number,paid:number){
  if (![price,paid].every(n=>Number.isSafeInteger(n)&&n>=0)) return 'مبلغ را به تومان و بدون اعشار وارد کنید.';
  return paid>price?'دریافتی از تعرفه بیشتر است. مبلغ را اصلاح کنید.':'';
}
