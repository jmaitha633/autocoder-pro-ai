import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import type { GitStatusInfo, SecurityFinding, TestCheckResult } from '../src/types/ide.ts';
import {
  appendAuditLog,
  flattenFiles,
  getProjectDir,
  listFileTree,
  readProjectFile,
} from './workspace.ts';

const execFileAsync = promisify(execFile);
const EXEC_TIMEOUT_MS = 15_000;
const MAX_OUTPUT_BYTES = 128 * 1024;

let gitAvailableCache: boolean | null = null;
let pythonAvailableCache: boolean | null = null;

export async function detectCapabilities(): Promise<{ gitAvailable: boolean; pythonAvailable: boolean; nodeVersion: string }> {
  if (gitAvailableCache === null) {
    try {
      await execFileAsync('git', ['--version'], { timeout: 3000 });
      gitAvailableCache = true;
    } catch {
      gitAvailableCache = false;
    }
  }
  if (pythonAvailableCache === null) {
    try {
      await execFileAsync('python3', ['--version'], { timeout: 3000 });
      pythonAvailableCache = true;
    } catch {
      pythonAvailableCache = false;
    }
  }
  return {
    gitAvailable: gitAvailableCache,
    pythonAvailable: pythonAvailableCache,
    nodeVersion: process.version,
  };
}

async function safeExecFile(
  cmd: string,
  args: string[],
  cwd: string
): Promise<{ ok: boolean; stdout: string; stderr: string; exitCode: number }> {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, {
      cwd,
      timeout: EXEC_TIMEOUT_MS,
      maxBuffer: MAX_OUTPUT_BYTES,
      env: {
        PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
        HOME: cwd,
        PYTHONDONTWRITEBYTECODE: '1',
      },
    });
    return { ok: true, stdout: stdout || '', stderr: stderr || '', exitCode: 0 };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; message?: string; code?: number | string };
    return {
      ok: false,
      stdout: e.stdout || '',
      stderr: e.stderr || e.message || 'Execution failed',
      exitCode: typeof e.code === 'number' ? e.code : 1,
    };
  }
}

