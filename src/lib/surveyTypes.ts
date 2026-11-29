export type SurveyQuestionType =
  | 'single_choice'
  | 'multiple_choice'
  | 'short_text'
  | 'long_text'
  | 'rating'
  | 'number';

export type SurveyTargetAudience = 'students' | 'all' | 'specific_users';

export interface TargetUserSummaryDTO {
  id: number;
  memberNumber: number | null;
  displayName: string;
  email: string;
  role: 'student' | 'admin';
}

export interface SurveyQuestionDTO {
  id: number;
  surveyId: number;
  sortOrder: number;
  questionText: string;
  questionType: SurveyQuestionType;
  optionsJson: string[];
  isRequired: boolean;
}

export interface SurveyListItemDTO {
  id: number;
  title: string;
  description: string;
  targetAudience: SurveyTargetAudience;
  targetUserIds?: number[];
  targetUsers?: TargetUserSummaryDTO[];
  isActive: boolean;
  showAsPopup: boolean;
  allowEdit: boolean;
  createdAt: string;
  updatedAt: string;
  questionCount: number;
  responseCount: number;
  eligibleCount: number;
  questions: SurveyQuestionDTO[];
}

export interface SurveyQuestionBriefDTO {
  questionId: number;
  sortOrder: number;
  questionText: string;
  questionType: SurveyQuestionType;
  isRequired: boolean;
  options: string[];
  answeredCount: number;
  skippedCount: number;
  optionStats?: Array<{
    option: string;
    count: number;
    pct: number;
    emails?: string[];
  }>;
  topOption?: string | null;
  ratingStats?: {
    average: number | null;
    min: number | null;
    max: number | null;
    distribution: Array<{ rating: number; count: number; pct: number; emails?: string[] }>;
  };
  numberStats?: {
    average: number | null;
    median: number | null;
    min: number | null;
    max: number | null;
    entries?: Array<{ email: string; displayName: string; value: number }>;
  };
  textHighlights?: Array<{
    userId: number;
    displayName: string;
    email: string;
    text: string;
    submittedAt: string;
  }>;
}

export interface SurveyResponseDetailDTO {
  id: number;
  surveyId: number;
  userId: number;
  memberNumber: number | null;
  displayName: string;
  email: string;
  role: 'student' | 'admin';
  gradeLevel: string | null;
  examDate: string | null;
  targetScore: number | null;
  submittedAt: string;
  updatedAt: string;
  answersJson: Record<string, string | string[] | number>;
  formattedAnswers: Array<{
    questionId: number;
    questionText: string;
    questionType: SurveyQuestionType;
    displayValue: string;
    rawValue: string | string[] | number | null;
  }>;
}

export interface SurveyFullSummaryDTO {
  survey: SurveyListItemDTO;
  stats: {
    totalResponses: number;
    eligibleUsersCount: number;
    responseRatePct: number;
    lastSubmittedAt: string | null;
  };
  questionBriefs: SurveyQuestionBriefDTO[];
  responses: SurveyResponseDetailDTO[];
}

export interface OnboardingSurveySummaryDTO {
  stats: {
    totalUsers: number;
    studentCount: number;
    completedCount: number;
    pendingCount: number;
    completionRatePct: number;
    avgTargetScore: number | null;
    avgPreviousScore: number | null;
    avgWeeklyHours: number | null;
    avgDailyGoal: number | null;
  };
  breakdowns: {
    examDates: Array<{ label: string; count: number; pct: number; emails?: string[] }>;
    gradeLevels: Array<{ label: string; count: number; pct: number; emails?: string[] }>;
    focusSections: Array<{ label: string; count: number; pct: number; emails?: string[] }>;
    scoreBands: Array<{ label: string; count: number; pct: number; emails?: string[] }>;
  };
  respondents: Array<{
    userId: number;
    memberNumber: number | null;
    displayName: string;
    email: string;
    role: 'student' | 'admin';
    onboardingCompleted: boolean;
    onboardingCompletedAt: string | null;
    examDate: string | null;
    targetScore: number;
    previousScore: number | null;
    gradeLevel: string | null;
    focusSection: string | null;
    dailyQuestionGoal: number;
    weeklyStudyHours: number | null;
    studyGoal: string;
  }>;
}

export interface StudentSurveyItemDTO {
  id: number;
  title: string;
  description: string;
  targetAudience: SurveyTargetAudience;
  isActive: boolean;
  showAsPopup: boolean;
  allowEdit: boolean;
  createdAt: string;
  questions: SurveyQuestionDTO[];
  myResponse: {
    id: number;
    answersJson: Record<string, string | string[] | number>;
    submittedAt: string;
    updatedAt: string;
  } | null;
}
