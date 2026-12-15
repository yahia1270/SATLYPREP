import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Pencil,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  applyMultipleWatermarksToFile,
  type StudentGradeItem,
  type WatermarkedImageResult,
} from '../lib/watermarkImage.ts';
import { WatermarkedGradeImage } from './WatermarkedGradeImage.tsx';
import { ScoreImageRedactor, type RedactionBox } from './ScoreImageRedactor.tsx';
import { checkPublicStudentName } from '../lib/publicStudentName.ts';

interface AdminStudentGradesPanelProps {
  onChanged?: () => void;
  onNotice?: (message: string) => void;
  onError?: (message: string) => void;
}

function parseOptionalScorePart(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < 200 || num > 800) {
    throw new Error('Section scores (R&W and Math) must be whole numbers between 200 and 800.');
  }
  return num;
}

export function AdminStudentGradesPanel({
  onChanged,
  onNotice,
  onError,
}: AdminStudentGradesPanelProps) {
  const { apiFetch } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const editFileInputRef = useRef<HTMLInputElement | null>(null);

  const [grades, setGrades] = useState<StudentGradeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  // New upload form state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [watermarked, setWatermarked] = useState<WatermarkedImageResult | null>(null);
  const [processingImage, setProcessingImage] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [studentName, setStudentName] = useState('');
  const [scoreText, setScoreText] = useState('');
  const [rwScore, setRwScore] = useState('');
  const [mathScore, setMathScore] = useState('');
  const [examSession, setExamSession] = useState('');
  const [caption, setCaption] = useState('');
  const [watermarkStampText, setWatermarkStampText] = useState(
    'SatlyPrep · Student Result'
  );
  const [sortOrder, setSortOrder] = useState('0');
  const [isPublished, setIsPublished] = useState(true);
  const [redactions, setRedactions] = useState<RedactionBox[]>([]);
  const [privacyConfirmed, setPrivacyConfirmed] = useState(false);

  // Edit modal state
  const [editingItem, setEditingItem] = useState<StudentGradeItem | null>(null);
  const [editStudentName, setEditStudentName] = useState('');
  const [editScoreText, setEditScoreText] = useState('');
  const [editRwScore, setEditRwScore] = useState('');
  const [editMathScore, setEditMathScore] = useState('');
  const [editExamSession, setEditExamSession] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [editWatermarkText, setEditWatermarkText] = useState('');
  const [editSortOrder, setEditSortOrder] = useState('0');
  const [editPublished, setEditPublished] = useState(true);
  const [editReplacementImage, setEditReplacementImage] = useState<WatermarkedImageResult | null>(
    null
  );
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<StudentGradeItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const reportError = useCallback(
    (msg: string) => {
      setLocalError(msg);
      onError?.(msg);
    },
    [onError]
  );

  const reportNotice = useCallback(
    (msg: string) => {
      setLocalNotice(msg);
      onNotice?.(msg);
    },
    [onNotice]
  );

  const loadAdminGrades = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ grades: StudentGradeItem[] }>('/api/admin/student-grades');
      setGrades(res.grades || []);
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to load student grades.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, reportError]);

  useEffect(() => {
    void loadAdminGrades();
  }, [loadAdminGrades]);

  // Auto-generate watermarked preview whenever file or watermark parameters change
  useEffect(() => {
    if (!selectedFile) {
      setWatermarked(null);
      return;
    }
    let cancelled = false;
    setProcessingImage(true);
    setLocalError(null);
    applyMultipleWatermarksToFile(selectedFile, {
      primaryText: watermarkStampText,
      studentLabel: studentName,
      examSession,
      redactions,
    })
      .then((result) => {
        if (!cancelled) {
          setWatermarked(result);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setWatermarked(null);
          reportError(err instanceof Error ? err.message : 'Unable to process image.');
        }
      })
      .finally(() => {
        if (!cancelled) setProcessingImage(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFile, watermarkStampText, studentName, examSession, reportError, redactions]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;
    setSelectedFile(file);
    setRedactions([]);
    setPrivacyConfirmed(false);
    setLocalError(null);
  };

  const resetForm = () => {
    setSelectedFile(null);
    setWatermarked(null);
    setStudentName('');
    setScoreText('');
    setRwScore('');
    setMathScore('');
    setExamSession('');
    setCaption('');
    setWatermarkStampText('SatlyPrep · Student Result');
    setSortOrder('0');
    setIsPublished(true);
    setRedactions([]);
    setPrivacyConfirmed(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalNotice(null);

    if (!watermarked) {
      reportError('Please choose a student grade screenshot image first.');
      return;
    }
    if (!privacyConfirmed) {
      reportError(
        'Confirm that the image hides the student’s full name, registration number and other personal data.'
      );
      return;
    }
    const nameCheck = checkPublicStudentName(studentName);
    if (nameCheck) {
      reportError(nameCheck);
      return;
    }

    let parsedRw: number | null = null;
    let parsedMath: number | null = null;
    try {
      parsedRw = parseOptionalScorePart(rwScore);
      parsedMath = parseOptionalScorePart(mathScore);
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Invalid section score.');
      return;
    }

    setUploading(true);
    try {
      await apiFetch<{ grade: StudentGradeItem }>('/api/admin/student-grades', {
        method: 'POST',
        body: JSON.stringify({
          studentName: studentName.trim() || 'SatlyPrep Student',
          scoreText: scoreText.trim(),
          rwScore: parsedRw,
          mathScore: parsedMath,
          examSession: examSession.trim(),
          caption: caption.trim(),
          watermarkStampText:
            watermarkStampText.trim() || 'SatlyPrep · Student Result',
          sortOrder: Number.isFinite(Number(sortOrder)) ? Math.trunc(Number(sortOrder)) : 0,
          isPublished,
          imageDataUrl: watermarked.dataUrl,
          privacyConfirmed: true,
        }),
      });

      resetForm();
      await loadAdminGrades();
      onChanged?.();
      reportNotice('Student grade image watermarked and uploaded.');
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to upload student grade image.');
    } finally {
      setUploading(false);
    }
  };

  const handleToggleVerified = async (item: StudentGradeItem) => {
    const next = !item.isVerifiedPlatformStudent;
    if (
      next &&
      !window.confirm(
        `Confirm that ${item.studentName} is a SatlyPrep student who prepared on the platform before this test (${item.examSession || 'this SAT'})?`
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/api/admin/student-grades/${item.id}/verification`, {
        method: 'PATCH',
        body: JSON.stringify({ isVerifiedPlatformStudent: next }),
      });
      await loadAdminGrades();
      onChanged?.();
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to update verification.');
    }
  };

  const openEditModal = (item: StudentGradeItem) => {
    setEditingItem(item);
    setEditStudentName(item.studentName);
    setEditScoreText(item.scoreText);
    setEditRwScore(item.rwScore ? String(item.rwScore) : '');
    setEditMathScore(item.mathScore ? String(item.mathScore) : '');
    setEditExamSession(item.examSession);
    setEditCaption(item.caption);
    setEditWatermarkText(item.watermarkStampText);
    setEditSortOrder(String(item.sortOrder));
    setEditPublished(item.isPublished);
    setEditReplacementImage(null);
    setLocalError(null);
  };

  const handleEditImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const processed = await applyMultipleWatermarksToFile(file, {
        primaryText: editWatermarkText || 'SatlyPrep · Student Result',
        studentLabel: editStudentName,
        examSession: editExamSession,
      });
      setEditReplacementImage(processed);
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Unable to process replacement image.');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;

    let parsedRw: number | null = null;
    let parsedMath: number | null = null;
    try {
      parsedRw = parseOptionalScorePart(editRwScore);
      parsedMath = parseOptionalScorePart(editMathScore);
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Invalid section score.');
      return;
    }

    const editNameError = checkPublicStudentName(editStudentName);
    if (editNameError) {
      reportError(editNameError);
      return;
    }
    if (
      editReplacementImage &&
      !window.confirm(
        'Before uploading: does the replacement image hide the student’s full name, registration/ID number, date of birth, school and photo?'
      )
    ) {
      return;
    }

    setSavingEdit(true);
    setLocalError(null);
    try {
      await apiFetch(`/api/admin/student-grades/${editingItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          studentName: editStudentName.trim() || 'SatlyPrep Student',
          scoreText: editScoreText.trim(),
          rwScore: parsedRw,
          mathScore: parsedMath,
          examSession: editExamSession.trim(),
          caption: editCaption.trim(),
          watermarkStampText:
            editWatermarkText.trim() || 'SatlyPrep · Student Result',
          sortOrder: Number.isFinite(Number(editSortOrder))
            ? Math.trunc(Number(editSortOrder))
            : 0,
          isPublished: editPublished,
          ...(editReplacementImage
            ? { imageDataUrl: editReplacementImage.dataUrl, privacyConfirmed: true }
            : {}),
        }),
      });
      setEditingItem(null);
      await loadAdminGrades();
      onChanged?.();
      reportNotice('Student grade entry updated.');
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to update student grade.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleTogglePublished = async (item: StudentGradeItem) => {
    setLocalError(null);
    try {
      await apiFetch(`/api/admin/student-grades/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isPublished: !item.isPublished }),
      });
      await loadAdminGrades();
      onChanged?.();
      reportNotice(
        item.isPublished
          ? `Moved "${item.studentName}" to draft.`
          : `Published "${item.studentName}" to Student Results.`
      );
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to update publish status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setLocalError(null);
    try {
      await apiFetch(`/api/admin/student-grades/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const removedName = deleteTarget.studentName;
      setDeleteTarget(null);
      await loadAdminGrades();
      onChanged?.();
      reportNotice(`Deleted "${removedName}".`);
    } catch (err) {
      reportError(err instanceof Error ? err.message : 'Failed to delete student grade.');
    } finally {
      setDeleting(false);
    }
  };

  const computedTotalHint =
    rwScore.trim() && mathScore.trim() && !scoreText.trim()
      ? `${Number(rwScore) + Number(mathScore)}`
      : '';

  return (
    <div className="space-y-6">
      {localError && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs sm:text-sm text-rose-700 dark:text-rose-300">
          {localError}
        </div>
      )}

      {localNotice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{localNotice}</span>
        </div>
      )}

      {/* Upload Form */}
      <form
        onSubmit={handleUploadSubmit}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Upload Student Grade Screenshot
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Images are automatically stamped with 5 baked pixel watermarks (diagonal grid, micro-pattern, center seal, corner stamps, and footer ribbon) plus display overlays.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>Multi-Watermark Protection</span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: File drop + Watermarked live preview */}
          <div className="lg:col-span-5 space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
              id="student-grade-upload-input"
            />

            {!selectedFile ? (
              <label
                htmlFor="student-grade-upload-input"
                className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 hover:border-blue-500 dark:hover:border-blue-500 transition-colors cursor-pointer min-h-[260px] p-6 text-center"
              >
                <div className="h-11 w-11 rounded-xl bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3">
                  <ImagePlus className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Choose score report screenshot
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  PNG, JPEG, or WebP up to 12 MB
                </p>
                <span className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Select Image</span>
                </span>
              </label>
            ) : (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100 dark:bg-slate-950 aspect-[4/3] flex items-center justify-center relative">
                  {processingImage ? (
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Applying multi-layer watermarks...</span>
                    </div>
                  ) : watermarked ? (
                    <WatermarkedGradeImage
                      src={watermarked.dataUrl}
                      alt="Watermarked student grade preview"
                      watermarkText={watermarkStampText}
                      studentName={studentName}
                      examSession={examSession}
                      className="w-full h-full"
                    />
                  ) : null}
                </div>

                <ScoreImageRedactor file={selectedFile} boxes={redactions} onChange={setRedactions} />

                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="truncate">
                    {selectedFile.name}
                    {watermarked
                      ? ` · ${watermarked.width}x${watermarked.height} · ${Math.round(
                          watermarked.estimatedBytes / 1024
                        )} KB`
                      : ''}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <label
                      htmlFor="student-grade-upload-input"
                      className="text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer"
                    >
                      Change
                    </label>
                    <button
                      type="button"
                      onClick={resetForm}
                      className="text-slate-500 dark:text-slate-400 hover:text-rose-600 font-medium"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right: Metadata fields */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Student Name or Initials
                </label>
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. Mariam K."
                  maxLength={80}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Exam Session
                </label>
                <input
                  type="text"
                  value={examSession}
                  onChange={(e) => setExamSession(e.target.value)}
                  placeholder="e.g. March 2026 Digital SAT"
                  maxLength={60}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Reading &amp; Writing (200–800)
                </label>
                <input
                  type="number"
                  min={200}
                  max={800}
                  step={10}
                  value={rwScore}
                  onChange={(e) => setRwScore(e.target.value)}
                  placeholder="760"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Math (200–800)
                </label>
                <input
                  type="number"
                  min={200}
                  max={800}
                  step={10}
                  value={mathScore}
                  onChange={(e) => setMathScore(e.target.value)}
                  placeholder="790"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Total / Display Score
                </label>
                <input
                  type="text"
                  value={scoreText}
                  onChange={(e) => setScoreText(e.target.value)}
                  placeholder={computedTotalHint ? `Auto: ${computedTotalHint}` : 'e.g. 1550 / 1600'}
                  maxLength={40}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Sort Order (lower shows first)
                </label>
                <input
                  type="number"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Primary Watermark Stamp Text
              </label>
              <input
                type="text"
                value={watermarkStampText}
                onChange={(e) => setWatermarkStampText(e.target.value)}
                maxLength={80}
                placeholder="SatlyPrep · Verified Student Result"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Short Highlight / Note (Optional)
              </label>
              <textarea
                rows={2}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={300}
                placeholder="e.g. Improved +190 points in 6 weeks using SatlyPrep Question Bank & FLASH drills."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm resize-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Publish immediately to Student Results</span>
              </label>

              <label className="basis-full inline-flex items-start gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={privacyConfirmed}
                  onChange={(e) => setPrivacyConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>
                  I checked the preview: the student’s full name, registration/ID number, date of birth,
                  school and photo are hidden, and the student agreed to share this result.
                </span>
              </label>

              <button
                type="submit"
                disabled={uploading || processingImage || !watermarked || !privacyConfirmed}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    <span>Upload Watermarked Grade</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Uploaded Items List */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
            Uploaded Student Grade Images ({grades.length})
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {grades.filter((g) => g.isPublished).length} published
          </span>
        </div>

        {loading ? (
          <div className="py-10 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Loading uploaded grade images...</span>
          </div>
        ) : grades.length === 0 ? (
          <div className="py-10 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            No student grade screenshots uploaded yet. Use the form above to upload your first watermarked result.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {grades.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] w-full border-b border-slate-200 dark:border-slate-800">
                  <WatermarkedGradeImage
                    src={item.imageUrl}
                    alt={`${item.studentName} SAT score report`}
                    watermarkText={item.watermarkStampText}
                    studentName={item.studentName}
                    examSession={item.examSession}
                    className="w-full h-full"
                  />
                </div>
                <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {item.studentName}
                      </p>
                      {item.scoreText && (
                        <span className="text-sm font-display font-bold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                          {item.scoreText}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {[
                        item.examSession || null,
                        item.rwScore ? `${item.rwScore} RW` : null,
                        item.mathScore ? `${item.mathScore} Math` : null,
                        item.isPublished ? 'Published' : 'Draft',
                        item.isVerifiedPlatformStudent ? 'Verified SatlyPrep student' : 'Not verified',
                        `Order ${item.sortOrder}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {item.caption && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {item.caption}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleTogglePublished(item)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                    >
                      {item.isPublished ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          <span>Hide</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          <span>Publish</span>
                        </>
                      )}
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleVerified(item)}
                        aria-pressed={Boolean(item.isVerifiedPlatformStudent)}
                        title="Confirm this result belongs to a SatlyPrep student who prepared on the platform"
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                          item.isVerifiedPlatformStudent
                            ? 'border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <ShieldCheck className="h-3 w-3" />
                        <span>{item.isVerifiedPlatformStudent ? 'Verified' : 'Verify'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !savingEdit && setEditingItem(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="modal-panel w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Edit Student Grade Entry
              </h3>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingItem(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Student Name
                </label>
                <input
                  type="text"
                  required
                  value={editStudentName}
                  onChange={(e) => setEditStudentName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Exam Session
                </label>
                <input
                  type="text"
                  value={editExamSession}
                  onChange={(e) => setEditExamSession(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  R&amp;W Score
                </label>
                <input
                  type="number"
                  min={200}
                  max={800}
                  value={editRwScore}
                  onChange={(e) => setEditRwScore(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Math Score
                </label>
                <input
                  type="number"
                  min={200}
                  max={800}
                  value={editMathScore}
                  onChange={(e) => setEditMathScore(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Display Score
                </label>
                <input
                  type="text"
                  value={editScoreText}
                  onChange={(e) => setEditScoreText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Sort Order
                </label>
                <input
                  type="number"
                  value={editSortOrder}
                  onChange={(e) => setEditSortOrder(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Watermark Text
              </label>
              <input
                type="text"
                value={editWatermarkText}
                onChange={(e) => setEditWatermarkText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Caption
              </label>
              <textarea
                rows={2}
                value={editCaption}
                onChange={(e) => setEditCaption(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm resize-none"
              />
            </div>

            <div>
              <input
                ref={editFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleEditImageFile}
                className="hidden"
                id="edit-student-grade-file"
              />
              <label
                htmlFor="edit-student-grade-file"
                className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {editReplacementImage
                    ? 'Replacement image watermarked & ready'
                    : 'Replace image (auto-watermarked)'}
                </span>
              </label>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={editPublished}
                onChange={(e) => setEditPublished(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>Published</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="modal-panel w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
              Delete Student Grade Image?
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              This will permanently remove <span className="font-semibold">{deleteTarget.studentName}</span> from Student Results.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
