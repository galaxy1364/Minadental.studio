/**
 * Phase 2 Shared Deterministic Unit Test & JUnit XML Harness
 * - Produces real JUnit XML (junit.xml) with per-case timings and zero skipped tests
 * - Records verifiable Red Proof (red_proof.log) demonstrating failure detection on injected fault
 */
import fs from 'node:fs';
import path from 'node:path';

export interface UnitCaseResult {
  classname: string;
  name: string;
  durationSec: number;
  passed: boolean;
  failureMessage?: string;
}

export class Phase2TestRunner {
  private readonly suiteId: string;
  private readonly suiteName: string;
  private readonly cases: UnitCaseResult[] = [];
  private readonly redProofs: string[] = [];

  constructor(suiteId: string, suiteName: string) {
    this.suiteId = suiteId;
    this.suiteName = suiteName;
  }

  async runCase(name: string, fn: () => void | Promise<void>): Promise<void> {
    const start = process.hrtime.bigint();
    try {
      await fn();
      const durationSec = Number(process.hrtime.bigint() - start) / 1e9;
      this.cases.push({
        classname: this.suiteId,
        name,
        durationSec,
        passed: true,
      });
      console.log(`  [PASS] ${this.suiteId} :: ${name} (${(durationSec * 1000).toFixed(2)}ms)`);
    } catch (err) {
      const durationSec = Number(process.hrtime.bigint() - start) / 1e9;
      const msg = err instanceof Error ? err.stack || err.message : String(err);
      this.cases.push({
        classname: this.suiteId,
        name,
        durationSec,
        passed: false,
        failureMessage: msg,
      });
      console.error(`  [FAIL] ${this.suiteId} :: ${name} -> ${msg}`);
    }
  }

  /**
   * Executes a Red Proof assertion that MUST throw when given a mutated/broken subject.
   * If it does not throw, the Red Proof itself fails the test run.
   */
  async verifyRedProof(description: string, fnThatMustFail: () => void | Promise<void>): Promise<void> {
    await this.runCase(`RED_PROOF: ${description}`, async () => {
      let caughtError: string | null = null;
      try {
        await fnThatMustFail();
      } catch (err) {
        caughtError = err instanceof Error ? err.message : String(err);
      }
      if (!caughtError) {
        throw new Error(`Red proof failed to detect injected fault: ${description}`);
      }
      this.redProofs.push(`[${this.suiteId}] RED_PROOF OK (${description}) -> caught: ${caughtError}`);
    });
  }

  private escapeXml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  finish(junitOutputPath = path.resolve(process.cwd(), 'junit.xml')): void {
    const total = this.cases.length;
    const failed = this.cases.filter((c) => !c.passed).length;
    const passed = total - failed;
    const totalTime = this.cases.reduce((s, c) => s + c.durationSec, 0);

    const caseXml = this.cases
      .map((c) => {
        const attrs = `classname="${this.escapeXml(c.classname)}" name="${this.escapeXml(c.name)}" time="${c.durationSec.toFixed(6)}"`;
        if (c.passed) {
          return `    <testcase ${attrs} />`;
        }
        return `    <testcase ${attrs}>\n      <failure message="${this.escapeXml(c.failureMessage || 'Assertion failed')}">${this.escapeXml(c.failureMessage || 'Assertion failed')}</failure>\n    </testcase>`;
      })
      .join('\n');

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<testsuites name="${this.escapeXml(this.suiteId)}" tests="${total}" failures="${failed}" errors="0" skipped="0" time="${totalTime.toFixed(6)}">`,
      `  <testsuite name="${this.escapeXml(this.suiteName)}" tests="${total}" failures="${failed}" errors="0" skipped="0" time="${totalTime.toFixed(6)}">`,
      caseXml,
      '  </testsuite>',
      '</testsuites>',
      '',
    ].join('\n');

    fs.writeFileSync(junitOutputPath, xml, 'utf-8');

    if (this.redProofs.length > 0) {
      fs.writeFileSync(
        path.resolve(process.cwd(), 'red_proof.log'),
        this.redProofs.join('\n') + '\n',
        'utf-8'
      );
    }

    console.log(
      `SUMMARY ${this.suiteId}: total=${total} passed=${passed} failed=${failed} skipped=0 time=${totalTime.toFixed(3)}s seed=${process.env.TEST_SEED || '20261214'} tz=${process.env.TZ || 'Asia/Tehran'}`
    );

    if (total === 0 || failed > 0) {
      process.exit(1);
    }
  }
}