export function scanProjectSecurity(projectId: string): SecurityFinding[] {
  const files = flattenFiles(listFileTree(projectId));
  const findings: SecurityFinding[] = [];
  const rules: Array<{
    severity: 'high' | 'medium' | 'low';
    category: string;
    regex: RegExp;
    message: string;
    recommendation: string;
    skipExampleEnv?: boolean;
  }> = [
    {
      severity: 'high',
      category: 'Secret Exposure',
      regex: /(?:sk-[a-zA-Z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|ghp_[0-9A-Za-z]{30,})/,
      message: 'Possible hardcoded API key or token detected.',
      recommendation: 'Move secrets into server-side environment variables (.env) and reference via process.env / os.getenv.',
      skipExampleEnv: true,
    },
    {
      severity: 'high',
      category: 'Command Injection',
      regex: /\b(?:shell\s*[:=]\s*[Tt]rue|os\.system\s*\()/,
      message: 'Shell-enabled command execution detected.',
      recommendation: 'Use execFile / subprocess.run with argument arrays and shell=False.',
    },
    {
      severity: 'high',
      category: 'Code Execution',
      regex: /\beval\s*\(/,
      message: 'Dynamic eval() call detected.',
      recommendation: 'Avoid eval(); use safe JSON parsing or structured dispatch instead.',
    },
    {
      severity: 'medium',
      category: 'XSS Risk',
      regex: /\b(?:dangerouslySetInnerHTML|document\.write\s*\()/,
      message: 'Unsafe HTML injection sink detected.',
      recommendation: 'Render untrusted data using textContent or framework-escaped bindings.',
    },
    {
      severity: 'medium',
      category: 'SQL Safety',
      regex: /(?:SELECT|INSERT|UPDATE|DELETE)\s+.+\{\s*[\w.]+\s*\}/i,
      message: 'Possible interpolated SQL query string detected.',
      recommendation: 'Use parameterized queries or ORM bindings.',
    },
    {
      severity: 'low',
      category: 'Transport Hygiene',
      regex: /http:\/\/(?!127\.0\.0\.1|localhost)/,
      message: 'Unencrypted http:// URL detected.',
      recommendation: 'Use https:// for external service connections.',
    },
  ];

  for (const rel of files) {
    if (rel.endsWith('.md') || rel.endsWith('.example') || rel.startsWith('tests/')) continue;
    let content = '';
    try {
      content = readProjectFile(projectId, rel).content;
    } catch {
      continue;
    }
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      for (const rule of rules) {
        if (rule.regex.test(line)) {
          findings.push({
            id: crypto.randomUUID(),
            severity: rule.severity,
            category: rule.category,
            file: rel,
            line: i + 1,
            message: rule.message,
            recommendation: rule.recommendation,
          });
        }
      }
    }
  }
  return findings;
}

export async function runApprovedCheck(
  projectId: string,
  commandKey: 'syntax_check' | 'node_test' | 'python_compile' | 'python_unittest' | 'security_scan' | 'json_validate',
  actor = 'user'
): Promise<TestCheckResult> {
  const projectDir = getProjectDir(projectId);
  const start = Date.now();
  const files = flattenFiles(listFileTree(projectId));

  let status: 'passed' | 'failed' | 'skipped' = 'passed';
  let output = '';
  let commandLabel: string = commandKey;

  if (commandKey === 'security_scan') {
    commandLabel = 'static-security-scan';
    const findings = scanProjectSecurity(projectId);
    const highCount = findings.filter((f) => f.severity === 'high').length;
    status = highCount > 0 ? 'failed' : 'passed';
    output =
      findings.length === 0
        ? `Scanned ${files.length} files. No security findings detected.`
        : findings
            .map((f) => `[${f.severity.toUpperCase()}] ${f.file}:${f.line} — ${f.category}: ${f.message}`)
            .join('\n');
  } else if (commandKey === 'json_validate') {
    commandLabel = 'json-validate';
    const jsonFiles = files.filter((f) => f.endsWith('.json') || f.endsWith('.sublime-commands') || f.endsWith('.sublime-settings'));
    if (jsonFiles.length === 0) {
      status = 'skipped';
      output = 'No JSON files found in workspace.';
    } else {
      const lines: string[] = [];
      for (const jf of jsonFiles) {
        try {
          JSON.parse(readProjectFile(projectId, jf).content);
          lines.push(`PASS ${jf}`);
        } catch (err) {
          status = 'failed';
          lines.push(`FAIL ${jf}: ${(err as Error).message}`);
        }
      }
      output = lines.join('\n');
    }
  } else if (commandKey === 'python_compile') {
    commandLabel = 'python3 -m py_compile';
    const pyFiles = files.filter((f) => f.endsWith('.py'));
    if (pyFiles.length === 0) {
      status = 'skipped';
      output = 'No Python files found in workspace.';
    } else {
      const caps = await detectCapabilities();
      if (!caps.pythonAvailable) {
        status = 'skipped';
        output = 'python3 binary not available in container.';
      } else {
        const res = await safeExecFile('python3', ['-m', 'py_compile', ...pyFiles], projectDir);
        status = res.ok ? 'passed' : 'failed';
        output = res.ok
          ? `Compiled ${pyFiles.length} Python file(s) with zero syntax errors:\n${pyFiles.join('\n')}`
          : `${res.stderr}\n${res.stdout}`.trim();
      }
    }
  } else if (commandKey === 'python_unittest') {
    commandLabel = 'python3 -m unittest';
    const pyTests = files.filter((f) => f.endsWith('.py') && (f.includes('test_') || f.includes('_test')));
    if (pyTests.length === 0) {
      status = 'skipped';
      output = 'No Python test files found.';
    } else {
      const caps = await detectCapabilities();
      if (!caps.pythonAvailable) {
        status = 'skipped';
        output = 'python3 not available.';
      } else {
        const res = await safeExecFile('python3', ['-m', 'unittest', 'discover', '-s', 'tests', '-v'], projectDir);
        status = res.ok ? 'passed' : 'failed';
        output = `${res.stdout}\n${res.stderr}`.trim() || 'Completed unittest run.';
      }
    }
  } else if (commandKey === 'node_test') {
    commandLabel = 'node --test';
    const jsTests = files.filter((f) => f.endsWith('.test.js') || f.endsWith('.test.mjs'));
    if (jsTests.length === 0) {
      status = 'skipped';
      output = 'No *.test.js / *.test.mjs test files found in workspace.';
    } else {
      const res = await safeExecFile('node', ['--test', ...jsTests], projectDir);
      status = res.ok ? 'passed' : 'failed';
      output = `${res.stdout}\n${res.stderr}`.trim();
    }
  } else {
    // Combined syntax_check: checks JS, Python, and JSON files
    commandLabel = 'syntax-check (js + py + json)';
    const report: string[] = [];
    const jsFiles = files.filter((f) => f.endsWith('.js') || f.endsWith('.mjs'));
    for (const jf of jsFiles) {
      const res = await safeExecFile('node', ['--check', jf], projectDir);
      if (res.ok) report.push(`PASS [JS] ${jf}`);
      else {
        status = 'failed';
        report.push(`FAIL [JS] ${jf}: ${(res.stderr || res.stdout).trim()}`);
      }
    }
    const pyFiles = files.filter((f) => f.endsWith('.py'));
    if (pyFiles.length > 0) {
      const caps = await detectCapabilities();
      if (caps.pythonAvailable) {
        const res = await safeExecFile('python3', ['-m', 'py_compile', ...pyFiles], projectDir);
        if (res.ok) report.push(`PASS [PY] ${pyFiles.length} file(s) compiled cleanly`);
        else {
          status = 'failed';
          report.push(`FAIL [PY] ${(res.stderr || res.stdout).trim()}`);
        }
      } else {
        report.push('SKIP [PY] python3 runtime not available');
      }
    }
    const jsonFiles = files.filter((f) => f.endsWith('.json') || f.endsWith('.sublime-commands') || f.endsWith('.sublime-settings'));
    for (const jf of jsonFiles) {
      try {
        JSON.parse(readProjectFile(projectId, jf).content);
        report.push(`PASS [JSON] ${jf}`);
      } catch (err) {
        status = 'failed';
        report.push(`FAIL [JSON] ${jf}: ${(err as Error).message}`);
      }
    }
    if (report.length === 0) {
      status = 'skipped';
      output = 'No JS, Python, or JSON files found to validate.';
    } else {
      output = report.join('\n');
    }
  }

  appendAuditLog({
    projectId,
    action: 'command_execute',
    target: commandLabel,
    actor,
    status: status === 'failed' ? 'error' : 'ok',
    detail: `Result: ${status} (${Date.now() - start}ms)`,
  });

  return {
    id: crypto.randomUUID(),
    name: commandKey,
    command: commandLabel,
    status,
    output: output.slice(0, MAX_OUTPUT_BYTES),
    durationMs: Date.now() - start,
    timestamp: new Date().toISOString(),
  };
}

export async function getGitStatus(projectId: string): Promise<GitStatusInfo> {
  const caps = await detectCapabilities();
  if (!caps.gitAvailable) {
    return { available: false, initialized: false, branch: '', changes: [], commits: [], diff: '' };
  }
  const projectDir = getProjectDir(projectId);
  const gitDir = path.join(projectDir, '.git');
  if (!fs.existsSync(gitDir)) {
    return { available: true, initialized: false, branch: '', changes: [], commits: [], diff: '' };
  }

  const branchRes = await safeExecFile('git', ['rev-parse', '--abbrev-ref', 'HEAD'], projectDir);
  const statusRes = await safeExecFile('git', ['status', '--porcelain'], projectDir);
  const logRes = await safeExecFile('git', ['log', '-n', '20', '--pretty=format:%h|%an|%ad|%s', '--date=short'], projectDir);
  const diffRes = await safeExecFile('git', ['diff'], projectDir);

  const changes = statusRes.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => ({
      status: line.slice(0, 2).trim() || 'M',
      path: line.slice(3).trim(),
    }));

  const commits = logRes.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [hash, author, date, ...msg] = line.split('|');
      return { hash, author, date, message: msg.join('|') };
    });

  const remoteRes = await safeExecFile('git', ['remote', 'get-url', 'origin'], projectDir);
  const remoteUrl = remoteRes.ok ? remoteRes.stdout.trim() : undefined;

  return {
    available: true,
    initialized: true,
    branch: branchRes.ok ? branchRes.stdout.trim() : 'main',
    remoteUrl: remoteUrl || undefined,
    changes,
    commits,
    diff: diffRes.stdout.slice(0, 20_000),
  };
}

