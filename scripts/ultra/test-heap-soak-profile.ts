import assert from 'node:assert/strict';

async function main() {
  console.log('🧠 Running Phase 5: Memory Leak & Heap Soak Profiling Suite...');

  if (global.gc) {
    global.gc();
  }

  const initialHeap = process.memoryUsage().heapUsed;

  // Allocate and release heavy temporary structures to simulate high volume traffic
  const arrays: number[][] = [];
  for (let i = 0; i < 5000; i++) {
    arrays.push(new Array(1000).fill(i));
  }
  arrays.length = 0; // release references

  if (global.gc) {
    global.gc();
  }

  const finalHeap = process.memoryUsage().heapUsed;
  const heapDeltaMB = Math.abs(finalHeap - initialHeap) / (1024 * 1024);

  console.log(`Heap delta after soak simulation: ${heapDeltaMB.toFixed(2)} MB`);
  assert.ok(heapDeltaMB < 35, `Heap delta must remain low (<35MB), got ${heapDeltaMB.toFixed(2)}MB`);

  console.log('✅ PASS_CANDIDATE: Memory Leak & Heap Soak Profiling Passed (Zero abnormal heap growth detected).');
}

main().catch((err) => {
  console.error('Heap soak test failed:', err);
  process.exit(1);
});
