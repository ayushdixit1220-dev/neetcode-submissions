import { chatJSON } from "./llm.js";
import { mathVerify } from "./mathEngine.js";
import { generateDocument, parseMarkdown } from "./docgen.js";
import { query } from "../db.js";
import { storeBuffer } from "./storage.js";

const MAX_CHUNKS = Number(process.env.LLM_MAX_CHUNKS || 12);
const CHUNK_SIZE = 14000;

const SOLVER_SYSTEM = `You are the Lesson Understanding and Solving Agent inside AND AI.
You receive one part of a lesson. Read ALL of it. Extract its structure and solve every question that actually appears in this part.

Return ONLY valid JSON with this exact shape:
{
  "topics": ["short topic names"],
  "definitions": [{"term": "term", "definition": "precise definition"}],
  "formulas": [{"name": "formula name", "formula": "LaTeX", "when": "when to use it"}],
  "questions": [
    {
      "question": "the full question text, quoted",
      "source": "exercise" | "example" | "in-text" | "numerical" | "theory",
      "subject": "e.g. Mathematics, Physics, Computer Science",
      "difficulty": "easy" | "medium" | "hard",
      "steps": ["step 1", "step 2"],
      "finalAnswer": "the final answer, with units",
      "mathCheck": {"lhs": "expression", "rhs": "expression"},
      "needsInput": false
    }
  ]
}

Rules:
- Solve every question completely. Use LaTeX for mathematics.
- Only include questions that are literally present in the supplied text. Never invent questions.
- If a question cannot be answered from the supplied text, set needsInput to true and explain what is missing in finalAnswer.
- mathCheck is optional: only add it when the answer is an equality you can express as two SymPy-parsable expressions.
- No commentary outside the JSON.`;

const VERIFY_SYSTEM = `You are the Verification Agent inside AND AI. You receive a list of solved questions.
Independently re-check each solution: recompute arithmetic, check signs, units and logic.
Return ONLY JSON: {"checks":[{"id":0,"correct":true,"correctedFinalAnswer":"","issue":""}]}
Use the same ids you were given. Set correct=false if the final answer is wrong or unsupported, and put the corrected answer in correctedFinalAnswer.`;

const EXTRAS_SYSTEM = `You are the Revision Agent inside AND AI. Given a lesson summary and its solved questions, produce:
{"examQuestions":["important exam-style questions"],"revisionSheet":"a compact Markdown revision sheet with key definitions, formulas in LaTeX, and common mistakes"}
Return ONLY JSON.`;

