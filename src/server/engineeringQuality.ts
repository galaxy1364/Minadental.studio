import fs from 'node:fs';
import path from 'node:path';

export interface EngineeringRequirementSummary {
  total: number;
  done: number;
  blocked: number;
  notRun: number;
  hold: number;
}

export interface EngineeringBugSummary {
  total: number;
  fixed: number;
  mitigated: number;
  open: number;
  openIds: string[];
}

export interface EngineeringModuleSummary {
  total: number;
  red: number;
  orange: number;
  yellow: number;
  blue: number;
  green: number;
  blocked: number;
}

export interface EngineeringTestRegistrySummary {
  totalRows: number;
  humanOnlyRows: number;
  automatedRows: number;
}

export interface EngineeringDbIntegrityCheck {
  queried: boolean;
  rlsTablesEnabled: number;
  totalPublicTables: number;
  excludeConstraintsCount: number;
  foreignKeysCount: number;
  ledgerEntriesCount: number;
  error?: string;
}

export interface RealEngineeringQualityReport {
  generatedAtIso: string;
  version: string;
  buildCode: number;
  hasGitRepo: boolean;
  staffSessionSecretConfigured: boolean;
  overallOperationalVerdict: 'RED_HOLD_REAL_DATA' | 'YELLOW_CONTROLLED_TEST';
  controlledTestVerdict: 'YELLOW' | 'ORANGE' | 'RED';
  requirements: EngineeringRequirementSummary;
  bugs: EngineeringBugSummary;
  modules: EngineeringModuleSummary;
  testRegistry: EngineeringTestRegistrySummary;
  dbIntegrity: EngineeringDbIntegrityCheck;
  openBlockers: string[];
}

function splitMarkdownCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

