import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  OnboardingSurveySummaryDTO,
  SurveyFullSummaryDTO,
  SurveyQuestionBriefDTO,
} from './surveyTypes.ts';
import { formatExamDateDisplay } from './satDates.ts';

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY: number };
};

function sanitizeFilename(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 60) || 'survey-report'
  );
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function questionTypeLabel(type: string): string {
  switch (type) {
    case 'single_choice':
      return 'Single Choice';
    case 'multiple_choice':
      return 'Multiple Choice';
    case 'short_text':
      return 'Short Text';
    case 'long_text':
      return 'Long Text';
    case 'rating':
      return '1–5 Rating';
    case 'number':
      return 'Numeric';
    default:
      return type;
  }
}

function formatEmailList(emails?: string[]): string {
  if (!emails || emails.length === 0) return 'None';
  return emails.join(', ');
}

function summarizeBriefRow(b: SurveyQuestionBriefDTO, summary: SurveyFullSummaryDTO): string {
  if (b.answeredCount === 0) return 'No responses yet.';

  if (b.optionStats && b.optionStats.length > 0) {
    return b.optionStats
      .map((opt) => {
        const emails =
          opt.emails && opt.emails.length > 0
            ? opt.emails
            : summary.responses
                .filter((r) => {
                  const ans = r.formattedAnswers.find((a) => a.questionId === b.questionId);
                  if (!ans) return false;
                  if (Array.isArray(ans.rawValue)) {
                    return ans.rawValue.map(String).includes(opt.option);
                  }
                  return String(ans.rawValue ?? '') === opt.option;
                })
                .map((r) => r.email);
        return emails.length > 0
          ? `${opt.option}: ${opt.count} (${opt.pct}%)\n   Emails: ${formatEmailList(emails)}`
          : `${opt.option}: ${opt.count} (${opt.pct}%)`;
      })
      .join('\n');
  }

  if (b.ratingStats) {
    const avgStr = b.ratingStats.average !== null ? `${b.ratingStats.average} / 5.0 avg` : '—';
    const dist = b.ratingStats.distribution
      .filter((d) => d.count > 0)
      .map((d) => {
        const emails =
          d.emails && d.emails.length > 0
            ? d.emails
            : summary.responses
                .filter((r) => {
                  const ans = r.formattedAnswers.find((a) => a.questionId === b.questionId);
                  return ans && Number(ans.rawValue) === d.rating;
                })
                .map((r) => r.email);
        return `${d.rating}★: ${d.count} (${d.pct}%) — ${formatEmailList(emails)}`;
      })
      .join('\n');
    return `${avgStr}${dist ? `\n${dist}` : ''}`;
  }

  if (b.numberStats) {
    const header = `Avg: ${b.numberStats.average ?? '—'} · Median: ${b.numberStats.median ?? '—'} · Range: ${b.numberStats.min ?? '—'}–${b.numberStats.max ?? '—'}`;
    const entries =
      b.numberStats.entries && b.numberStats.entries.length > 0
        ? b.numberStats.entries.map((e) => `• ${e.email}: ${e.value}`).join('\n')
        : summary.responses
            .map((r) => {
              const ans = r.formattedAnswers.find((a) => a.questionId === b.questionId);
              return ans && ans.displayValue !== '—' ? `• ${r.email}: ${ans.displayValue}` : null;
            })
            .filter(Boolean)
            .join('\n');
    return entries ? `${header}\n${entries}` : header;
  }

  if (b.textHighlights && b.textHighlights.length > 0) {
    return b.textHighlights
      .map((h) => `• ${h.email}: ${h.text}`)
      .join('\n');
  }

  return `${b.answeredCount} response(s)`;
}

function addPageFooters(doc: jsPDF, titleText: string) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`SatlyPrep · ${titleText}`, 14, pageHeight - 9);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 14, pageHeight - 9, {
      align: 'right',
    });
  }
}

