import { useState } from 'react';
import { BookOpen, CheckCircle2, GraduationCap, HelpCircle, Loader2, RefreshCw } from 'lucide-react';
import type {
  DifficultyLevel,
  LearningTrackerState,
} from '../types/ide';

interface LearnPanelProps {
  learning: LearningTrackerState;
  activeFilePath: string | null;
  isBusy: boolean;
  onChangeDifficulty: (level: DifficultyLevel) => void;
  onExplainActiveFile: () => void;
  onMarkFile: (filePath: string, mark: 'understood' | 'review') => void;
  onGenerateQuiz: () => void;
  onAnswerQuiz: (questionId: string, optionIndex: number) => void;
  onGenerateSummary: () => void;
}

export function LearnPanel(props: LearnPanelProps) {
  const [subTab, setSubTab] = useState<'explain' | 'tracker' | 'quiz'>('explain');
  const explanation = props.activeFilePath ? props.learning.explanations[props.activeFilePath] : undefined;
  const completedStages = props.learning.stages.filter((s) => s.status === 'completed').length;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-[#1E2736]">
        <div className="flex items-center gap-1 rounded-md bg-slate-100 p-0.5 dark:bg-[#171D28]">
          {(
            [
              ['explain', 'Teacher'],
              ['tracker', 'Progress'],
              ['quiz', 'Quiz'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                subTab === id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#253044] dark:text-white'
                  : 'text-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          aria-label="Learning difficulty"
          value={props.learning.difficulty}
          onChange={(e) => props.onChangeDifficulty(e.target.value as DifficultyLevel)}
          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-[#171D28] dark:text-slate-200"
        >
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
          <option value="professional">Professional</option>
        </select>
      </div>

      <div className="flex-1 overflow-auto p-3 text-xs">
        {subTab === 'explain' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 truncate font-mono text-[11px] text-slate-600 dark:text-slate-300">
                {props.activeFilePath || 'Open a file to learn'}
              </div>
              <button
                type="button"
                disabled={!props.activeFilePath || props.isBusy}
                onClick={props.onExplainActiveFile}
                className="inline-flex shrink-0 items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {props.isBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <BookOpen className="h-3 w-3" />}
                Explain File
              </button>
            </div>

            {!explanation ? (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:border-[#1E2736] dark:bg-[#141A24] dark:text-slate-400">
                Click <strong>Explain File</strong> to get a tailored {props.learning.difficulty} breakdown covering what this code does, why it is needed, how functions and variables work, how it connects to other files, and what happens if removed.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-[#1E2736]">
                  <span className="text-[11px] capitalize text-slate-500">
                    {explanation.difficulty} explanation
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => props.onMarkFile(explanation.filePath, 'understood')}
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                        explanation.mark === 'understood'
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Understood
                    </button>
                    <button
                      type="button"
                      onClick={() => props.onMarkFile(explanation.filePath, 'review')}
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                        explanation.mark === 'review'
                          ? 'bg-amber-600 text-white'
                          : 'border border-slate-300 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <HelpCircle className="h-3 w-3" />
                      Review later
                    </button>
                  </div>
                </div>

                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100">What it does</h4>
                  <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">{explanation.summary}</p>
                </div>

                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100">Why it is necessary</h4>
                  <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">{explanation.whyNeeded}</p>
                </div>

                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100">How it works</h4>
                  <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">{explanation.howItWorks}</p>
                </div>

                {explanation.keyFunctions.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-slate-100">Key functions</h4>
                    <div className="mt-1 space-y-1.5">
                      {explanation.keyFunctions.map((fn) => (
                        <div key={fn.name} className="border-b border-slate-100 pb-1.5 dark:border-[#1B2332]">
                          <span className="font-mono font-medium text-blue-600 dark:text-blue-400">{fn.name}</span>
                          <span className="ml-1.5 text-slate-600 dark:text-slate-300">— {fn.role}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {explanation.variables.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-slate-100">Variables</h4>
                    <div className="mt-1 space-y-1">
                      {explanation.variables.map((v) => (
                        <div key={v.name} className="text-slate-700 dark:text-slate-300">
                          <span className="font-mono font-medium text-slate-900 dark:text-white">{v.name}</span>: {v.meaning}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {explanation.connections.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-slate-100">Connections to other files</h4>
                    <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                      {explanation.connections.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div>
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100">If removed or changed</h4>
                  <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">{explanation.ifRemoved}</p>
                </div>

                {explanation.concepts.length > 0 && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Concepts: <span className="text-slate-800 dark:text-slate-200">{explanation.concepts.join(' · ')}</span>
                  </div>
                )}

                {explanation.errorGuidance && (
                  <div className="rounded-md border border-amber-200/80 bg-amber-50/70 p-2.5 dark:border-amber-900/50 dark:bg-amber-950/25">
                    <h4 className="font-semibold text-amber-900 dark:text-amber-200">Common errors &amp; fixes</h4>
                    <p className="mt-1 leading-relaxed text-amber-800 dark:text-amber-300/90">
                      {explanation.errorGuidance}
                    </p>
                  </div>
                )}

                {explanation.skillTakeaway && (
                  <div className="rounded-md border border-blue-200/80 bg-blue-50/70 p-2.5 dark:border-blue-900/50 dark:bg-blue-950/25">
                    <h4 className="font-semibold text-blue-900 dark:text-blue-200">Professional skill takeaway</h4>
                    <p className="mt-1 leading-relaxed text-blue-800 dark:text-blue-300/90">
                      {explanation.skillTakeaway}
                    </p>
                  </div>
                )}

                {explanation.practiceTip && (
                  <div className="rounded-md border border-emerald-200/80 bg-emerald-50/70 p-2.5 dark:border-emerald-900/50 dark:bg-emerald-950/25">
                    <h4 className="font-semibold text-emerald-900 dark:text-emerald-200">Try it yourself</h4>
                    <p className="mt-1 leading-relaxed text-emerald-800 dark:text-emerald-300/90">
                      {explanation.practiceTip}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {subTab === 'tracker' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 border-b border-slate-200 pb-3 dark:border-[#1E2736]">
              <div>
                <div className="text-[11px] text-slate-500">Stages completed</div>
                <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                  {completedStages}/{props.learning.stages.length || 0}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Files studied</div>
                <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                  {props.learning.filesStudied.length}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Concepts understood</div>
                <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {props.learning.conceptsUnderstood.length}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Questions asked</div>
                <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                  {props.learning.questionsAsked}
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Concepts encountered</div>
              <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">
                {props.learning.conceptsEncountered.length > 0
                  ? props.learning.conceptsEncountered.join(' · ')
                  : 'Run a Step-by-Step Build or Explain a file to record concepts.'}
              </p>
            </div>

            {props.learning.conceptsNeedsReview.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">Needs revision</div>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  {props.learning.conceptsNeedsReview.join(' · ')}
                </p>
              </div>
            )}

            <div className="border-t border-slate-200 pt-3 dark:border-[#1E2736]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">Learning Summary</span>
                <button
                  type="button"
                  disabled={props.isBusy}
                  onClick={props.onGenerateSummary}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-[#171D28]"
                >
                  <GraduationCap className="h-3 w-3" />
                  Generate Summary
                </button>
              </div>
              {props.learning.finalSummary && (
                <div className="mt-2 whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-2.5 leading-relaxed text-slate-700 dark:border-[#1E2736] dark:bg-[#141A24] dark:text-slate-300">
                  {props.learning.finalSummary}
                </div>
              )}
            </div>
          </div>
        )}

        {subTab === 'quiz' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900 dark:text-slate-100">Code Knowledge Check</span>
              <button
                type="button"
                disabled={props.isBusy}
                onClick={props.onGenerateQuiz}
                className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {props.isBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                {props.learning.quizzes.length > 0 ? 'New Quiz' : 'Generate Quiz'}
              </button>
            </div>

            {props.learning.quizzes.length === 0 ? (
              <p className="text-slate-500">
                Generate a short multiple-choice quiz based directly on the code inside your active project.
              </p>
            ) : (
              props.learning.quizzes.map((q, idx) => {
                const answered = typeof q.selectedIndex === 'number';
                const isRight = q.selectedIndex === q.correctIndex;
                return (
                  <div key={q.id || idx} className="space-y-2 border-b border-slate-200 pb-3 dark:border-[#1E2736]">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {idx + 1}. {q.question}
                    </div>
                    <div className="space-y-1">
                      {q.options.map((opt, oIdx) => {
                        const chosen = q.selectedIndex === oIdx;
                        const correctOpt = oIdx === q.correctIndex;
                        let style =
                          'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-[#1E2736] dark:text-slate-300 dark:hover:bg-[#171D28]';
                        if (answered && correctOpt) {
                          style = 'border-emerald-500 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200';
                        } else if (answered && chosen && !correctOpt) {
                          style = 'border-rose-500 bg-rose-500/10 text-rose-800 dark:text-rose-200';
                        }
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() => props.onAnswerQuiz(q.id, oIdx)}
                            className={`block w-full rounded border px-2.5 py-1.5 text-left text-[11px] ${style}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {answered && (
                      <div
                        className={`text-[11px] leading-relaxed ${
                          isRight ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        <strong>{isRight ? 'Correct.' : 'Not quite.'}</strong> {q.explanation}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
