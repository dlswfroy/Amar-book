export type DifficultyLevel = 'সহজ' | 'মধ্যমান' | 'কঠিন';

export type QuestionViewMode = 'paper' | 'handnote' | 'combined';

export type EnglishFocusMode =
  | 'both'
  | 'grammar'
  | 'vocabulary'
  | 'comprehension'
  | 'reading'
  | 'writing'
  | 'nirmiti';

export interface HandNoteAnswer {
  coreIdea: string;
  explanation: string;
  bulletPoints: string[];
  memoryTip?: string;
}

export interface CreativeSubQuestion {
  label: 'ক' | 'খ' | 'গ' | 'ঘ';
  cognitiveLevel: 'জ্ঞানমূলক' | 'অনুধাবনমূলক' | 'প্রয়োগমূলক' | 'উচ্চতর দক্ষতা';
  marks: number;
  question: string;
  handNote: HandNoteAnswer;
}

export interface CreativeQuestion {
  id: string;
  number: number;
  difficulty: DifficultyLevel;
  topicTag: string;
  stem: string;
  diagramCaption?: string;
  svgDiagram?: string;
  subQuestions: CreativeSubQuestion[];
}

export interface ShortQuestion {
  id: string;
  number: number;
  difficulty: DifficultyLevel;
  topicTag: string;
  marks: number;
  question: string;
  diagramCaption?: string;
  svgDiagram?: string;
  handNote: HandNoteAnswer;
}

export interface McqQuestion {
  id: string;
  number: number;
  difficulty: DifficultyLevel;
  topicTag: string;
  question: string;
  diagramCaption?: string;
  svgDiagram?: string;
  options: {
    label: 'ক' | 'খ' | 'গ' | 'ঘ';
    text: string;
  }[];
  correctLabel: 'ক' | 'খ' | 'গ' | 'ঘ';
  handNote: HandNoteAnswer;
}

export interface EnglishSpecializedItem {
  id: string;
  number: number;
  category: string;
  subType: string;
  difficulty: DifficultyLevel;
  marks: number;
  instruction: string;
  promptText: string;
  options?: string[];
  correctAnswer: string;
  handNote: HandNoteAnswer;
}

export interface DifficultySummary {
  easyCount: number;
  mediumCount: number;
  hardCount: number;
  easyPercent: number;
  mediumPercent: number;
  hardPercent: number;
  diagramCount: number;
  totalQuestions: number;
  diagramPercent: number;
}

export interface GeneratedQuestionPaper {
  id: string;
  createdAt: string;
  institutionName: string;
  examTitle: string;
  classLevel: string;
  subject: string;
  chapter: string;
  setCode: string;
  duration: string;
  totalMarks: number;
  curriculumNote: string;
  isScience: boolean;
  isMath: boolean;
  isEnglish: boolean;
  summary: DifficultySummary;
  cqQuestions: CreativeQuestion[];
  shortQuestions: ShortQuestion[];
  mcqQuestions: McqQuestion[];
  englishItems: EnglishSpecializedItem[];
  logoDataUrl?: string;
  watermarkText?: string;
  footerText?: string;
  boardStyleMode?: boolean;
}

export type DiagramQuestionType = 'cq' | 'short' | 'mcq';

export interface GeneratePaperRequest {
  institutionName: string;
  examTitle: string;
  classLevel: string;
  subject: string;
  chapter: string;
  setCode: string;
  duration: string;
  cqCount: number;
  shortCount: number;
  mcqCount: number;
  englishItemCount: number;
  englishFocus: EnglishFocusMode;
  englishTopics: string[];
  enableDiagrams: boolean;
  diagramQuestionTypes: DiagramQuestionType[];
  enableEquations: boolean;
  customInstructions: string;
  boardStyleMode?: boolean;
  compactMode?: boolean;
  batchIndex?: number;
  totalBatches?: number;
}

export interface UploadedFilePayload {
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
  previewUrl?: string;
}

export interface SolveFileRequest {
  files: Array<{
    name: string;
    mimeType: string;
    dataBase64: string;
  }>;
  classLevel: string;
  subject: string;
  chapter: string;
  institutionName: string;
  customInstructions: string;
}

export type RegenerateQuestionKind = 'cq' | 'short' | 'mcq' | 'english';

