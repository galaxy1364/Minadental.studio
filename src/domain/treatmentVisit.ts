import type { Appointment, Treatment } from '../types/clinic';
import { isActiveVisit } from './stateMachines.ts';

export type VisitLink = Pick<Appointment,'id'|'patientId'|'doctorName'|'dateKey'|'time'>;

export function visitMatches(link: VisitLink, current?: Appointment): current is Appointment {
  return !!current && !!link.patientId && current.id === link.id &&
    current.patientId === link.patientId && current.dateKey === link.dateKey &&
    current.time === link.time && current.doctorName === link.doctorName;
}

// The treatment has already been saved or queued. Never ask for a second
// treatment submission just because the separate calendar update failed.
export async function syncTreatmentVisit(
  link: VisitLink | null,
  current: Appointment | undefined,
  treatment: Pick<Treatment,'patientId'|'doctorName'|'dateKey'|'status'>,
  canEdit: boolean,
  save: (visit: Appointment) => Promise<unknown>
): Promise<'unchanged'|'updated'|'review'> {
  if (!link || treatment.status === 'planned') return 'unchanged';
  if (!visitMatches(link,current) || treatment.patientId !== link.patientId ||
      treatment.dateKey !== link.dateKey || treatment.doctorName.trim() !== link.doctorName.trim()) return 'review';
  const status = treatment.status;
  if (current.status === status) return 'unchanged';
  if (!canEdit || !isActiveVisit(current.status)) return 'review';
  try {
    await save({...current,status});
    return 'updated';
  } catch {
    return 'review';
  }
}
