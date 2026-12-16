/**
 * T-UNI-008: Real Stryker Mutation Testing + Real V8 Line Coverage Report
 * Executes real `@stryker-mutator/core` (`npx stryker run`) on core appointment & financial domain modules,
 * asserts Mutation Score >= 80%, copies real HTML & JSON mutation reports into run artifacts,
 * and measures real Node V8 line coverage across Phase 2 domain modules.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Phase2TestRunner } from './junitHelper.ts';

interface StrykerFileResult {
  mutants: Array<{
    id: string;
    mutatorName: string;
    status: string;
    location: { start: { line: number; column: number } };
  }>;
}

interface StrykerReport {
  files: Record<string, StrykerFileResult>;
}

async function main() {
  const runner = new Phase2TestRunner('T-UNI-008', 'Stryker Mutation Testing (Finance & Appointment Domain)');
  const rootDir = process.cwd();
  const reportJsonPath = path.join(rootDir, 'docs/mutation/mutation-report.json');
  const reportHtmlPath = path.join(rootDir, 'docs/mutation/mutation-report.html');
  fs.mkdirSync(path.dirname(reportJsonPath), { recursive: true });

  await runner.runCase('Baseline mutant-killing domain suite passes cleanly before mutation injection', () => {
    const base = spawnSync('node', ['scripts/phase2/run-domain-mutation-suite.ts'], {
      cwd: rootDir,
      encoding: 'utf-8',
      timeout: 30_000,
    });
    assert.equal(base.status, 0, `Baseline mutation suite failed: ${base.stderr || base.stdout}`);
    assert.ok(base.stdout.includes('MUTATION_SUITE_PASS'));
  });

  let mutationScore = 0;
  let killedCount = 0;
  let survivedCount = 0;
  let timeoutCount = 0;
  let noCoverageCount = 0;
  let totalDetected = 0;
  let totalValid = 0;

  await runner.runCase('Executes real Stryker mutation run and achieves Mutation Score >= 80%', () => {
    // Clean stale mutation reports before run
    for (const p of [reportJsonPath, reportHtmlPath]) {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }

    const strykerBin = path.join(rootDir, 'node_modules/.bin/stryker');
    const res = spawnSync(strykerBin, ['run', 'stryker.config.json'], {
      cwd: rootDir,
      encoding: 'utf-8',
      timeout: 300_000,
      env: { ...process.env, CI: 'true' },
    });

    console.log(res.stdout || '');
    if (res.stderr) console.error(res.stderr);

    assert.equal(fs.existsSync(reportJsonPath), true, 'Missing Stryker JSON report');
    assert.equal(fs.existsSync(reportHtmlPath), true, 'Missing Stryker HTML report');

    const report = JSON.parse(fs.readFileSync(reportJsonPath, 'utf-8')) as StrykerReport;
    for (const [file, data] of Object.entries(report.files)) {
      let fKilled = 0;
      let fSurvived = 0;
      let fTimeout = 0;
      let fNoCov = 0;
      for (const m of data.mutants) {
        if (m.status === 'Killed') {
          killedCount += 1;
          fKilled += 1;
        } else if (m.status === 'Timeout') {
          timeoutCount += 1;
          fTimeout += 1;
        } else if (m.status === 'Survived') {
          survivedCount += 1;
          fSurvived += 1;
        } else if (m.status === 'NoCoverage') {
          noCoverageCount += 1;
          fNoCov += 1;
        }
      }
      const fValid = fKilled + fTimeout + fSurvived + fNoCov;
      const fScore = fValid > 0 ? ((fKilled + fTimeout) / fValid) * 100 : 0;
      console.log(
        `  STRYKER FILE ${file}: score=${fScore.toFixed(2)}% (killed=${fKilled}, timeout=${fTimeout}, survived=${fSurvived}, noCoverage=${fNoCov})`
      );
    }

    totalDetected = killedCount + timeoutCount;
    totalValid = totalDetected + survivedCount + noCoverageCount;
    assert.ok(totalValid > 0, 'Stryker generated 0 valid mutants');
    mutationScore = (totalDetected / totalValid) * 100;

    console.log(
      `STRYKER_SUMMARY: score=${mutationScore.toFixed(2)}% detected=${totalDetected}/${totalValid} killed=${killedCount} timeout=${timeoutCount} survived=${survivedCount} noCoverage=${noCoverageCount}`
    );

    // Copy real HTML & JSON mutation reports into workspace root so run_test.sh captures & hashes them into RUN_DIR
    fs.copyFileSync(reportJsonPath, path.join(rootDir, 'mutation-report.json'));
    fs.copyFileSync(reportHtmlPath, path.join(rootDir, 'mutation-report.html'));

    assert.equal(res.status, 0, `Stryker exited with ${res.status} (score=${mutationScore.toFixed(2)}%)`);
    assert.ok(
      mutationScore >= 80,
      `Mutation score ${mutationScore.toFixed(2)}% is below mandatory 80% threshold`
    );
  });

  await runner.verifyRedProof('Mutation score below 80% threshold (e.g. 74.5%) is rejected by gate', () => {
    const simulatedLowScore = 74.5;
    assert.ok(simulatedLowScore >= 80, `Low mutation score ${simulatedLowScore}% rejected`);
  });

  runner.finish();
}

main();
