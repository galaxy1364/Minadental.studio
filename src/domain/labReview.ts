import { isValidJalaliDateOrder, isValidLandlineOrMobile } from '../utils/formSafeguards';
import { isValidJalaliKey } from '../utils/jalali';

export function labReviewIssues(d: {
  labPatientId: string; selectedLabName: string; labType:string; labUnitCount:number;
  resolvedWorkType:string; resolvedMaterial:string; labTooth:string; labDoctor:string;
  sendDate:string; dueDate:string; labCourierPhone:string; labCost:number; labPatientCharge:number;
  labLinkedTreatmentId:string; treatments:ReadonlyArray<{id:string;patientId?:string;toothPalmer?:string}>;
}) {
  const missing:string[]=[];
  if (!d.labPatientId.trim()) missing.push('بیمار');
  if (!['fixed','mobile'].includes(d.labType)) missing.push('دسته');
  if (!d.selectedLabName.trim()) missing.push('لابراتوار');
  if (!d.resolvedWorkType.trim()) missing.push('نوع کار');
  if (!Number.isInteger(d.labUnitCount) || d.labUnitCount<1 || d.labUnitCount>28) missing.push('تعداد واحد (۱ تا ۲۸)');
  if (!d.resolvedMaterial.trim()) missing.push('جنس');
  if (!d.labDoctor.trim()) missing.push('پزشک');
  if (!d.labTooth.trim() || ['عمومی','general'].includes(d.labTooth.trim().toLowerCase())) missing.push('دندان');
  if (!isValidJalaliKey(d.sendDate)) missing.push('تاریخ ارسال');
  if (!isValidJalaliKey(d.dueDate)) missing.push('موعد تحویل');
  if (isValidJalaliKey(d.sendDate) && isValidJalaliKey(d.dueDate) && !isValidJalaliDateOrder(d.sendDate,d.dueDate)) missing.push('تحویل پیش از ارسال است');
  if (d.labCourierPhone.trim() && !isValidLandlineOrMobile(d.labCourierPhone)) missing.push('شماره پیک');
  if (![d.labCost,d.labPatientCharge].every(x=>Number.isSafeInteger(x)&&x>=0)) missing.push('مبلغ نامعتبر');
  if (d.labLinkedTreatmentId && !d.treatments.some(t=>t.id===d.labLinkedTreatmentId && t.patientId===d.labPatientId &&
      (!t.toothPalmer || t.toothPalmer.trim()===d.labTooth.trim()))) missing.push('درمان مرتبط را بررسی یا جدا کنید');
  return missing;
}
