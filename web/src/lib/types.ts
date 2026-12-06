export type User = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  avatarUrl?: string | null;
  role: "student" | "owner";
  prefs: { memoryEnabled?: boolean; language?: string; studyLevel?: string };
  createdAt?: string;
};

export type Conversation = {
  id: string;
  title: string;
  mode: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
  message_count?: number;
  preview?: string | null;
};

export type Message = {
  id: number;
  role: "user" | "assistant" | "system";
  content: string;
  attachments?: { id: string; name: string; mime?: string }[];
  meta?: Record<string, unknown>;
  created_at: string;
};

export type FileItem = {
  id: string;
  name: string;
  kind: string;
  mime: string;
  size: number;
  folderId: string | null;
  meta?: Record<string, unknown>;
  createdAt: string;
};

export type Folder = {
  id: string;
  name: string;
  parent_id: string | null;
  file_count: number;
  folder_count: number;
  created_at?: string;
};

export type Lesson = {
  id: string;
  title: string;
  status: string;
  stage: string;
  pages: number;
  questionsFound: number;
  questionsSolved: number;
  error?: string | null;
  createdAt: string;
  updatedAt?: string;
  characters?: number;
  contentPreview?: string;
  result?: LessonResult | null;
};

export type SolvedQuestion = {
  id: number;
  question: string;
  source?: string;
  subject?: string;
  difficulty?: string;
  steps: string[];
  finalAnswer: string;
  correctedFinalAnswer?: string;
  verificationNote?: string;
  verified: boolean | null;
  needsInput?: boolean;
};

export type LessonResult = {
  summary: string;
  topics: string[];
  definitions: { term: string; definition: string }[];
  formulas: { name: string; formula: string; when?: string }[];
  questions: SolvedQuestion[];
  examQuestions: string[];
  revisionSheet: string;
  notes: string;
  files: { id: string; name: string }[];
  warnings: string[];
  totalChunks: number;
  processedChunks: number;
  truncated: boolean;
};

export type AppConfig = {
  llmConfigured: boolean;
  googleConfigured: boolean;
  maxUploadMb: number;
  modes: { id: string; label: string; description: string }[];
};