export interface RegenerateSingleRequest {
  kind: RegenerateQuestionKind;
  classLevel: string;
  subject: string;
  chapter: string;
  difficulty?: DifficultyLevel;
  enableDiagrams?: boolean;
  enableEquations?: boolean;
  boardStyleMode?: boolean;
  previousPrompt?: string;
  customInstructions?: string;
}

export interface QuestionBankItem {
  id: string;
  kind: RegenerateQuestionKind;
  classLevel: string;
  subject: string;
  chapter: string;
  difficulty: DifficultyLevel;
  topicTag: string;
  previewText: string;
  payload: CreativeQuestion | ShortQuestion | McqQuestion | EnglishSpecializedItem;
  createdAt: string;
}

export interface QuizMcqItem {
  id: string;
  number: number;
  topicTag: string;
  question: string;
  options: { label: 'ক' | 'খ' | 'গ' | 'ঘ'; text: string }[];
  correctLabel: 'ক' | 'খ' | 'গ' | 'ঘ';
  explanation: string;
  memoryTip?: string;
}

export interface PublishedQuiz {
  id: string;
  ownerId: string;
  paperId: string;
  title: string;
  institutionName: string;
  classLevel: string;
  subject: string;
  chapter: string;
  durationMinutes: number;
  totalMarks: number;
  isPublished: boolean;
  questions: QuizMcqItem[];
  createdAt: string;
}

export interface QuizSubmission {
  id: string;
  quizId: string;
  studentName: string;
  studentRoll: string;
  answers: Record<string, string>;
  score: number;
  totalMarks: number;
  wrongQuestionNumbers: number[];
  submittedAt: string;
}

export interface McqAnswerKeyItem {
  number: number;
  question?: string;
  correctLabel: 'ক' | 'খ' | 'গ' | 'ঘ';
}

export interface ScriptMcqItemResult {
  number: number;
  markedLabel: string;
  correctLabel: string;
  status: 'correct' | 'wrong' | 'blank' | 'multiple' | 'unverified';
}

export interface ScriptMcqEvaluation {
  hasMcq: boolean;
  mcqTotal: number;
  mcqCorrect: number;
  mcqWrong: number;
  mcqBlank: number;
  mcqScore: number;
  mcqItems: ScriptMcqItemResult[];
}

export interface ScriptGradingItem {
  questionLabel: string;
  maxMarks: number;
  awardedMarks: number;
  studentSummary: string;
  feedback: string;
  mistakes: string[];
  correctedAnswer: HandNoteAnswer;
}

export interface ScriptGradingResult {
  studentDetectedName: string;
  detectedRoll?: string;
  detectedClass?: string;
  subject: string;
  totalAwarded: number;
  totalPossible: number;
  gradeSummary: string;
  overallFeedback: string;
  items: ScriptGradingItem[];
  mcqEvaluation?: ScriptMcqEvaluation;
}

export interface OmrQuestionResult {
  number: number;
  detectedLabel: string;
  correctLabel: string;
  status: 'correct' | 'wrong' | 'blank' | 'multiple';
}

export interface OmrCheckResult {
  totalMcq: number;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  score: number;
  percentage: number;
  results: OmrQuestionResult[];
  summaryNote: string;
}

export interface GradingQuestionSet {
  id: string;
  title: string;
  classLevel: string;
  subject: string;
  totalMarks: number;
  questionText: string;
  mcqAnswerKey?: McqAnswerKeyItem[];
  sourceType: 'uploaded' | 'text';
  fileCount: number;
  createdAt: string;
}

export interface GradedScriptRecord {
  id: string;
  classLevel: string;
  subject: string;
  studentRoll: string;
  studentName: string;
  questionId: string;
  questionTitle: string;
  totalAwarded: number;
  totalPossible: number;
  practicalMarks?: number;
  gradeSummary: string;
  overallFeedback: string;
  items: ScriptGradingItem[];
  mcqEvaluation?: ScriptMcqEvaluation;
  createdAt: string;
}

export interface LectureSheetDay {
  id: string;
  date: string; // YYYY-MM-DD
}

export interface LectureSheetCellEntry {
  subject: string;
  price: number;
  paid: number;
}

export interface LectureSheetStudentRow {
  id: string;
  roll: string;
  name: string;
  entries: Record<string, LectureSheetCellEntry>;
}

export interface LectureSheetRecord {
  id: string;
  classLevel: string;
  days: LectureSheetDay[];
  students: LectureSheetStudentRow[];
  createdAt: string;
}

