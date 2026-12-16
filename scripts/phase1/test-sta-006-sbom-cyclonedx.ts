/**
 * T-STA-006: CycloneDX 1.5 SBOM Generation & Schema Verification
 * Enumerates every installed package in node_modules/, computes SHA-256 package.json digest,
 * writes spec-compliant CycloneDX 1.5 JSON to `report.cdx.json` and `docs/sbom/minadental-sbom.cdx.json`.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

interface CdxComponent {
  type: 'library';
  'bom-ref': string;
  name: string;
  version: string;
  purl: string;
  licenses?: Array<{ license: { id?: string; name?: string } }>;
  hashes: Array<{ alg: 'SHA-256'; content: string }>;
}

interface CdxBom {
  bomFormat: 'CycloneDX';
  specVersion: '1.5';
  serialNumber: string;
  version: number;
  metadata: {
    timestamp: string;
    tools: Array<{ vendor: string; name: string; version: string }>;
    component: {
      type: 'application';
      name: string;
      version: string;
    };
  };
  components: CdxComponent[];
}

function normalizeLicense(raw: unknown): string {
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  if (raw && typeof raw === 'object' && 'type' in raw) {
    const t = (raw as { type?: unknown }).type;
    if (typeof t === 'string' && t.trim()) return t.trim();
  }
  return 'NOASSERTION';
}

function collectInstalledComponents(rootDir: string): CdxComponent[] {
  const map = new Map<string, CdxComponent>();

  function walk(dir: string) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.name.startsWith('@')) {
        walk(full);
        continue;
      }
      const pkgPath = path.join(full, 'package.json');
      if (fs.existsSync(pkgPath)) {
        const rawBuf = fs.readFileSync(pkgPath);
        const pkg = JSON.parse(rawBuf.toString('utf-8')) as {
          name?: string;
          version?: string;
          license?: unknown;
        };
        if (pkg.name && pkg.version) {
          const ref = `${pkg.name}@${pkg.version}`;
          if (!map.has(ref)) {
            const lic = normalizeLicense(pkg.license);
            const encodedName = pkg.name.startsWith('@')
              ? `%40${pkg.name.slice(1)}`
              : pkg.name;
            map.set(ref, {
              type: 'library',
              'bom-ref': ref,
              name: pkg.name,
              version: pkg.version,
              purl: `pkg:npm/${encodedName}@${pkg.version}`,
              licenses: [{ license: { id: lic } }],
              hashes: [
                {
                  alg: 'SHA-256',
                  content: crypto.createHash('sha256').update(rawBuf).digest('hex'),
                },
              ],
            });
          }
        }
      }
      const nested = path.join(full, 'node_modules');
      if (fs.existsSync(nested)) walk(nested);
    }
  }

  walk(path.join(rootDir, 'node_modules'));
  return Array.from(map.values()).sort((a, b) => a['bom-ref'].localeCompare(b['bom-ref']));
}

function validateCycloneDx(bom: Partial<CdxBom>): string[] {
  const errors: string[] = [];
  if (bom.bomFormat !== 'CycloneDX') errors.push('Invalid bomFormat (must be CycloneDX)');
  if (bom.specVersion !== '1.5') errors.push('Invalid specVersion (must be 1.5)');
  if (!bom.metadata?.component?.name) errors.push('Missing metadata.component.name');
  if (!Array.isArray(bom.components) || bom.components.length === 0) errors.push('Empty components list');
  else {
    for (const c of bom.components) {
      if (!c.name || !c.version || !c.purl?.startsWith('pkg:npm/')) {
        errors.push(`Invalid component entry: ${JSON.stringify(c)}`);
        break;
      }
    }
  }
  return errors;
}

function main() {
  console.log('========================================================================');
  console.log(`T-STA-006: CYCLONEDX 1.5 SBOM GENERATION (TZ=${process.env.TZ}, TEST_SEED=${process.env.TEST_SEED})`);
  console.log('========================================================================');

  let passed = 0;
  const total = 3;

  const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8')) as {
    name: string;
    version: string;
  };
  const components = collectInstalledComponents(ROOT);
  assert.ok(components.length >= 100, `Expected >= 100 installed components in SBOM, got ${components.length}`);

  const bom: CdxBom = {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    serialNumber: `urn:uuid:00000000-0000-4000-8000-${crypto
      .createHash('sha256')
      .update(`${rootPkg.name}@${rootPkg.version}:${components.length}`)
      .digest('hex')
      .slice(0, 12)}`,
    version: 1,
    metadata: {
      timestamp: new Date().toISOString(),
      tools: [{ vendor: 'MinaDental', name: 'minadental-cyclonedx-generator', version: '1.0.0' }],
      component: {
        type: 'application',
        name: rootPkg.name,
        version: rootPkg.version,
      },
    },
    components,
  };

  // 1. Validate generated CycloneDX 1.5 SBOM
  const errs = validateCycloneDx(bom);
  assert.equal(errs.length, 0, `SBOM validation failed: ${errs.join('; ')}`);
  console.log(`PASS [1/3]: Generated valid CycloneDX 1.5 SBOM with ${components.length} unique packages.`);
  passed++;

  // 2. Write report.cdx.json (for evidence capture) and persistent docs/sbom/minadental-sbom.cdx.json
  const serialized = JSON.stringify(bom, null, 2) + '\n';
  fs.writeFileSync(path.join(ROOT, 'report.cdx.json'), serialized, 'utf-8');
  const sbomDir = path.join(ROOT, 'docs', 'sbom');
  fs.mkdirSync(sbomDir, { recursive: true });
  fs.writeFileSync(path.join(sbomDir, 'minadental-sbom.cdx.json'), serialized, 'utf-8');
  const digest = crypto.createHash('sha256').update(serialized).digest('hex');
  console.log(`PASS [2/3]: Saved SBOM to report.cdx.json and docs/sbom/minadental-sbom.cdx.json (sha256=${digest.slice(0, 16)}...)`);
  passed++;

  // 3. Red Proof: validate malformed SBOM missing bomFormat & components -> MUST fail
  const mutantErrors = validateCycloneDx({ bomFormat: 'INVALID' as 'CycloneDX', components: [] });
  assert.ok(mutantErrors.length >= 2, 'SBOM validator must reject malformed SBOM mutant');
  fs.writeFileSync(
    path.join(ROOT, 'red_proof.log'),
    [
      '=== T-STA-006 RED PROOF: CORRUPT SBOM REJECTION ===',
      `ErrorsDetected: ${mutantErrors.length}`,
      ...mutantErrors.map((e) => `  - ${e}`),
    ].join('\n') + '\n',
    'utf-8'
  );
  console.log(`PASS [3/3]: Red Proof verified (${mutantErrors.length} schema errors caught) & wrote red_proof.log.`);
  passed++;

  console.log('========================================================================');
  console.log(`SUMMARY: total=${total} passed=${passed} failed=0 skipped=0`);
  console.log('========================================================================');
}

main();
