'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Award, CheckCircle2, FileText } from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import {
  getTrainingAssignmentDetailAction,
  reviewTrainingCompletionAction,
} from '../actions/training.actions';
import type {
  HrAccessContextDTO,
  TrainingAssignmentDetailDTO,
} from '../types';

export function HrTrainingDetailClient({
  context,
  assignmentId,
}: {
  context: HrAccessContextDTO;
  assignmentId: string;
}) {
  const { pushToast } = useWorkspace();
  const [detail, setDetail] = useState<TrainingAssignmentDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<'COMPLETED' | 'FAILED' | 'IN_PROGRESS'>(
    'COMPLETED'
  );
  const [score, setScore] = useState('');
  const [reviewerFeedback, setReviewerFeedback] = useState('');
  const [certificateDocumentId, setCertificateDocumentId] = useState('');
  const [certificateNotes, setCertificateNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reload = useCallback(async () => {
    const res = await getTrainingAssignmentDetailAction(assignmentId);
    setLoading(false);
    if (res.ok) {
      setDetail(res.data);
    }
  }, [assignmentId]);

  useEffect(() => {
    let active = true;
    void getTrainingAssignmentDetailAction(assignmentId).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setDetail(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, [assignmentId]);

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await reviewTrainingCompletionAction({
      assignmentId,
      status,
      score: score ? Number(score) : null,
      reviewerFeedback,
      certificateDocumentId: certificateDocumentId || null,
      certificateNotes,
    });
    setSubmitting(false);

    if (!res.ok) {
      pushToast({ title: 'Review failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title: 'Training record & certificate updated',
      variant: 'success',
    });
    await reload();
  };

  if (loading || !detail) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">
        {loading ? 'Loading training dossier...' : 'Training record not found.'}
      </div>
    );
  }

  const { assignment, course, progressLogs, assessments, employeeDocuments } =
    detail;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${course.courseCode} — ${assignment.employeeName}`}
        subtitle={`${course.title} · ${assignment.departmentName} · ${course.estimatedMinutes} min`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/hr/training"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Training
            </Link>
            <Link
              href={`/hr/documents/${assignment.employeeId}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
            >
              <FileText className="h-3.5 w-3.5" />
              Employee Documents ({employeeDocuments.length})
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] text-slate-400">Status</div>
          <div className="mt-1 text-base font-bold text-slate-900">
            {assignment.status}
          </div>
          <div className="text-xs text-slate-500">
            Progress: {assignment.progressPct}%
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] text-slate-400">Latest Score</div>
          <div className="mt-1 text-base font-bold text-[#5249C9]">
            {assignment.latestScore !== null ? `${assignment.latestScore}/100` : '—'}
          </div>
          <div className="text-xs text-slate-500">
            Pass threshold: {course.passingScore ? `${course.passingScore}%` : 'N/A'}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] text-slate-400">Due Date</div>
          <div className="mt-1 text-base font-bold text-slate-900">
            {assignment.dueDate || 'Flexible'}
          </div>
          <div className="text-xs text-slate-500">
            Trainer: {assignment.trainerName || 'HR / Self-paced'}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-[11px] text-slate-400">Certificate</div>
          {assignment.certificate ? (
            <div className="mt-1 space-y-0.5">
              <div className="flex items-center gap-1 text-xs font-bold text-emerald-700">
                <Award className="h-4 w-4" />
                {assignment.certificate.certificateNumber}
              </div>
              <div className="text-[11px] text-slate-500">
                Issued {assignment.certificate.issuedAt.slice(0, 10)}
                {assignment.certificate.expiresAt
                  ? ` · Expires ${assignment.certificate.expiresAt}`
                  : ''}
              </div>
            </div>
          ) : (
            <div className="mt-1 text-xs text-slate-500">Not issued yet</div>
          )}
        </div>
      </div>

      {/* Review & Certificate Form */}
      {context.canCompleteTraining && (
        <form
          onSubmit={handleReviewSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 text-xs"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Verify Completion &amp; Issue Certificate
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Completion Decision
              </label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(
                    e.target.value as 'COMPLETED' | 'FAILED' | 'IN_PROGRESS'
                  )
                }
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="COMPLETED">Completed &amp; Issue Certificate</option>
                <option value="IN_PROGRESS">Keep In Progress</option>
                <option value="FAILED">Mark Failed / Retake Required</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Verified Score (0-100)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={score}
                onChange={(e) => setScore(e.target.value)}
                placeholder="Optional score"
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Attach Certificate File (Employee Documents)
              </label>
              <select
                value={certificateDocumentId}
                onChange={(e) => setCertificateDocumentId(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-slate-200 bg-white px-2.5 text-sm"
              >
                <option value="">No external file attached</option>
                {employeeDocuments.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title} ({doc.category})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Trainer / Reviewer Feedback
              </label>
              <input
                type="text"
                value={reviewerFeedback}
                onChange={(e) => setReviewerFeedback(e.target.value)}
                placeholder="Assessment feedback..."
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Certificate Notes
              </label>
              <input
                type="text"
                value={certificateNotes}
                onChange={(e) => setCertificateNotes(e.target.value)}
                placeholder="Optional credential note..."
                className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white hover:bg-[#5249C9] disabled:opacity-50"
          >
            {submitting ? 'Saving...' : 'Save Review & Issue Certificate'}
          </button>
        </form>
      )}

      {/* Activity & Assessment History */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
            Progress History ({progressLogs.length})
          </h3>
          {progressLogs.length === 0 ? (
            <div className="text-xs text-slate-400">No activity recorded yet.</div>
          ) : (
            <div className="space-y-2">
              {progressLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                >
                  <div className="flex justify-between font-semibold text-slate-800">
                    <span>{log.progressPct}% completed</span>
                    <span className="text-[11px] text-slate-400">
                      {log.createdAt.slice(0, 10)}
                    </span>
                  </div>
                  {log.activityNote && (
                    <div className="mt-0.5 text-[11px] text-slate-600">
                      {log.activityNote}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
            Assessment Attempts ({assessments.length})
          </h3>
          {assessments.length === 0 ? (
            <div className="text-xs text-slate-400">No assessment submissions yet.</div>
          ) : (
            <div className="space-y-2">
              {assessments.map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                >
                  <div className="flex justify-between font-semibold">
                    <span className={a.passed ? 'text-emerald-700' : 'text-rose-700'}>
                      Score: {a.score}/{a.maxScore} ({a.passed ? 'Passed' : 'Failed'})
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {a.submittedAt.slice(0, 10)}
                    </span>
                  </div>
                  {a.submissionNotes && (
                    <div className="mt-0.5 text-[11px] text-slate-600">
                      {a.submissionNotes}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
