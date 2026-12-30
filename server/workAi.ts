import { getAiClient, isAiConfigured, resolveModel } from './ai.ts';
import type { CoachAction, CoachLevel } from '../src/types/work.ts';

const ACTION_PROMPTS: Record<CoachAction, string> = {
  assess_skills:
    'Assess the user’s current skill level based on the details they shared. Highlight strengths, concrete gaps, and a clear 3-step growth focus.',
  weekly_plan:
    'Create a structured 7-day practical study and work schedule (daily focus, minutes, deliverable) aimed at genuine skill growth.',
  exercise:
    'Design one hands-on practical exercise with clear requirements, sample input, expected output, and a self-check rubric.',
  explain_mistake:
    'Explain the root cause of the mistake or formula/code issue clearly, show the corrected approach, and explain how to prevent it next time.',
  review_project:
    'Review the completed project critically for quality, clarity, edge cases, documentation, and practical usefulness for a client or portfolio.',
  next_skill:
    'Recommend the single highest-value next skill to learn based on the user’s background and explain how to practice it in 1–2 weeks.',
  portfolio_prep:
    'Help structure an honest, concrete portfolio entry highlighting the real problem solved, tools used, deliverables created, and measurable outcomes (do not invent numbers).',
  proposal_draft:
    'Draft a concise, honest freelance proposal with scope, assumptions, realistic milestones, transparent pricing placeholder, and clear next step (never invent fake testimonials or past clients).',
};

export async function runWorkCoach(params: {
  action: CoachAction;
  level: CoachLevel;
  prompt: string;
  context?: string;
  model?: string;
}): Promise<string> {
  if (!isAiConfigured()) {
    throw new Error('Server-side Gemini API key is not configured yet. Configure GEMINI_API_KEY in AI Studio Secrets.');
  }

  const ai = getAiClient();
  const model = resolveModel(params.model);
  const taskDirective = ACTION_PROMPTS[params.action] || ACTION_PROMPTS.exercise;

  const fullPrompt = [
    `You are the JK Work & Income AI Career Coach.`,
    `Target proficiency level: ${params.level}.`,
    `Task: ${taskDirective}`,
    `Integrity rules:`,
    `- Be honest, practical, and grounded.`,
    `- Never fabricate clients, earnings, testimonials, certifications, or completed work.`,
    `- Never suggest bots, auto-clickers, fake activity, or manipulating recording apps.`,
    `- Keep formatting crisp using plain markdown headings and bullet points.`,
    params.context ? `\nWorkspace context:\n${params.context.slice(0, 2000)}` : '',
    `\nUser request:\n${params.prompt.slice(0, 4000)}`,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model,
    input: fullPrompt,
    stream: false,
  });

  const text = interaction.output_text?.trim();

  if (!text) {
    throw new Error('AI Career Coach returned an empty response. Please try rephrasing your prompt.');
  }
  return text;
}
