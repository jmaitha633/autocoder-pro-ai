import { GoogleGenAI } from '@google/genai';
import type { AgentRole, AgentTask } from '../src/types/ide.ts';

const ALLOWED_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);
export const DEFAULT_MODEL = 'gemini-helium';

export function resolveModel(requested?: string): string {
  if (requested && ALLOWED_MODELS.has(requested)) {
    return requested;
  }
  return DEFAULT_MODEL;
}

export function isAiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

export function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) {
    const err = new Error(
      'AI provider key is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets.'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export function formatAiError(error: unknown): { status: number; message: string } {
  const err = error as { status?: number; message?: string; code?: number };
  const msg = err?.message || 'Unexpected AI service error.';
  if (err?.status === 503 || msg.includes('GEMINI_API_KEY')) {
    return { status: 503, message: msg };
  }
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || err?.status === 403) {
    return {
      status: 403,
      message: 'The server API key was rejected. Check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || err?.status === 429) {
    return {
      status: 429,
      message: 'Rate limit or quota reached. Please wait briefly or select a higher-quota key in Settings > Secrets.',
    };
  }
  return { status: err?.status && err.status >= 400 ? err.status : 500, message: msg };
}

export function extractJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim()) as T;
      } catch {
        // continue
      }
    }
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as T;
      } catch {
        // continue
      }
    }
    return fallback;
  }
}

export interface PlannedBuildResult {
  summary: string;
  chosenStack: string;
  tasks: Array<{
    title: string;
    description: string;
    owner: AgentRole;
    filesAffected: string[];
  }>;
  questions: string[];
}

export interface GeneratedFileProposal {
  path: string;
  action: 'create' | 'modify' | 'delete';
  rationale: string;
  content: string;
}

export interface BuildGenerationResult {
  summary: string;
  files: GeneratedFileProposal[];
  suggestedCommands: Array<{
    commandKey: 'syntax_check' | 'node_test' | 'python_compile' | 'python_unittest' | 'security_scan';
    label: string;
    reason: string;
  }>;
}

export interface ReviewAuditResult {
  summary: string;
  approved: boolean;
  findings: Array<{
    severity: 'high' | 'medium' | 'low';
    file: string;
    message: string;
    suggestion: string;
  }>;
}

export interface RepairPatchResult {
  rootCause: string;
  summary: string;
  patches: GeneratedFileProposal[];
}

export async function runArchitectPlan(params: {
  model?: string;
  prompt: string;
  projectName: string;
  fileTree: string[];
  keyContext: string;
  maxTasks: number;
}): Promise<PlannedBuildResult> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: resolveModel(params.model),
    store: false,
    system_instruction:
      'You are the Architect Agent and Project Manager Agent inside AutoCoder Pro AI. ' +
      'Analyze the user request and existing project context, select an appropriate clean technology stack, ' +
      'and output a concise, actionable multi-agent development plan. Keep tasks strictly within the requested limit. ' +
      'Prefer directly runnable web apps (HTML/CSS/ES-module JS) when the user asks for an interactive web application inside the live preview IDE, or Python/FastAPI/Node.js when backend/CLI is requested.',
    input: [
      `Project: ${params.projectName}`,
      `Max tasks: ${params.maxTasks}`,
      `Existing files:\n${params.fileTree.join('\n') || '(empty project)'}`,
      params.keyContext ? `Key file excerpts:\n${params.keyContext}` : '',
      `User Request:\n${params.prompt}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          chosenStack: { type: 'string' },
          tasks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                description: { type: 'string' },
                owner: {
                  type: 'string',
                  enum: ['architect', 'project_manager', 'developer', 'reviewer', 'tester', 'debugger'],
                },
                filesAffected: { type: 'array', items: { type: 'string' } },
              },
              required: ['title', 'description', 'owner', 'filesAffected'],
            },
          },
          questions: { type: 'array', items: { type: 'string' } },
        },
        required: ['summary', 'chosenStack', 'tasks', 'questions'],
      },
    },
  });

  const parsed = extractJson<PlannedBuildResult>(interaction.output_text, {
    summary: 'Development plan generated.',
    chosenStack: 'HTML / CSS / JavaScript',
    tasks: [],
    questions: [],
  });
  parsed.tasks = (parsed.tasks || []).slice(0, params.maxTasks);
  return parsed;
}

export async function runDeveloperGenerate(params: {
  model?: string;
  prompt: string;
  projectName: string;
  planSummary: string;
  tasks: AgentTask[];
  fileTree: string[];
  existingFilesContext: string;
  activeFile?: { path: string; content: string } | null;
}): Promise<BuildGenerationResult> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: resolveModel(params.model),
    store: false,
    system_instruction:
      'You are the Developer Agent in AutoCoder Pro AI. Write COMPLETE, working, production-quality source code for every file you create or modify—never leave TODO stubs, empty handlers, or placeholders. ' +
      'Preserve existing working functionality when modifying files. Do NOT hardcode any API keys or secrets. Use relative paths without leading slashes (e.g., index.html, styles.css, app.js, src/utils.js, tests/app.test.js). ' +
      'For web apps, ensure index.html links clean relative CSS/JS assets so the built-in Live Preview runs immediately with zero build step. Include meaningful automated tests where appropriate. ' +
      'Return only safe command keys from the allowed list: syntax_check, node_test, python_compile, python_unittest, security_scan.',
    input: [
      `Project: ${params.projectName}`,
      `Plan: ${params.planSummary}`,
      `Tasks:\n${params.tasks.map((t, i) => `${i + 1}. [${t.owner}] ${t.title}: ${t.description}`).join('\n')}`,
      `Existing files:\n${params.fileTree.join('\n') || '(empty)'}`,
      params.activeFile
        ? `Currently open file (${params.activeFile.path}):\n\`\`\`\n${params.activeFile.content.slice(0, 8000)}\n\`\`\``
        : '',
      params.existingFilesContext ? `Project context:\n${params.existingFilesContext}` : '',
      `User Request:\n${params.prompt}`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          files: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                path: { type: 'string' },
                action: { type: 'string', enum: ['create', 'modify', 'delete'] },
                rationale: { type: 'string' },
                content: { type: 'string' },
              },
              required: ['path', 'action', 'rationale', 'content'],
            },
          },
          suggestedCommands: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                commandKey: {
                  type: 'string',
                  enum: ['syntax_check', 'node_test', 'python_compile', 'python_unittest', 'security_scan'],
                },
                label: { type: 'string' },
                reason: { type: 'string' },
              },
              required: ['commandKey', 'label', 'reason'],
            },
          },
        },
        required: ['summary', 'files', 'suggestedCommands'],
      },
    },
  });

  return extractJson<BuildGenerationResult>(interaction.output_text, {
    summary: 'Generated proposed file changes.',
    files: [],
    suggestedCommands: [{ commandKey: 'syntax_check', label: 'Run Syntax Check', reason: 'Verify generated files parse cleanly.' }],
  });
}

