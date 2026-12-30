import fs from 'node:fs';
import path from 'node:path';
import type { TaskCheckpoint, TaskStatus } from './types.ts';

function atomicWriteJson(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const payload = JSON.stringify(data, null, 2) + '\n';
  const fd = fs.openSync(tmpPath, 'w', 0o600);
  try {
    fs.writeFileSync(fd, payload, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, filePath);
}

export class CheckpointStore {
  private readonly dir: string;
  private readonly lockFile: string;

  constructor(baseDir = path.resolve('tools/ai-fallback/.state')) {
    this.dir = baseDir;
    this.lockFile = path.join(this.dir, 'worker.lock');
    fs.mkdirSync(this.dir, { recursive: true });
  }

  private taskPath(taskId: string): string {
    const safe = taskId.replace(/[^A-Za-z0-9_.-]/g, '_');
    return path.join(this.dir, `task_${safe}.json`);
  }

  acquireLock(workerId: string): boolean {
    try {
      const fd = fs.openSync(this.lockFile, 'wx', 0o600);
      fs.writeFileSync(fd, JSON.stringify({ workerId, pid: process.pid, at: new Date().toISOString() }), 'utf8');
      fs.closeSync(fd);
      return true;
    } catch {
      return false;
    }
  }

  releaseLock(): void {
    try {
      if (fs.existsSync(this.lockFile)) fs.unlinkSync(this.lockFile);
    } catch {
      // ignore cleanup race
    }
  }

  enqueue(task: Omit<TaskCheckpoint, 'checkpointSeq' | 'createdAtIso' | 'updatedAtIso' | 'providerHistory' | 'status'>): {
    created: boolean;
    task: TaskCheckpoint;
  } {
    const target = this.taskPath(task.taskId);
    if (fs.existsSync(target)) {
      const existing = JSON.parse(fs.readFileSync(target, 'utf8')) as TaskCheckpoint;
      return { created: false, task: existing };
    }
    const nowIso = new Date().toISOString();
    const record: TaskCheckpoint = {
      ...task,
      status: 'QUEUED',
      checkpointSeq: 1,
      providerHistory: [],
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    atomicWriteJson(target, record);
    return { created: true, task: record };
  }

  saveCheckpoint(task: TaskCheckpoint): TaskCheckpoint {
    const next: TaskCheckpoint = {
      ...task,
      checkpointSeq: task.checkpointSeq + 1,
      updatedAtIso: new Date().toISOString(),
    };
    atomicWriteJson(this.taskPath(task.taskId), next);
    return next;
  }

  get(taskId: string): TaskCheckpoint | null {
    const target = this.taskPath(taskId);
    if (!fs.existsSync(target)) return null;
    return JSON.parse(fs.readFileSync(target, 'utf8')) as TaskCheckpoint;
  }

  list(): TaskCheckpoint[] {
    if (!fs.existsSync(this.dir)) return [];
    const files = fs.readdirSync(this.dir).filter((f) => f.startsWith('task_') && f.endsWith('.json'));
    return files
      .map((f) => JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8')) as TaskCheckpoint)
      .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
  }

  transitionStatus(taskId: string, status: TaskStatus): TaskCheckpoint {
    const current = this.get(taskId);
    if (!current) throw new Error(`TASK_NOT_FOUND:${taskId}`);
    return this.saveCheckpoint({ ...current, status });
  }
}