export function downloadCustomSurveyPdf(summary: SurveyFullSummaryDTO) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(147, 197, 253);
  doc.text('SATLYPREP · ADMIN SURVEY BRIEF & FULL REPORT', 14, 11);

  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  const titleLines = doc.splitTextToSize(summary.survey.title, pageWidth - 28);
  doc.text(titleLines[0] || summary.survey.title, 14, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  const audienceLabel =
    summary.survey.targetAudience === 'all'
      ? 'All Users'
      : summary.survey.targetAudience === 'specific_users'
      ? `Specific Users (${summary.survey.targetUserIds?.length ?? summary.stats.eligibleUsersCount})`
      : 'Students Only';
  const metaLine = [
    `Audience: ${audienceLabel}`,
    `Status: ${summary.survey.isActive ? 'Active' : 'Paused'}`,
    `Exported: ${new Date().toLocaleString()}`,
  ].join('   |   ');
  doc.text(metaLine, 14, 28);

  let cursorY = 42;

  if (summary.survey.description) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85);
    const descLines = doc.splitTextToSize(summary.survey.description, pageWidth - 28);
    doc.text(descLines, 14, cursorY);
    cursorY += descLines.length * 4.8 + 4;
  }

  // KPI Summary Strip
  autoTable(doc, {
    startY: cursorY,
    head: [['Responses', 'Eligible Audience', 'Response Rate', 'Questions', 'Last Submission']],
    body: [
      [
        String(summary.stats.totalResponses),
        String(summary.stats.eligibleUsersCount),
        `${summary.stats.responseRatePct}%`,
        String(summary.survey.questionCount),
        formatDateTime(summary.stats.lastSubmittedAt),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 9.5, fontStyle: 'bold', textColor: [15, 23, 42] },
    margin: { left: 14, right: 14 },
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 20) + 10;

  // Section 1: Brief of Answers (includes respondent emails for every answer)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Brief of Answers (With Respondent Emails)', 14, cursorY);
  cursorY += 4;

  autoTable(doc, {
    startY: cursorY,
    head: [['#', 'Question', 'Type', 'Ans / Skip', 'Answer Summary & Emails']],
    body: summary.questionBriefs.map((b, idx) => [
      `Q${idx + 1}`,
      b.questionText,
      questionTypeLabel(b.questionType),
      `${b.answeredCount} / ${b.skippedCount}`,
      summarizeBriefRow(b, summary),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8.2, textColor: [30, 41, 59], valign: 'top' },
    columnStyles: {
      0: { cellWidth: 10, fontStyle: 'bold' },
      1: { cellWidth: 46 },
      2: { cellWidth: 23 },
      3: { cellWidth: 20, halign: 'center' },
      4: { cellWidth: 83 },
    },
    margin: { left: 14, right: 14 },
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 25) + 10;

  // Section 2: Every Answer Mapped by Question & Email
  if (cursorY > pageHeight - 45) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Full Answer Log by Question & Email', 14, cursorY);
  cursorY += 4;

  if (summary.responses.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text('No student responses have been submitted for this survey yet.', 14, cursorY + 5);
  } else {
    const questionEmailRows: string[][] = [];
    summary.survey.questions.forEach((q, qIdx) => {
      summary.responses.forEach((r) => {
        const ans = r.formattedAnswers.find((a) => a.questionId === q.id);
        questionEmailRows.push([
          `Q${qIdx + 1}`,
          q.questionText,
          r.email,
          r.displayName,
          ans?.displayValue || '—',
        ]);
      });
    });

    autoTable(doc, {
      startY: cursorY,
      head: [['#', 'Question', 'Respondent Email', 'Username', 'Answer']],
      body: questionEmailRows,
      theme: 'grid',
      headStyles: { fillColor: [30, 64, 175], textColor: 255, fontSize: 8.2, fontStyle: 'bold' },
      bodyStyles: { fontSize: 8.2, textColor: [15, 23, 42], valign: 'top' },
      columnStyles: {
        0: { cellWidth: 10, fontStyle: 'bold' },
        1: { cellWidth: 44 },
        2: { cellWidth: 48, fontStyle: 'bold' },
        3: { cellWidth: 28 },
        4: { cellWidth: 52 },
      },
      margin: { left: 14, right: 14 },
    });

    // Section 3: Full Individual Response Dossiers (Grouped by Email)
    doc.addPage();
    cursorY = 18;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(`3. Individual Student Dossiers (${summary.responses.length} Respondents)`, 14, cursorY);
    cursorY += 7;

    for (let idx = 0; idx < summary.responses.length; idx++) {
      const r = summary.responses[idx];
      if (cursorY > pageHeight - 55) {
        doc.addPage();
        cursorY = 18;
      }

      doc.setFillColor(241, 245, 249);
      doc.rect(14, cursorY, pageWidth - 28, 12, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${idx + 1}. ${r.email}  (${r.displayName} · #${r.memberNumber ?? r.userId})`,
        17,
        cursorY + 5
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(71, 85, 105);
      const profileSub = [
        `Role: ${r.role === 'admin' ? 'Admin' : 'Student'}`,
        r.gradeLevel ? `Grade: ${r.gradeLevel}` : null,
        r.targetScore ? `Goal: ${r.targetScore}` : null,
        r.examDate ? `Exam: ${formatExamDateDisplay(r.examDate)}` : null,
        `Submitted: ${formatDateTime(r.submittedAt)}`,
      ]
        .filter(Boolean)
        .join('  ·  ');
      doc.text(profileSub, 17, cursorY + 10);

      cursorY += 14;

      autoTable(doc, {
        startY: cursorY,
        head: [['#', 'Question', 'Respondent Email', 'Answer']],
        body: r.formattedAnswers.map((ans, qIdx) => [
          `Q${qIdx + 1}`,
          ans.questionText,
          r.email,
          ans.displayValue,
        ]),
        theme: 'grid',
        headStyles: { fillColor: [71, 85, 105], textColor: 255, fontSize: 8, fontStyle: 'bold' },
        bodyStyles: { fontSize: 8.3, textColor: [15, 23, 42], valign: 'top' },
        columnStyles: {
          0: { cellWidth: 10, fontStyle: 'bold' },
          1: { cellWidth: 56 },
          2: { cellWidth: 46 },
          3: { cellWidth: 70 },
        },
        margin: { left: 14, right: 14 },
      });

      cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 20) + 8;
    }
  }

  addPageFooters(doc, summary.survey.title);
  doc.save(`${sanitizeFilename(summary.survey.title)}-full-report.pdf`);
}

export function downloadOnboardingSurveyPdf(summary: OnboardingSurveySummaryDTO) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }) as JsPdfWithAutoTable;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(147, 197, 253);
  doc.text('SATLYPREP · STUDENT STUDY ONBOARDING SURVEY REPORT', 14, 10);

  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('Student Profile, Exam Schedule & Score Goals — Full Details by Email', 14, 19);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(`Exported: ${new Date().toLocaleString()}`, 14, 25.5);

  // KPI Strip
  autoTable(doc, {
    startY: 36,
    head: [
      [
        'Total Accounts',
        'Completed',
        'Pending',
        'Completion Rate',
        'Avg Wanted Score',
        'Avg Last Score',
        'Avg Weekly Hrs',
        'Avg Daily Qs',
      ],
    ],
    body: [
      [
        String(summary.stats.totalUsers),
        String(summary.stats.completedCount),
        String(summary.stats.pendingCount),
        `${summary.stats.completionRatePct}%`,
        summary.stats.avgTargetScore !== null ? String(summary.stats.avgTargetScore) : '—',
        summary.stats.avgPreviousScore !== null ? String(summary.stats.avgPreviousScore) : '—',
        summary.stats.avgWeeklyHours !== null ? `${summary.stats.avgWeeklyHours}h` : '—',
        summary.stats.avgDailyGoal !== null ? String(summary.stats.avgDailyGoal) : '—',
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 9.5, fontStyle: 'bold', textColor: [15, 23, 42] },
    margin: { left: 14, right: 14 },
  });

  let cursorY = (doc.lastAutoTable?.finalY ?? 56) + 9;

  // Brief Breakdown Tables (with emails per bucket)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Brief of Answers — Cohort Breakdown (With Respondent Emails)', 14, cursorY);
  cursorY += 4;

  const formatListWithEmails = (
    rows: Array<{ label: string; count: number; pct: number; emails?: string[] }>
  ) =>
    rows.length === 0
      ? '—'
      : rows
          .map((r) =>
            r.emails && r.emails.length > 0
              ? `${r.label}: ${r.count} (${r.pct}%)\n  Emails: ${r.emails.join(', ')}`
              : `${r.label}: ${r.count} (${r.pct}%)`
          )
          .join('\n');

  autoTable(doc, {
    startY: cursorY,
    head: [['Target Exam Dates', 'Focus Section', 'Grade Level', 'Wanted Score Bands']],
    body: [
      [
        formatListWithEmails(summary.breakdowns.examDates),
        formatListWithEmails(summary.breakdowns.focusSections),
        formatListWithEmails(summary.breakdowns.gradeLevels),
        formatListWithEmails(summary.breakdowns.scoreBands),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59], valign: 'top' },
    margin: { left: 14, right: 14 },
  });

  cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 30) + 10;
  if (cursorY > pageHeight - 40) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(`2. Full Student Onboarding Answers by Email (${summary.respondents.length} Users)`, 14, cursorY);
  cursorY += 4;

  autoTable(doc, {
    startY: cursorY,
    head: [
      [
        '#',
        'Email',
        'Username',
        'Status',
        'Next Exam Date',
        'Wanted',
        'Last Score',
        'Grade',
        'Focus',
        'Hrs/Wk',
        'Study Goal Note',
      ],
    ],
    body: summary.respondents.map((r) => [
      `#${r.memberNumber ?? r.userId}`,
      r.email,
      r.displayName,
      r.onboardingCompleted ? 'Completed' : 'Pending',
      r.examDate ? formatExamDateDisplay(r.examDate) : 'Undecided',
      String(r.targetScore),
      r.previousScore ? String(r.previousScore) : '—',
      r.gradeLevel || '—',
      r.focusSection || '—',
      r.weeklyStudyHours ? `${r.weeklyStudyHours}h` : '—',
      r.studyGoal || '—',
    ]),
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8, fontStyle: 'bold' },
    bodyStyles: { fontSize: 8, textColor: [15, 23, 42], valign: 'top' },
    columnStyles: {
      1: { fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  addPageFooters(doc, 'Student Onboarding Study Survey');
  doc.save('satlyprep-student-onboarding-survey-full-report.pdf');
}