export async function runReviewerAudit(params: {
  model?: string;
  files: GeneratedFileProposal[];
  userGoal: string;
}): Promise<ReviewAuditResult> {
  const ai = getAiClient();
  const compactFiles = params.files
    .map((f) => `--- ${f.action.toUpperCase()} ${f.path} ---\n${f.content.slice(0, 6000)}`)
    .join('\n\n');
  const interaction = await ai.interactions.create({
    model: resolveModel(params.model),
    store: false,
    system_instruction:
      'You are the Reviewer Agent inside AutoCoder Pro AI. Review the proposed source files for syntax errors, logic bugs, security vulnerabilities (XSS, injection, path traversal, hardcoded secrets), and completeness relative to the user goal. Be honest and concise.',
    input: `User goal: ${params.userGoal}\n\nProposed files:\n${compactFiles}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          approved: { type: 'boolean' },
          findings: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                severity: { type: 'string', enum: ['high', 'medium', 'low'] },
                file: { type: 'string' },
                message: { type: 'string' },
                suggestion: { type: 'string' },
              },
              required: ['severity', 'file', 'message', 'suggestion'],
            },
          },
        },
        required: ['summary', 'approved', 'findings'],
      },
    },
  });

  return extractJson<ReviewAuditResult>(interaction.output_text, {
    summary: 'Code review completed.',
    approved: true,
    findings: [],
  });
}

export async function runDebuggerRepair(params: {
  model?: string;
  errorOutput: string;
  filesContext: string;
  userGoal: string;
}): Promise<RepairPatchResult> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: resolveModel(params.model),
    store: false,
    system_instruction:
      'You are the Debugger Agent in AutoCoder Pro AI. Diagnose the exact root cause of the test/syntax/runtime failure and produce minimal, complete replacement file contents that fix the problem without breaking existing functionality.',
    input: [
      `Goal: ${params.userGoal}`,
      `Failure output:\n${params.errorOutput.slice(0, 6000)}`,
      `Relevant files:\n${params.filesContext.slice(0, 14000)}`,
    ].join('\n\n'),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          rootCause: { type: 'string' },
          summary: { type: 'string' },
          patches: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                path: { type: 'string' },
                action: { type: 'string', enum: ['modify', 'create'] },
                rationale: { type: 'string' },
                content: { type: 'string' },
              },
              required: ['path', 'action', 'rationale', 'content'],
            },
          },
        },
        required: ['rootCause', 'summary', 'patches'],
      },
    },
  });

  return extractJson<RepairPatchResult>(interaction.output_text, {
    rootCause: 'Unable to isolate root cause automatically.',
    summary: 'No automatic patch generated.',
    patches: [],
  });
}

export async function runSublimeBridgeAction(params: {
  model?: string;
  action: 'generate' | 'explain' | 'rewrite' | 'refactor' | 'diagnose' | 'generate_tests';
  instruction: string;
  code: string;
  filePath: string;
  language: string;
}): Promise<{ explanation: string; code: string; language: string }> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: resolveModel(params.model),
    store: false,
    system_instruction:
      `You are the AutoCoder Pro AI backend engine serving the Sublime Text plugin. Perform the requested action (${params.action}) accurately and securely. Never insert hardcoded secrets. For explain actions, leave code empty unless showing an improved snippet.`,
    input: [
      `Action: ${params.action}`,
      `File: ${params.filePath || 'untitled'} (${params.language || 'plaintext'})`,
      `Instruction: ${params.instruction}`,
      params.code ? `Selected/Current Code:\n\`\`\`\n${params.code.slice(0, 12000)}\n\`\`\`` : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          explanation: { type: 'string' },
          code: { type: 'string' },
          language: { type: 'string' },
        },
        required: ['explanation', 'code', 'language'],
      },
    },
  });

  return extractJson(interaction.output_text, {
    explanation: 'Action completed.',
    code: '',
    language: params.language || 'plaintext',
  });
}
