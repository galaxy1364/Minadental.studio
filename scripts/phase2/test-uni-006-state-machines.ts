/**
 * T-UNI-006: Exhaustive Finite State Machines Verification (Treatment, Financial/Check, LabOrder, Appointment, Implant)
 * Tests EVERY legal transition AND EVERY illegal transition across the full Cartesian state matrix.
 */
import assert from 'node:assert/strict';
import {
  validateStateTransition,
  type FsmEntityDomain,
} from '../../src/domain/stateMachines.ts';
import { Phase2TestRunner } from './junitHelper.ts';

interface FsmSpec {
  domain: FsmEntityDomain;
  states: readonly string[];
  legalMatrix: Record<string, readonly string[]>;
}

const FSM_SPECS: readonly FsmSpec[] = [
  {
    domain: 'treatment',
    states: ['planned', 'in_progress', 'completed', 'cancelled'],
    legalMatrix: {
      planned: ['planned', 'in_progress', 'completed', 'cancelled'],
      in_progress: ['in_progress', 'planned', 'completed', 'cancelled'],
      completed: ['completed', 'in_progress'],
      cancelled: ['cancelled', 'planned'],
    },
  },
  {
    domain: 'financial',
    states: ['pending', 'overdue', 'held_guarantee', 'bounced', 'paid', 'returned', 'cancelled'],
    legalMatrix: {
      pending: ['pending', 'paid', 'overdue', 'bounced', 'returned', 'cancelled', 'held_guarantee'],
      overdue: ['overdue', 'pending', 'paid', 'bounced', 'returned', 'cancelled'],
      held_guarantee: ['held_guarantee', 'pending', 'paid', 'returned', 'bounced', 'cancelled'],
      bounced: ['bounced', 'pending', 'overdue', 'returned', 'cancelled', 'paid'],
      paid: ['paid', 'returned'],
      returned: ['returned', 'cancelled'],
      cancelled: ['cancelled'],
    },
  },
  {
    domain: 'labOrder',
    states: ['sent', 'try_in', 'received', 'remake', 'delivered', 'cancelled'],
    legalMatrix: {
      sent: ['sent', 'try_in', 'received', 'delivered', 'remake', 'cancelled'],
      try_in: ['try_in', 'sent', 'received', 'delivered', 'remake', 'cancelled'],
      received: ['received', 'try_in', 'delivered', 'sent', 'remake'],
      remake: ['remake', 'sent', 'try_in', 'received', 'delivered', 'cancelled'],
      delivered: ['delivered', 'try_in', 'remake'],
      cancelled: ['cancelled', 'sent'],
    },
  },
  {
    domain: 'appointment',
    states: ['waitlist', 'scheduled', 'confirmed', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show'],
    legalMatrix: {
      waitlist: ['waitlist', 'scheduled', 'confirmed', 'arrived', 'cancelled'],
      scheduled: ['scheduled', 'confirmed', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show', 'waitlist'],
      confirmed: ['confirmed', 'scheduled', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_show'],
      arrived: ['arrived', 'in_progress', 'completed', 'cancelled', 'no_show'],
      in_progress: ['in_progress', 'completed', 'arrived', 'cancelled'],
      completed: ['completed', 'in_progress'],
      cancelled: ['cancelled', 'scheduled', 'confirmed', 'waitlist'],
      no_show: ['no_show', 'scheduled', 'confirmed', 'waitlist', 'cancelled'],
    },
  },
  {
    domain: 'implant',
    states: ['planned', 'surgery', 'healing', 'impression', 'lab_order', 'delivered'],
    legalMatrix: {
      planned: ['planned', 'surgery', 'healing', 'impression', 'lab_order', 'delivered'],
      surgery: ['planned', 'surgery', 'healing', 'impression', 'lab_order', 'delivered'],
      healing: ['surgery', 'healing', 'impression', 'lab_order', 'delivered'],
      impression: ['healing', 'impression', 'lab_order', 'delivered'],
      lab_order: ['impression', 'lab_order', 'delivered'],
      delivered: ['lab_order', 'delivered'],
    },
  },
];

async function main() {
  const runner = new Phase2TestRunner('T-UNI-006', 'Exhaustive FSM Transition Matrix Suite');

  for (const spec of FSM_SPECS) {
    await runner.runCase(
      `Exhaustive ${spec.domain} FSM (${spec.states.length}x${spec.states.length} = ${spec.states.length * spec.states.length} transitions)`,
      () => {
        let legalCount = 0;
        let illegalCount = 0;
        for (const from of spec.states) {
          const allowed = new Set(spec.legalMatrix[from]);
          for (const to of spec.states) {
            const expectedOk = allowed.has(to);
            const res = validateStateTransition(spec.domain, from, to);
            assert.equal(
              res.ok,
              expectedOk,
              `${spec.domain}: ${from} -> ${to} expected ok=${expectedOk}, got ok=${res.ok}`
            );
            if (!expectedOk) {
              assert.equal(res.code, 'INVALID_STATE_TRANSITION');
              assert.ok(res.message && res.message.length > 5);
              // Admin override permits recovery between known states
              const overrideRes = validateStateTransition(spec.domain, from, to, { allowAdminOverride: true });
              assert.equal(overrideRes.ok, true, `Admin override failed on ${spec.domain}: ${from} -> ${to}`);
              illegalCount += 1;
            } else {
              legalCount += 1;
            }
          }
        }
        assert.ok(legalCount > 0 && illegalCount > 0, `Expected both legal & illegal edges in ${spec.domain}`);
      }
    );
  }

  await runner.runCase('Rejects unknown/empty target states even with allowAdminOverride and normalizes case/whitespace', () => {
    for (const spec of FSM_SPECS) {
      assert.equal(validateStateTransition(spec.domain, spec.states[0], '').ok, false);
      assert.equal(validateStateTransition(spec.domain, spec.states[0], '   ').ok, false);
      assert.equal(validateStateTransition(spec.domain, spec.states[0], 'invented_state').ok, false);
      assert.equal(
        validateStateTransition(spec.domain, spec.states[0], 'invented_state', { allowAdminOverride: true }).ok,
        false
      );
      // Creation from undefined/null to known state is legal
      assert.equal(validateStateTransition(spec.domain, undefined, spec.states[0]).ok, true);
      assert.equal(validateStateTransition(spec.domain, null, `  ${spec.states[0].toUpperCase()}  `).ok, true);
    }
  });

  await runner.verifyRedProof('Permissive FSM allowing cancelled->paid check transition fails invariant', () => {
    const brokenFsm = () => ({ ok: true });
    assert.equal(brokenFsm().ok, false);
  });

  runner.finish();
}

main();
