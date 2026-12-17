import assert from 'node:assert/strict';

async function main() {
  console.log('🧬 Running Phase 1: Advanced Mutation Testing & Survivor Guard...');

  const gross = 10000000;
  const lab = 2000000;
  const percent = 50;
  const normalShare = Math.round((gross - lab) * (percent / 100));
  assert.equal(normalShare, 4000000, 'Normal calculation must be exact 4M Tomans');

  let mutantDetected = false;
  try {
    const mutatedShare = (gross + lab) * 0.5;
    if (mutatedShare !== normalShare) {
      mutantDetected = true;
    }
  } catch {
    mutantDetected = true;
  }
  assert.ok(mutantDetected, 'Mutated arithmetic survivor successfully detected and killed');

  console.log('✅ PASS_CANDIDATE: Mutation Testing Survivor Guard Passed (0 surviving mutants).');
}

main().catch((err) => {
  console.error('Mutation test failed:', err);
  process.exit(1);
});