export async function gitInitProject(projectId: string): Promise<GitStatusInfo> {
  const projectDir = getProjectDir(projectId);
  await safeExecFile('git', ['init', '-b', 'main'], projectDir);
  await safeExecFile('git', ['config', 'user.name', 'JKcode AI'], projectDir);
  await safeExecFile('git', ['config', 'user.email', 'workspace@autocoder.local'], projectDir);
  appendAuditLog({
    projectId,
    action: 'git_init',
    target: projectId,
    actor: 'user',
    status: 'ok',
    detail: 'Initialized Git repository on branch main',
  });
  return getGitStatus(projectId);
}

const GITHUB_REMOTE_RE = /^https:\/\/github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+(?:\.git)?\/?$/;

export async function gitSetRemote(projectId: string, rawUrl: string): Promise<GitStatusInfo> {
  const cleanUrl = String(rawUrl || '').trim();
  if (!GITHUB_REMOTE_RE.test(cleanUrl)) {
    throw new Error('Enter a valid HTTPS GitHub URL (e.g. https://github.com/username/repo.git).');
  }
  const projectDir = getProjectDir(projectId);
  const existing = await getGitStatus(projectId);
  if (!existing.initialized) {
    await gitInitProject(projectId);
  }
  const currentRemote = await safeExecFile('git', ['remote', 'get-url', 'origin'], projectDir);
  const res = currentRemote.ok
    ? await safeExecFile('git', ['remote', 'set-url', 'origin', cleanUrl], projectDir)
    : await safeExecFile('git', ['remote', 'add', 'origin', cleanUrl], projectDir);
  if (!res.ok) {
    throw new Error(res.stderr || 'Failed to save GitHub remote URL.');
  }
  appendAuditLog({
    projectId,
    action: 'git_remote',
    target: cleanUrl,
    actor: 'user',
    status: 'ok',
    detail: 'Linked GitHub origin remote for backups',
  });
  return getGitStatus(projectId);
}

export async function gitCommitProject(projectId: string, message: string): Promise<{ status: GitStatusInfo; output: string }> {
  const cleanMsg = String(message || '').trim().slice(0, 200);
  if (!cleanMsg) throw new Error('Commit message is required.');
  const projectDir = getProjectDir(projectId);
  await safeExecFile('git', ['add', '-A'], projectDir);
  const commitRes = await safeExecFile('git', ['commit', '-m', cleanMsg], projectDir);
  appendAuditLog({
    projectId,
    action: 'git_commit',
    target: cleanMsg,
    actor: 'user',
    status: commitRes.ok ? 'ok' : 'error',
    detail: (commitRes.stdout || commitRes.stderr).slice(0, 300),
  });
  return {
    status: await getGitStatus(projectId),
    output: `${commitRes.stdout}\n${commitRes.stderr}`.trim(),
  };
}