function chunkText(text, size = CHUNK_SIZE) {
  const paragraphs = String(text).split(/\n{2,}/);
  const chunks = [];
  let current = "";
  for (const paragraph of paragraphs) {
    if ((current + "\n\n" + paragraph).length > size && current) {
      chunks.push(current.trim());
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function buildNotes(result) {
  const parts = [`## Summary\n\n${result.summary || "No summary was produced."}`];
  if (result.topics?.length) parts.push(`## Key topics\n\n${result.topics.map((t) => `- ${t}`).join("\n")}`);
  if (result.definitions?.length) {
    parts.push(
      `## Definitions\n\n| Term | Definition |\n| --- | --- |\n${result.definitions
        .map((d) => `| ${d.term} | ${d.definition} |`)
        .join("\n")}`,
    );
  }
  if (result.formulas?.length) {
    parts.push(
      `## Formulas\n\n| Name | Formula | When to use |\n| --- | --- | --- |\n${result.formulas
        .map((f) => `| ${f.name} | $${f.formula}$ | ${f.when || ""} |`)
        .join("\n")}`,
    );
  }
  if (result.questions?.length) {
    parts.push(
      `## Solved questions\n\n${result.questions
        .map(
          (q, index) =>
            `### Q${index + 1}. ${q.question}\n\n${(q.steps || []).map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\n**Final answer:** ${q.finalAnswer}${
              q.verified === true ? " ✅ verified" : q.verified === false ? " ⚠️ needs review" : ""
            }`,
        )
        .join("\n\n")}`,
    );
  }
  if (result.revisionSheet) parts.push(`## Revision sheet\n\n${result.revisionSheet}`);
  return parts.join("\n\n");
}

function buildAnswersMarkdown(lessonTitle, result) {
  return `# ${lessonTitle} — solved questions\n\n${(result.questions || [])
    .map(
      (q, index) =>
        `## Question ${index + 1}\n\n${q.question}\n\n**Subject:** ${q.subject || "General"} · **Difficulty:** ${q.difficulty || "medium"}\n\n### Working\n\n${(q.steps || [])
          .map((s, i) => `${i + 1}. ${s}`)
          .join("\n")}\n\n### Final answer\n\n${q.finalAnswer}\n\n${q.verified === true ? "Verified by the AND AI verification agent." : "Not independently verified."}`,
    )
    .join("\n\n---\n\n")}`;
}

async function ensureLessonFolder(userId) {
  const { rows } = await query(`select id from folders where user_id = $1 and lower(name) = lower($2) limit 1`, [
    userId,
    "AND AI Lessons",
  ]);
  if (rows[0]) return rows[0].id;
  const { rows: created } = await query(`insert into folders (user_id, name) values ($1, $2) returning id`, [
    userId,
    "AND AI Lessons",
  ]);
  return created[0].id;
}

async function saveGeneratedFile(userId, folderId, { format, title, content, name }) {
  const { buffer, extension, mime } = await generateDocument({ format, title, content });
  const filename = `${name}${extension}`;
  const stored = storeBuffer(userId, buffer, filename);
  const { rows } = await query(
    `insert into files (user_id, folder_id, name, kind, mime, size, storage_path, meta)
     values ($1, $2, $3, 'generated', $4, $5, $6, $7) returning id, name, size`,
    [userId, folderId, filename, mime, stored.size, stored.storagePath, JSON.stringify({ format, title })],
  );
  return rows[0];
}

export async function runLessonPipeline({ lesson, user, onProgress }) {
  const content = lesson.content || "";
  if (!content.trim()) throw new Error("This lesson has no readable text to work with.");

  const chunks = chunkText(content);
  const processed = chunks.slice(0, MAX_CHUNKS);
  const truncated = chunks.length > processed.length;

  const result = {
    summary: "",
    topics: [],
    definitions: [],
    formulas: [],
    questions: [],
    examQuestions: [],
    revisionSheet: "",
    notes: "",
    files: [],
    totalChunks: chunks.length,
    processedChunks: processed.length,
    truncated,
    warnings: [],
  };
  if (truncated) {
    result.warnings.push(
      `The lesson was split into ${chunks.length} parts and the first ${processed.length} were solved in this run. Ask for the remaining parts to continue.`,
    );
  }

  const topicSet = new Set();
  const definitionMap = new Map();
  const formulaMap = new Map();

  for (let index = 0; index < processed.length; index += 1) {
    onProgress({
      stage: index === 0 ? "understanding" : "solving",
      message: `Solving part ${index + 1} of ${processed.length}`,
      pagesProcessed: lesson.pages || 0,
      questionsFound: result.questions.length,
      questionsSolved: result.questions.length,
    });

    const data = await chatJSON({
      messages: [
        { role: "system", content: SOLVER_SYSTEM },
        { role: "user", content: `Lesson part ${index + 1} of ${processed.length}:\n\n${processed[index]}` },
      ],
      maxTokens: 3500,
    });

    (data.topics || []).forEach((topic) => topicSet.add(String(topic)));
    (data.definitions || []).forEach((definition) => {
      if (definition?.term) definitionMap.set(String(definition.term).toLowerCase(), definition);
    });
    (data.formulas || []).forEach((formula) => {
      if (formula?.name) formulaMap.set(String(formula.name).toLowerCase(), formula);
    });
    (data.questions || []).forEach((question) => {
      if (!question?.question) return;
      result.questions.push({
        id: result.questions.length,
        page: null,
        question: String(question.question),
        source: question.source || "exercise",
        subject: question.subject || "General",
        difficulty: question.difficulty || "medium",
        steps: Array.isArray(question.steps) ? question.steps.map(String) : [],
        finalAnswer: String(question.finalAnswer || ""),
        needsInput: Boolean(question.needsInput),
        mathCheck: question.mathCheck || null,
        verified: null,
      });
    });

    onProgress({
      stage: "solving",
      message: `Solved part ${index + 1} of ${processed.length}`,
      pagesProcessed: lesson.pages || 0,
      questionsFound: result.questions.length,
      questionsSolved: result.questions.length,
    });
  }

  result.topics = [...topicSet];
  result.definitions = [...definitionMap.values()];
  result.formulas = [...formulaMap.values()];
  result.summary = `${result.questions.length} question${result.questions.length === 1 ? "" : "s"} found across ${
    result.topics.length
  } topic${result.topics.length === 1 ? "" : "s"}.`;

  // Symbolic verification where the solver supplied an equality.
  for (const question of result.questions) {
    if (!question.mathCheck?.lhs || !question.mathCheck?.rhs) continue;
    try {
      const check = await mathVerify(question.mathCheck.lhs, question.mathCheck.rhs);
      question.verified = Boolean(check.equal);
      if (!check.equal) question.verificationNote = "The symbolic engine could not confirm this equality.";
    } catch {
      /* leave unverified */
    }
  }

  // Independent review pass for the remaining answers.
  const needsReview = result.questions.filter((q) => q.verified === null).slice(0, 30);
  if (needsReview.length) {
    onProgress({ stage: "verifying", message: `Verifying ${needsReview.length} answers` });
    try {
      const payload = needsReview.map((q) => ({
        id: q.id,
        question: q.question,
        steps: q.steps,
        finalAnswer: q.finalAnswer,
      }));
      const check = await chatJSON({
        messages: [
          { role: "system", content: VERIFY_SYSTEM },
          { role: "user", content: JSON.stringify(payload) },
        ],
        maxTokens: 3000,
      });
      for (const entry of check.checks || []) {
        const target = result.questions.find((q) => q.id === Number(entry.id));
        if (!target) continue;
        target.verified = Boolean(entry.correct);
        if (entry.correctedFinalAnswer) target.correctedFinalAnswer = entry.correctedFinalAnswer;
        if (entry.issue) target.verificationNote = String(entry.issue);
      }
    } catch (error) {
      result.warnings.push(`The verification pass could not finish: ${error.message}`);
    }
  }

  onProgress({ stage: "verifying", message: "Building revision material" });
  try {
    const extras = await chatJSON({
      messages: [
        { role: "system", content: EXTRAS_SYSTEM },
        {
          role: "user",
          content: JSON.stringify({
            topics: result.topics,
            definitions: result.definitions.slice(0, 40),
            formulas: result.formulas.slice(0, 40),
            questions: result.questions.map((q) => ({ question: q.question, finalAnswer: q.finalAnswer })),
          }),
        },
      ],
      maxTokens: 2500,
    });
    result.examQuestions = (extras.examQuestions || []).map(String);
    result.revisionSheet = String(extras.revisionSheet || "");
  } catch (error) {
    result.warnings.push(`Revision material could not be generated: ${error.message}`);
  }

  result.notes = buildNotes(result);

  onProgress({ stage: "generating", message: "Generating study files" });
  const folderId = await ensureLessonFolder(user.id);
  const safeTitle = lesson.title.replace(/[^\w\s-]/g, "").trim().slice(0, 60) || "Lesson";
  try {
    const studyPack = await saveGeneratedFile(user.id, folderId, {
      format: "pdf",
      title: `${lesson.title} — Study Pack`,
      content: `# ${lesson.title}\n\n${result.notes}`,
      name: `${safeTitle} - Study Pack`,
    });
    result.files.push(studyPack);
  } catch (error) {
    result.warnings.push(`The study pack PDF could not be generated: ${error.message}`);
  }
  if (result.questions.length) {
    try {
      const answers = await saveGeneratedFile(user.id, folderId, {
        format: "docx",
        title: `${lesson.title} — Solved Questions`,
        content: buildAnswersMarkdown(lesson.title, result),
        name: `${safeTitle} - Solved Questions`,
      });
      result.files.push(answers);
    } catch (error) {
      result.warnings.push(`The answers DOCX could not be generated: ${error.message}`);
    }
  }

  return result;
}

export { parseMarkdown };
