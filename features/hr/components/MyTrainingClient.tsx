'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
} from 'lucide-react';
import { useWorkspace } from '@/features/providers';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/common/Modal';
import {
  getMyTrainingPortalAction,
  submitSelfTrainingAssessmentAction,
  updateSelfTrainingProgressAction,
} from '../actions/training.actions';
import type {
  TrainingAssignmentDTO,
  TrainingCertificateDTO,
} from '../types';
import { cn } from '@/lib/utils';

export function MyTrainingClient() {
  const { pushToast } = useWorkspace();
  const [assignments, setAssignments] = useState<TrainingAssignmentDTO[]>([]);
  const [certificates, setCertificates] = useState<TrainingCertificateDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [assessmentTarget, setAssessmentTarget] =
    useState<TrainingAssignmentDTO | null>(null);
  const [scoreInput, setScoreInput] = useState('85');
  const [submissionNotes, setSubmissionNotes] = useState('');

  const reload = useCallback(async () => {
    const res = await getMyTrainingPortalAction();
    setLoading(false);
    if (res.ok) {
      setAssignments(res.data.assignments);
      setCertificates(res.data.certificates);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void getMyTrainingPortalAction().then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok) {
        setAssignments(res.data.assignments);
        setCertificates(res.data.certificates);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleProgress = async (
    assignment: TrainingAssignmentDTO,
    progressPct: number,
    note: string
  ) => {
    setBusyId(assignment.id);
    const res = await updateSelfTrainingProgressAction({
      assignmentId: assignment.id,
      progressPct,
      activityNote: note,
    });
    setBusyId(null);
    if (!res.ok) {
      pushToast({ title: 'Update failed', description: res.error, variant: 'danger' });
      return;
    }
    pushToast({
      title:
        res.data.status === 'COMPLETED'
          ? 'Course completed & certificate issued!'
          : 'Learning progress saved',
      variant: 'success',
    });
    await reload();
  };

  const handleSubmitAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assessmentTarget) return;
    setBusyId(assessmentTarget.id);
    const res = await submitSelfTrainingAssessmentAction({
      assignmentId: assessmentTarget.id,
      score: Number(scoreInput),
      submissionNotes,
    });
    setBusyId(null);
    if (!res.ok) {
      pushToast({
        title: 'Assessment submission failed',
        description: res.error,
        variant: 'danger',
      });
      return;
    }
    pushToast({
      title:
        res.data.status === 'COMPLETED'
          ? 'Assessment passed! Certificate generated.'
          : 'Assessment recorded — passing score not yet met.',
      variant: res.data.status === 'COMPLETED' ? 'success' : 'warning',
    });
    setAssessmentTarget(null);
    await reload();
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">
        Loading your training portal...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Training & Certifications"
        subtitle="Access assigned enablement courses, update learning progress, complete assessments, and download completion records."
      />

      {/* Certificates Strip */}
      {certificates.length > 0 && (
        <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-emerald-800">
            <Award className="h-4 w-4 text-emerald-600" />
            Earned Training Certificates ({certificates.length})
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {certificates.map((cert) => (
              <div
                key={cert.id}
                className="rounded-xl border border-emerald-200 bg-white p-3.5 text-xs space-y-1"
              >
                <div className="font-mono text-[11px] font-bold text-emerald-700">
                  {cert.certificateNumber}
                </div>
                <div className="font-bold text-slate-900">{cert.courseTitle}</div>
                <div className="text-[11px] text-slate-500">
                  Issued {cert.issuedAt.slice(0, 10)}
                  {cert.expiresAt ? ` · Valid until ${cert.expiresAt}` : ''}
                </div>
                {cert.score !== null && (
                  <div className="text-[11px] font-medium text-slate-700">
                    Score: {cert.score}/100
                  </div>
                )}
                {cert.documentId && (
                  <a
                    href={`/api/hr/documents/${cert.documentId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 pt-1 text-[11px] font-semibold text-[#5249C9] hover:underline"
                  >
                    Download Certificate File
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Assigned Courses */}
      {assignments.length === 0 ? (
        <EmptyState
          icon={<GraduationCap className="h-6 w-6" />}
          title="No training courses assigned yet"
          description="Courses assigned to you, your team, or your department will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {assignments.map((assign) => (
            <div
              key={assign.id}
              className="rounded-2xl border border-slate-200/90 bg-white p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#5249C9]">
                      {assign.courseCode}
                    </span>
                    <h3 className="text-sm font-bold text-slate-900">
                      {assign.courseTitle}
                    </h3>
                    {assign.isMandatory && (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                        Mandatory
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-slate-500">
                    <span>{assign.courseCategory}</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {assign.estimatedMinutes} min
                    </span>
                    {assign.dueDate && (
                      <span
                        className={cn(
                          assign.isOverdue ? 'font-semibold text-rose-600' : ''
                        )}
                      >
                        Due: {assign.dueDate}
                      </span>
                    )}
                  </div>
                </div>
                <span
                  className={cn(
                    'rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                    assign.status === 'COMPLETED'
                      ? 'bg-emerald-50 text-emerald-700'
                      : assign.status === 'FAILED'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-indigo-50 text-[#5249C9]'
                  )}
                >
                  {assign.status}
                </span>
              </div>

              {assign.materialUrl && (
                <a
                  href={assign.materialUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-[#5249C9] hover:bg-indigo-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {assign.materialTitle || 'Open Learning Materials'}
                </a>
              )}

              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-500">Progress</span>
                  <span className="font-semibold text-slate-800">
                    {assign.progressPct}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#635BDB] transition-all"
                    style={{ width: `${assign.progressPct}%` }}
                  />
                </div>
              </div>

              {assign.reviewerFeedback && (
                <div className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                  <strong>Trainer Feedback:</strong> {assign.reviewerFeedback}
                </div>
              )}

              {assign.status !== 'COMPLETED' && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                  {assign.progressPct < 50 && (
                    <button
                      type="button"
                      disabled={busyId === assign.id}
                      onClick={() =>
                        handleProgress(assign, 50, 'Reviewed training materials (50%)')
                      }
                      className="h-8 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Mark 50% Done
                    </button>
                  )}
                  {!assign.hasAssessment ? (
                    <button
                      type="button"
                      disabled={busyId === assign.id}
                      onClick={() =>
                        handleProgress(
                          assign,
                          100,
                          'Completed all learning activities'
                        )
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#635BDB] px-3 text-xs font-semibold text-white hover:bg-[#5249C9]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Course Complete
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === assign.id}
                      onClick={() => {
                        setAssessmentTarget(assign);
                        setScoreInput('85');
                        setSubmissionNotes('');
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#635BDB] px-3 text-xs font-semibold text-white hover:bg-[#5249C9]"
                    >
                      <GraduationCap className="h-3.5 w-3.5" />
                      Submit Assessment (Pass: {assign.passingScore ?? 70}%)
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(assessmentTarget)}
        onClose={() => setAssessmentTarget(null)}
        title={`Submit Assessment — ${assessmentTarget?.courseTitle ?? ''}`}
        subtitle={`Passing score required: ${assessmentTarget?.passingScore ?? 70}%`}
        maxWidth="460px"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAssessmentTarget(null)}
              className="h-9 rounded-[10px] border border-slate-200 px-4 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="self-assessment-form"
              disabled={busyId === assessmentTarget?.id}
              className="h-9 rounded-[10px] bg-[#635BDB] px-4 text-xs font-semibold text-white"
            >
              Submit Assessment
            </button>
          </>
        }
      >
        <form
          id="self-assessment-form"
          onSubmit={handleSubmitAssessment}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Score Achieved (0–100)
            </label>
            <input
              type="number"
              required
              min={0}
              max={100}
              value={scoreInput}
              onChange={(e) => setScoreInput(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Completion Summary / Notes
            </label>
            <textarea
              rows={3}
              value={submissionNotes}
              onChange={(e) => setSubmissionNotes(e.target.value)}
              placeholder="Summarize key takeaways or exercise link..."
              className="w-full rounded-[10px] border border-slate-200 p-2.5 text-sm"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
