import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Loader2, XCircle, FileEdit } from 'lucide-react';
import { format } from 'date-fns';
import type { ArticleRecord, PipelineJob } from '../../types.ts';
import { auth } from '../../lib/firebase.ts';
import {
  saveDraftArticle,
  upsertPipelineJobToFirestore,
} from '../../lib/firestoreDb.ts';

interface PipelineMonitorViewProps {
  jobs: PipelineJob[];
  selectedJobId: string | null;
  onSelectJob: (jobId: string) => void;
  onJobUpdated: (job: PipelineJob, completedArticle?: ArticleRecord) => void;
  onOpenArticle: (articleId: string) => void;
}

export function PipelineMonitorView({
  jobs,
  selectedJobId,
  onSelectJob,
  onJobUpdated,
  onOpenArticle,
}: PipelineMonitorViewProps) {
  const activeJob =
    jobs.find((j) => j.id === selectedJobId) || jobs[0] || null;
  const [streamError, setStreamError] = useState('');

  useEffect(() => {
    if (!activeJob || activeJob.status === 'completed' || activeJob.status === 'failed') {
      return;
    }

    let cancelled = false;
    let source: EventSource | null = null;
    setStreamError('');

    const connect = async () => {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken || cancelled) return;

      source = new EventSource(
        `/api/ai/pipeline/${encodeURIComponent(activeJob.id)}/stream?token=${encodeURIComponent(idToken)}`
      );

      source.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: 'job' | 'step' | 'article' | 'done' | 'error';
            payload: unknown;
          };
          if (msg.type === 'job') {
            onJobUpdated(msg.payload as PipelineJob);
          } else if (msg.type === 'step') {
            const { jobId, step } = msg.payload as {
              jobId: string;
              step: PipelineJob['steps'][number];
            };
            const current = jobs.find((j) => j.id === jobId) || activeJob;
            const nextJob: PipelineJob = {
              ...current,
              steps: current.steps.map((s) =>
                s.agentNumber === step.agentNumber ? step : s
              ),
              updatedAt: new Date().toISOString(),
            };
            onJobUpdated(nextJob);
          } else if (msg.type === 'done') {
            const { job, article } = msg.payload as {
              job: PipelineJob;
              article: ArticleRecord;
            };
            void upsertPipelineJobToFirestore(job);
            void saveDraftArticle(article, false);
            onJobUpdated(job, article);
            source?.close();
          } else if (msg.type === 'error') {
            const { message } = msg.payload as { message: string };
            const failedJob: PipelineJob = {
              ...activeJob,
              status: 'failed',
              error: message,
              updatedAt: new Date().toISOString(),
            };
            setStreamError(message);
            void upsertPipelineJobToFirestore(failedJob);
            onJobUpdated(failedJob);
            source?.close();
          }
        } catch {
          // Ignore keepalive frames
        }
      };

      source.onerror = () => {
        source?.close();
      };
    };

    void connect();

    return () => {
      cancelled = true;
      source?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeJob?.id, activeJob?.status]);

  if (jobs.length === 0) {
    return (
      <div className="bg-white border border-[var(--color-rule)] p-12 text-center space-y-2">
        <p className="font-[var(--font-display)] text-2xl font-semibold text-[var(--color-ink)]">
          No pipeline runs yet
        </p>
        <p className="text-sm text-[var(--color-ink-muted)] max-w-md mx-auto">
          Submit a headline in Create Article to launch all 14 autonomous newsroom agents and monitor live execution here.
        </p>
      </div>
    );
  }

  const completedCount = activeJob
    ? activeJob.steps.filter((s) => s.status === 'completed').length
    : 0;
  const pct = activeJob ? Math.round((completedCount / activeJob.steps.length) * 100) : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <aside className="lg:col-span-4 bg-white border border-[var(--color-rule)] divide-y divide-[var(--color-rule)] h-fit">
        <div className="px-4 py-3 border-b border-[var(--color-rule)]">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--color-ink-muted)]">
            Pipeline Runs
          </h2>
        </div>
        {jobs.map((job) => {
          const selected = activeJob?.id === job.id;
          return (
            <button
              key={job.id}
              type="button"
              onClick={() => onSelectJob(job.id)}
              className={`w-full text-left px-4 py-3.5 transition-colors ${
                selected ? 'bg-[var(--color-paper-muted)]' : 'hover:bg-[var(--color-paper)]'
              }`}
            >
              <p className="text-sm font-semibold text-[var(--color-ink)] line-clamp-2">
                {job.headline}
              </p>
              <div className="mt-1 flex items-center justify-between text-xs text-[var(--color-ink-muted)] font-mono tabular-nums">
                <span
                  className={
                    job.status === 'completed'
                      ? 'text-[#1F6A3B]'
                      : job.status === 'failed'
                        ? 'text-[var(--color-crimson)]'
                        : 'text-[var(--color-lapis)]'
                  }
                >
                  {job.status}
                </span>
                <span>{format(new Date(job.createdAt), 'MMM d, HH:mm')}</span>
              </div>
            </button>
          );
        })}
      </aside>

      {activeJob && (
        <section className="lg:col-span-8 bg-white border border-[var(--color-rule)]">
          <div className="p-6 border-b border-[var(--color-rule)] flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <p className="text-xs font-mono tabular-nums text-[var(--color-ink-muted)]">
                Job {activeJob.id} · {activeJob.requestedByName} · Priority: {activeJob.priority}
              </p>
              <h2 className="font-[var(--font-display)] text-2xl font-bold text-[var(--color-ink)]">
                {activeJob.headline}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => onOpenArticle(activeJob.articleId)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[var(--color-ink)] text-[var(--color-paper)] rounded hover:bg-[#2F2A26] whitespace-nowrap shrink-0"
            >
              <FileEdit className="w-3.5 h-3.5" />
              Open in Editor
            </button>
          </div>

          <div className="px-6 py-4 bg-[var(--color-paper)] border-b border-[var(--color-rule)] space-y-2">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[var(--color-ink-muted)]">
              <span>
                Progress: {completedCount} / {activeJob.steps.length} agents completed
              </span>
              <span>{pct}%</span>
            </div>
            <div className="w-full h-1.5 bg-[var(--color-rule)] overflow-hidden">
              <div
                className="h-full bg-[var(--color-ink)] transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {(activeJob.error || streamError) && (
            <div className="mx-6 mt-4 p-3.5 bg-[#FAF1F1] border border-[var(--color-crimson)]/40 text-xs text-[var(--color-crimson)]">
              Pipeline error: {activeJob.error || streamError}
            </div>
          )}

          <div className="divide-y divide-[var(--color-rule)]">
            {activeJob.steps.map((step) => (
              <div key={step.key} className="px-6 py-3.5 flex items-start gap-4">
                <div className="mt-0.5 shrink-0">
                  {step.status === 'completed' && (
                    <CheckCircle2 className="w-4 h-4 text-[#1F6A3B]" aria-label="Completed" />
                  )}
                  {step.status === 'running' && (
                    <Loader2 className="w-4 h-4 text-[var(--color-lapis)] animate-spin" aria-label="Running" />
                  )}
                  {step.status === 'failed' && (
                    <XCircle className="w-4 h-4 text-[var(--color-crimson)]" aria-label="Failed" />
                  )}
                  {step.status === 'pending' && (
                    <Clock className="w-4 h-4 text-[var(--color-ink-muted)]/60" aria-label="Pending" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-[var(--color-ink)]">
                      <span className="font-mono tabular-nums text-xs text-[var(--color-ink-muted)] mr-2">
                        {String(step.agentNumber).padStart(2, '0')}.
                      </span>
                      {step.name}
                    </p>
                    <span className="text-xs font-mono text-[var(--color-ink-muted)]">
                      {step.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--color-ink-muted)] leading-relaxed">
                    {step.summary}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