export function parseRequirementsRegistryMarkdown(md: string): EngineeringRequirementSummary {
  const lines = md.split(/\r?\n/);
  let total = 0;
  let done = 0;
  let blocked = 0;
  let notRun = 0;
  let hold = 0;

  for (const line of lines) {
    if (!line.trim().startsWith('|')) continue;
    const cells = splitMarkdownCells(line);
    if (cells.length < 7) continue;
    if (!/^`REQ-[^`]+`$/.test(cells[0])) continue;
    total += 1;
    const statusText = cells[6];
    if (statusText.includes('BLOCKED')) {
      blocked += 1;
    } else if (statusText.includes('NOT_RUN')) {
      notRun += 1;
    } else if (statusText.includes('HOLD') || statusText.includes('OPEN')) {
      hold += 1;
    } else if (statusText.includes('DONE')) {
      done += 1;
    }
  }

  return { total, done, blocked, notRun, hold };
}

export function parseBugRegistryMarkdown(md: string): EngineeringBugSummary {
  const lines = md.split(/\r?\n/);
  let total = 0;
  let fixed = 0;
  let mitigated = 0;
  let open = 0;
  const openIds: string[] = [];

  for (const line of lines) {
    if (!line.trim().startsWith('|')) continue;
    const cells = splitMarkdownCells(line);
    if (cells.length < 5) continue;
    const idMatch = /^`(BUG-[^`]+)`$/.exec(cells[0]);
    if (!idMatch) continue;
    total += 1;
    const statusText = cells[2];
    if (statusText.includes('رفع‌شده')) {
      fixed += 1;
    } else if (statusText.includes('کاهش ریسک')) {
      mitigated += 1;
    } else {
      open += 1;
      openIds.push(idMatch[1]);
    }
  }

  return { total, fixed, mitigated, open, openIds };
}

export function parseModuleMatrixMarkdown(md: string): EngineeringModuleSummary {
  const lines = md.split(/\r?\n/);
  let total = 0;
  let red = 0;
  let orange = 0;
  let yellow = 0;
  let blue = 0;
  let green = 0;
  let blocked = 0;

  for (const line of lines) {
    if (!line.trim().startsWith('|')) continue;
    const cells = splitMarkdownCells(line);
    if (cells.length < 5) continue;
    if (!/^`M\d{2}`$/.test(cells[0])) continue;
    total += 1;
    const statusText = cells[4].toUpperCase();
    if (statusText.includes('RED')) red += 1;
    else if (statusText.includes('ORANGE')) orange += 1;
    else if (statusText.includes('YELLOW')) yellow += 1;
    else if (statusText.includes('BLUE')) blue += 1;
    else if (statusText.includes('GREEN')) green += 1;
    else if (statusText.includes('BLOCKED')) blocked += 1;
  }

  return { total, red, orange, yellow, blue, green, blocked };
}

export function countRegistryCsvRows(csvText: string): EngineeringTestRegistrySummary {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length <= 1) {
    return { totalRows: 0, humanOnlyRows: 0, automatedRows: 0 };
  }
  const dataLines = lines.slice(1);
  let humanOnlyRows = 0;
  let automatedRows = 0;
  for (const line of dataLines) {
    if (/,"yes",/i.test(line)) {
      humanOnlyRows += 1;
    } else {
      automatedRows += 1;
    }
  }
  return {
    totalRows: dataLines.length,
    humanOnlyRows,
    automatedRows,
  };
}

export function buildRealEngineeringQualityReport(options?: {
  rootDir?: string;
  dbIntegrity?: EngineeringDbIntegrityCheck;
}): RealEngineeringQualityReport {
  const rootDir = path.resolve(options?.rootDir || process.cwd());

  const safeRead = (relPath: string): string => {
    const resolved = path.resolve(rootDir, relPath);
    if (!resolved.startsWith(rootDir + path.sep)) return '';
    return fs.existsSync(resolved) ? fs.readFileSync(resolved, 'utf8') : '';
  };

  let version = '0.0.0';
  let buildCode = 0;
  try {
    const vRaw = safeRead('public/version.json') || safeRead('version.json');
    if (vRaw) {
      const parsed = JSON.parse(vRaw) as { version?: string; versionCode?: number; ipaBuildNumber?: number };
      if (parsed.version) version = String(parsed.version);
      if (typeof parsed.versionCode === 'number') buildCode = parsed.versionCode;
      else if (typeof parsed.ipaBuildNumber === 'number') buildCode = parsed.ipaBuildNumber;
    } else {
      const pkgRaw = safeRead('package.json');
      if (pkgRaw) {
        const pkgParsed = JSON.parse(pkgRaw) as { version?: string };
        if (pkgParsed.version) version = String(pkgParsed.version);
      }
    }
  } catch {
    // ignore malformed version manifest
  }

  const hasGitRepo = fs.existsSync(path.join(rootDir, '.git'));
  const staffSessionSecretConfigured =
    String(process.env.STAFF_SESSION_SECRET || '').trim().length >= 16;

  const requirements = parseRequirementsRegistryMarkdown(
    safeRead('docs/engineering/REQUIREMENTS_REGISTRY.md')
  );
  const bugs = parseBugRegistryMarkdown(safeRead('docs/engineering/BUG_REGISTRY.md'));
  const modules = parseModuleMatrixMarkdown(
    safeRead('docs/engineering/V4_PLATFORM_AND_MODULE_MATRIX.md')
  );
  const testRegistry = countRegistryCsvRows(safeRead('registry.csv'));

  const dbIntegrity: EngineeringDbIntegrityCheck = options?.dbIntegrity ?? {
    queried: false,
    rlsTablesEnabled: 0,
    totalPublicTables: 0,
    excludeConstraintsCount: 0,
    foreignKeysCount: 0,
    ledgerEntriesCount: 0,
  };

  const openBlockers: string[] = [];
  if (!hasGitRepo) openBlockers.push('NO_GIT_REPO');
  if (!staffSessionSecretConfigured) openBlockers.push('MISSING_STAFF_SESSION_SECRET');
  for (const id of bugs.openIds) {
    openBlockers.push(id);
  }
  if (dbIntegrity.queried && dbIntegrity.rlsTablesEnabled === 0) {
    openBlockers.push('DB_RLS_NOT_ACTIVE');
  }
  if (dbIntegrity.queried && dbIntegrity.excludeConstraintsCount === 0) {
    openBlockers.push('DB_EXCLUDE_CONSTRAINTS_MISSING');
  }
  openBlockers.push('PHYSICAL_DEVICE_IOS27_ANDROID_UAT_PENDING');

  const overallOperationalVerdict =
    openBlockers.length > 0 ? 'RED_HOLD_REAL_DATA' : 'YELLOW_CONTROLLED_TEST';

  const controlledTestVerdict =
    bugs.openIds.includes('BUG-M06-001') || bugs.openIds.includes('BUG-M10-002')
      ? 'RED'
      : 'YELLOW';

  return {
    generatedAtIso: new Date().toISOString(),
    version,
    buildCode,
    hasGitRepo,
    staffSessionSecretConfigured,
    overallOperationalVerdict,
    controlledTestVerdict,
    requirements,
    bugs,
    modules,
    testRegistry,
    dbIntegrity,
    openBlockers,
  };
}
