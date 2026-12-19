import { z } from "zod";
import { parseMarkup, summarizeMarkup } from "@/lib/engine/markup";
import { richTextsOf } from "@/lib/engine/public";
import { FILE_TYPES, type CaseFile, type FileType, type GameConfig } from "@/lib/engine/schema";

/**
 * The case builder's working copy of a case, and how it turns into a case file and back.
 *
 * The draft is not the case format. It keeps what a form needs: a stable key
 * for every list item, text boxes that may still be empty, and comma separated
 * lists as the writer typed them. buildCase() turns it into the real format
 * (the one in content/cases), and caseToDraft() reads a case file back in.
 * Nothing here touches React or the browser.
 */

// ---------------------------------------------------------------------------
// The draft
// ---------------------------------------------------------------------------

const fileBase = {
  /** Stable React key. Never written to the case file. */
  key: z.string(),
  /** Whether the file's block is open in the editor. */
  open: z.boolean(),
  id: z.string(),
  title: z.string(),
  timestamp: z.string(),
  locked: z.boolean(),
  /** Unlock keywords as typed, comma separated. Only written out while the file is locked. */
  keywords: z.string(),
  watermark: z.string(),
};

const draftFileSchema = z.discriminatedUnion("type", [
  z.object({
    ...fileBase,
    type: z.literal("email"),
    from: z.string(),
    to: z.string(),
    subject: z.string(),
    body: z.string(),
  }),
  z.object({
    ...fileBase,
    type: z.literal("chat"),
    channel: z.string(),
    messages: z.array(z.object({ key: z.string(), author: z.string(), time: z.string(), text: z.string() })),
  }),
  z.object({ ...fileBase, type: z.literal("cctv"), camera: z.string(), image: z.string(), caption: z.string() }),
  z.object({
    ...fileBase,
    type: z.literal("voicemail"),
    from: z.string(),
    to: z.string(),
    duration: z.string(),
    transcript: z.string(),
    audio: z.string(),
  }),
  z.object({
    ...fileBase,
    type: z.literal("log"),
    /** Column names as typed, comma separated. */
    columns: z.string(),
    rows: z.array(z.object({ key: z.string(), cells: z.array(z.string()) })),
  }),
  z.object({ ...fileBase, type: z.literal("memo"), body: z.string() }),
]);

const hintExtraSchema = z.object({ title: z.string(), icon: z.string() });

const draftSchema = z.object({
  v: z.literal(1),
  id: z.string(),
  title: z.string(),
  tier: z.string(),
  /** Seconds as typed. Empty means "use the tier's time". */
  timeLimit: z.string(),
  briefing: z.string(),
  draft: z.boolean(),
  files: z.array(draftFileSchema),
  hints: z.tuple([z.string(), z.string(), z.string()]),
  /**
   * The title and picture of each hint, kept as loaded so a case file comes back whole.
   * The form edits the hint text only. Absent when no hint has a title or a picture.
   */
  hintExtras: z.tuple([hintExtraSchema, hintExtraSchema, hintExtraSchema]).optional(),
  questions: z.array(
    z.object({
      key: z.string(),
      id: z.string(),
      prompt: z.string(),
      options: z.array(z.object({ key: z.string(), text: z.string() })),
      /** Key of the option that is the right answer, or "" for none yet. */
      answerKey: z.string(),
    }),
  ),
  /** Contradictions. `a` and `b` are claim ids, or "" while not chosen. */
  pairs: z.array(
    z.object({ key: z.string(), a: z.string(), b: z.string(), required: z.boolean(), note: z.string() }),
  ),
  /** Redaction id to its accepted answers as typed, comma separated. */
  redactionAnswers: z.record(z.string(), z.string()),
  explanation: z.string(),
  closing: z.string(),
});

export type Draft = z.infer<typeof draftSchema>;
export type DraftFile = z.infer<typeof draftFileSchema>;
export type DraftFileOf<T extends FileType> = Extract<DraftFile, { type: T }>;
export type DraftMessage = DraftFileOf<"chat">["messages"][number];
export type DraftRow = DraftFileOf<"log">["rows"][number];
export type DraftQuestion = Draft["questions"][number];
export type DraftOption = DraftQuestion["options"][number];
export type DraftPair = Draft["pairs"][number];

type Editable<T> = Partial<Omit<T, "key" | "type">>;

/** Any fields of a file to change. The file's type and key never change. */
export type FilePatch = Editable<DraftFileOf<"email">> &
  Editable<DraftFileOf<"chat">> &
  Editable<DraftFileOf<"cctv">> &
  Editable<DraftFileOf<"voicemail">> &
  Editable<DraftFileOf<"log">> &
  Editable<DraftFileOf<"memo">>;

export function blankDraft(config: GameConfig): Draft {
  return {
    v: 1,
    id: "",
    title: "",
    tier: config.tiers[0]?.id ?? "",
    timeLimit: "",
    briefing: "",
    draft: false,
    files: [],
    hints: ["", "", ""],
    questions: [],
    pairs: [],
    redactionAnswers: {},
    explanation: "",
    closing: "",
  };
}

/** True when nothing has been written yet, so replacing the draft loses nothing. */
export function isBlank(draft: Draft): boolean {
  return (
    draft.id === "" &&
    draft.title === "" &&
    draft.timeLimit === "" &&
    draft.briefing === "" &&
    draft.files.length === 0 &&
    draft.hints.every((hint) => hint === "") &&
    draft.questions.length === 0 &&
    draft.pairs.length === 0 &&
    draft.explanation === "" &&
    draft.closing === ""
  );
}

/** Reads a draft saved by an earlier visit. Anything that does not fit is ignored. */
export function reviveDraft(stored: unknown): Draft | null {
  const parsed = draftSchema.safeParse(stored);
  return parsed.success ? parsed.data : null;
}

// ---------------------------------------------------------------------------
// Keys and ids
// ---------------------------------------------------------------------------

export type KeyMaker = () => string;

/** A fresh seed for keyMaker. Call it from an event handler, never while rendering. */
export function newSeed(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Hands out list keys that are unique for one seed. */
export function keyMaker(seed: string): KeyMaker {
  let n = 0;
  return () => `${seed}.${(n++).toString(36)}`;
}

function firstFree(prefix: string, used: ReadonlySet<string>, width = 1): string {
  for (let n = 1; ; n += 1) {
    const id = `${prefix}${String(n).padStart(width, "0")}`;
    if (!used.has(id)) return id;
  }
}

/** Own text of a record, or "". Ids are typed by people, so "constructor" must not reach Object. */
function ownText(record: Record<string, string>, id: string): string {
  return Object.hasOwn(record, id) ? record[id] : "";
}

export function splitList(text: string): string[] {
  return text
    .split(",")
    .map((piece) => piece.trim())
    .filter((piece) => piece !== "");
}

// ---------------------------------------------------------------------------
// New files
// ---------------------------------------------------------------------------

const ID_PREFIX: Record<FileType, string> = {
  email: "EMAIL_",
  chat: "CHAT_",
  cctv: "CCTV_",
  voicemail: "VM_",
  log: "LOG_",
  memo: "MEMO_",
};

/** A filled-in starting point for one file type. Tokens only: claims and redactions are added by hand. */
export function newFile(type: FileType, usedIds: ReadonlySet<string>, seed: string): DraftFile {
  const key = keyMaker(seed);
  const base = {
    key: key(),
    open: true,
    id: firstFree(ID_PREFIX[type], usedIds, 2),
    timestamp: "9:00 AM",
    locked: false,
    keywords: "",
    watermark: "",
  };
  switch (type) {
    case "email":
      return {
        ...base,
        type,
        title: "Untitled email",
        from: "[[Miss Marshmallow]]",
        to: "All kitchen staff",
        subject: "What this email is about",
        body: "Team,\n\nWrite the email here. Mark the names, times and codenames players should collect, like [[Chef Mint]] or [[2:40 PM]].\n\nMiss Marshmallow",
      };
    case "chat":
      return {
        ...base,
        type,
        title: "Untitled chat",
        channel: "#breakroom",
        messages: [
          {
            key: key(),
            author: "Penny Peppermint",
            time: "9:00 AM",
            text: "First message. Mark a clue like [[Shelf B]] so players can collect it.",
          },
          { key: key(), author: "Chef Mint", time: "9:02 AM", text: "Second message. Add as many as the scene needs." },
        ],
      };
    case "cctv":
      return {
        ...base,
        type,
        title: "Untitled camera still",
        camera: "CAM 01 / Hall",
        image: "/evidence/photo-name.jpg",
        caption:
          "[[9:00 AM]]. Say what the camera shows. If a detail matters to the case, put it in these words, not only in the photo.",
      };
    case "voicemail":
      return {
        ...base,
        type,
        title: "Untitled voicemail",
        from: "Unknown caller",
        to: "[[Miss Marshmallow]]",
        duration: "0:20",
        transcript:
          "[STATIC] Write what the caller says here. [CRUNCHING SOUND] Noises go in capital letters inside square brackets.",
        audio: "",
      };
    case "log":
      return {
        ...base,
        type,
        title: "Untitled log",
        columns: "Time, Name, Note",
        rows: [
          { key: key(), cells: ["[[9:00 AM]]", "[[Chef Mint]]", "First entry."] },
          { key: key(), cells: ["[[9:05 AM]]", "[[Penny Peppermint]]", "Second entry."] },
        ],
      };
    case "memo":
      return {
        ...base,
        type,
        title: "Untitled memo",
        body: "All staff: write the memo here. Mark a clue like [[Shelf B]] so players can collect it.",
      };
  }
}

const CLAIM_OPEN_RE = /\{\{(\s*)([A-Za-z0-9][A-Za-z0-9_-]*)(\s*)\|/g;

/** Runs every markup-enabled text of a file through `change`. Mirrors richTextsOf in the engine. */
function mapMarkupTexts(file: DraftFile, change: (text: string) => string): DraftFile {
  switch (file.type) {
    case "email":
      return {
        ...file,
        from: change(file.from),
        to: change(file.to),
        subject: change(file.subject),
        body: change(file.body),
      };
    case "chat":
      return { ...file, messages: file.messages.map((message) => ({ ...message, text: change(message.text) })) };
    case "cctv":
      return { ...file, caption: change(file.caption) };
    case "voicemail":
      return { ...file, from: change(file.from), to: change(file.to), transcript: change(file.transcript) };
    case "log":
      return { ...file, rows: file.rows.map((row) => ({ ...row, cells: row.cells.map(change) })) };
    case "memo":
      return { ...file, body: change(file.body) };
  }
}

/**
 * A copy of a file with its own id and keys. Claim ids must be unique in a
 * case, so the copy's claims get fresh ids. Redaction ids are kept: the same
 * redaction may appear in more than one place.
 */
export function copyFile(file: DraftFile, draft: Draft, seed: string): DraftFile {
  const key = keyMaker(seed);
  const fileIds = new Set(draft.files.map((other) => other.id.trim()));
  const stem = `${file.id.trim() || "FILE"}_COPY`;
  const id = fileIds.has(stem) ? firstFree(`${stem}_`, fileIds, 1) : stem;
  const claims = usedClaimIds(draft, indexMarkup(draft.files.map(fileToJson)));
  const renumbered = mapMarkupTexts(file, (text) =>
    text.replace(CLAIM_OPEN_RE, (_match, before: string, _old: string, after: string) => {
      const fresh = firstFree("c", claims);
      claims.add(fresh);
      return `{{${before}${fresh}${after}|`;
    }),
  );
  const copy: DraftFile = { ...renumbered, key: key(), id, open: true };
  if (copy.type === "chat") return { ...copy, messages: copy.messages.map((message) => ({ ...message, key: key() })) };
  if (copy.type === "log") return { ...copy, rows: copy.rows.map((row) => ({ ...row, key: key() })) };
  return copy;
}

// ---------------------------------------------------------------------------
// Draft to case file
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>;

/** One file in the case format, keys in the same order as the files in content/cases. */
export function fileToJson(file: DraftFile): Json {
  const out: Json = {
    id: file.id.trim(),
    type: file.type,
    title: file.title.trim(),
    timestamp: file.timestamp.trim(),
    locked: file.locked,
    // Keywords on a file that is not locked do nothing, so they stay in the editor only.
    unlockKeywords: file.locked ? splitList(file.keywords) : [],
  };
  if (file.watermark.trim() !== "") out.watermark = file.watermark.trim();
  switch (file.type) {
    case "email":
      out.from = file.from.trim();
      out.to = file.to.trim();
      out.subject = file.subject.trim();
      out.body = file.body.trim();
      break;
    case "chat":
      out.channel = file.channel.trim();
      out.messages = file.messages.map((message) => ({
        author: message.author.trim(),
        time: message.time.trim(),
        text: message.text.trim(),
      }));
      break;
    case "cctv":
      out.camera = file.camera.trim();
      out.image = file.image.trim();
      out.caption = file.caption.trim();
      break;
    case "voicemail":
      out.from = file.from.trim();
      out.to = file.to.trim();
      out.duration = file.duration.trim();
      out.transcript = file.transcript.trim();
      if (file.audio.trim() !== "") out.audio = file.audio.trim();
      break;
    case "log": {
      const columns = splitList(file.columns);
      out.columns = columns;
      // Every row gets exactly one cell per column.
      out.rows = file.rows.map((row) => columns.map((_name, i) => row.cells[i] ?? ""));
      break;
    }
    case "memo":
      out.body = file.body.trim();
      break;
  }
  return out;
}

export type ClaimRef = { id: string; fileId: string; text: string };
export type RedactionRef = { id: string; fileIds: string[] };

/** The claims and redactions marked in the files, in reading order. Each id is listed once. */
export type MarkupIndex = { claims: ClaimRef[]; redactions: RedactionRef[] };

export function indexMarkup(files: Json[]): MarkupIndex {
  const claims: ClaimRef[] = [];
  const redactions: RedactionRef[] = [];
  for (const file of files) {
    const fileId = typeof file.id === "string" ? file.id : "";
    // The shape matches a case file even while its values are unfinished, and richTextsOf only reads.
    for (const { text } of richTextsOf(file as unknown as CaseFile)) {
      const found = summarizeMarkup(parseMarkup(text).segments);
      for (const claim of found.claims) {
        if (!claims.some((other) => other.id === claim.id)) claims.push({ id: claim.id, fileId, text: claim.text });
      }
      for (const id of found.redactions) {
        const known = redactions.find((other) => other.id === id);
        if (!known) redactions.push({ id, fileIds: [fileId] });
        else if (!known.fileIds.includes(fileId)) known.fileIds.push(fileId);
      }
    }
  }
  return { claims, redactions };
}

function usedClaimIds(draft: Draft, index: MarkupIndex): Set<string> {
  const used = new Set(index.claims.map((claim) => claim.id));
  // An id a contradiction still points at is not free, even if its claim was deleted.
  for (const pair of draft.pairs) used.add(pair.a).add(pair.b);
  return used;
}

/** The ids the next "Claim" and "Redaction" buttons should use. */
export function nextMarkupIds(draft: Draft, index: MarkupIndex): { claim: string; redaction: string } {
  const redactions = new Set(index.redactions.map((redaction) => redaction.id));
  for (const [id, answers] of Object.entries(draft.redactionAnswers)) {
    if (answers.trim() !== "") redactions.add(id);
  }
  return { claim: firstFree("c", usedClaimIds(draft, index)), redaction: firstFree("r", redactions) };
}

export type BuiltCase = {
  /** The case in the format of content/cases, ready to check, download or share. */
  json: Json;
  index: MarkupIndex;
  /** Things only the builder can see are unfinished, as plain sentences. */
  problems: string[];
};

export function buildCase(draft: Draft): BuiltCase {
  const files = draft.files.map(fileToJson);
  const index = indexMarkup(files);
  const problems: string[] = [];

  const json: Json = { id: draft.id.trim(), title: draft.title.trim(), tier: draft.tier };
  const limit = draft.timeLimit.trim();
  // Text that is not a number goes out as text, so the check can say what is wrong with it.
  if (limit !== "") json.timeLimitSec = /^-?\d+(\.\d+)?$/.test(limit) ? Number(limit) : limit;
  json.briefing = draft.briefing.trim();
  json.draft = draft.draft;
  json.files = files;
  // A hint with a title or a picture goes out as a group, in the schema's order. Any other hint is plain text.
  json.hints = draft.hints.flatMap((hint, i): unknown[] => {
    const text = hint.trim();
    if (text === "") return [];
    const title = draft.hintExtras?.[i].title.trim() ?? "";
    const icon = draft.hintExtras?.[i].icon.trim() ?? "";
    if (title === "" && icon === "") return [text];
    return [{ text, ...(title !== "" ? { title } : {}), ...(icon !== "" ? { icon } : {}) }];
  });
  json.accusation = {
    questions: draft.questions.map((question) => ({
      id: question.id.trim(),
      prompt: question.prompt.trim(),
      options: question.options.map((option) => option.text.trim()),
    })),
  };

  const contradictions: Json[] = [];
  draft.pairs.forEach((pair, i) => {
    if (pair.a === "" || pair.b === "") {
      problems.push(`Solution, contradiction ${i + 1}: pick two claims, or remove this contradiction.`);
      return;
    }
    const item: Json = { claims: [pair.a, pair.b], required: pair.required };
    if (pair.note.trim() !== "") item.note = pair.note.trim();
    contradictions.push(item);
  });
  const solution: Json = {
    contradictions,
    // Only redactions that are in a file get an answer. One with no answer yet is left for the check to report.
    redactions: Object.fromEntries(
      index.redactions.flatMap((redaction) => {
        const answers = splitList(ownText(draft.redactionAnswers, redaction.id));
        return answers.length > 0 ? [[redaction.id, answers]] : [];
      }),
    ),
    accusation: Object.fromEntries(
      draft.questions.flatMap((question) => {
        const answer = question.options.find((option) => option.key === question.answerKey);
        return answer ? [[question.id.trim(), answer.text.trim()]] : [];
      }),
    ),
  };
  if (draft.explanation.trim() !== "") solution.explanation = draft.explanation.trim();
  json.solution = solution;
  if (draft.closing.trim() !== "") json.closing = draft.closing.trim();

  return { json, index, problems };
}

// ---------------------------------------------------------------------------
// Case file to draft
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  if (typeof value === "string") return value;
  return typeof value === "number" || typeof value === "boolean" ? String(value) : "";
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function texts(value: unknown): string[] {
  return list(value)
    .map(str)
    .filter((item) => item.trim() !== "");
}

function noteExtras(value: Json, known: readonly string[], where: string, notes: string[]): void {
  for (const key of Object.keys(value)) {
    if (!known.includes(key)) {
      notes.push(`${where} has a field called "${key}" that the builder does not know, so it was left out.`);
    }
  }
}

function noteCommas(values: string[], where: string, what: string, notes: string[]): void {
  for (const value of values) {
    if (value.includes(",")) {
      notes.push(
        `${where}: the ${what} "${value}" has a comma in it. The builder separates these with commas, so it now counts as more than one.`,
      );
    }
  }
}

const CASE_KEYS = [
  "id",
  "title",
  "tier",
  "timeLimitSec",
  "briefing",
  "draft",
  "files",
  "hints",
  "accusation",
  "solution",
  "closing",
];
const FILE_KEYS = ["id", "type", "title", "timestamp", "locked", "unlockKeywords", "watermark"];
const TYPE_KEYS: Record<FileType, string[]> = {
  email: ["from", "to", "subject", "body"],
  chat: ["channel", "messages"],
  cctv: ["camera", "image", "caption"],
  voicemail: ["from", "to", "duration", "transcript", "audio"],
  log: ["columns", "rows"],
  memo: ["body"],
};

function fileToDraft(raw: unknown, position: number, key: KeyMaker, notes: string[]): DraftFile | null {
  if (!isRecord(raw)) {
    notes.push(`File ${position} is not a group in { }, so it was left out.`);
    return null;
  }
  const name = str(raw.id).trim() !== "" ? `File ${str(raw.id).trim()}` : `File ${position}`;
  const type = FILE_TYPES.find((candidate) => candidate === raw.type);
  if (!type) {
    notes.push(`${name} has no type the builder knows (${FILE_TYPES.join(", ")}), so it was left out.`);
    return null;
  }
  noteExtras(raw, [...FILE_KEYS, ...TYPE_KEYS[type]], name, notes);

  const keywords = texts(raw.unlockKeywords);
  noteCommas(keywords, name, "unlock keyword", notes);
  const locked = raw.locked === true;
  if (!locked && keywords.length > 0) {
    notes.push(`${name} is not locked, so its unlock keywords are left out of the output. Lock the file to keep them.`);
  }
  const base = {
    key: key(),
    open: false,
    id: str(raw.id),
    title: str(raw.title),
    timestamp: str(raw.timestamp),
    locked,
    keywords: keywords.join(", "),
    watermark: str(raw.watermark),
  };
  switch (type) {
    case "email":
      return { ...base, type, from: str(raw.from), to: str(raw.to), subject: str(raw.subject), body: str(raw.body) };
    case "chat":
      return {
        ...base,
        type,
        channel: str(raw.channel),
        messages: list(raw.messages)
          .filter(isRecord)
          .map((message) => {
            noteExtras(message, ["author", "time", "text"], `${name}, a message`, notes);
            return { key: key(), author: str(message.author), time: str(message.time), text: str(message.text) };
          }),
      };
    case "cctv":
      return { ...base, type, camera: str(raw.camera), image: str(raw.image), caption: str(raw.caption) };
    case "voicemail":
      return {
        ...base,
        type,
        from: str(raw.from),
        to: str(raw.to),
        duration: str(raw.duration),
        transcript: str(raw.transcript),
        audio: str(raw.audio),
      };
    case "log": {
      const columns = texts(raw.columns);
      noteCommas(columns, name, "column name", notes);
      const rows = list(raw.rows).map((row) => ({ key: key(), cells: list(row).map(str) }));
      if (rows.some((row) => row.cells.length > columns.length)) {
        notes.push(`${name}: a row has more cells than there are columns. The extra cells are left out of the output.`);
      }
      return { ...base, type, columns: columns.join(", "), rows };
    }
    case "memo":
      return { ...base, type, body: str(raw.body) };
  }
}

export type LoadedCase = {
  draft: Draft;
  /** Plain sentences about anything the builder changed or could not keep. */
  notes: string[];
};

/** Reads a case file (any JSON object) into a draft. It keeps what it can and says what it could not. */
export function caseToDraft(raw: Json, config: GameConfig, seed: string): LoadedCase {
  const key = keyMaker(seed);
  const notes: string[] = [];
  noteExtras(raw, CASE_KEYS, "The case", notes);

  const files: DraftFile[] = [];
  list(raw.files).forEach((item, i) => {
    const file = fileToDraft(item, i + 1, key, notes);
    if (file) files.push(file);
  });

  // A hint is plain text, or a group with "text" plus a title and a picture. The form edits the text.
  // The title and the picture ride along untouched, so the case file comes back whole.
  const loadedHints = list(raw.hints)
    .map((hint) =>
      isRecord(hint)
        ? { text: str(hint.text), title: str(hint.title), icon: str(hint.icon) }
        : { text: str(hint), title: "", icon: "" },
    )
    .filter((hint) => hint.text.trim() !== "");
  const allHints = loadedHints.map((hint) => hint.text);
  if (allHints.length > 3) notes.push("A case can have 3 hints at most. Only the first 3 were loaded.");
  const extraOf = (i: number) => ({ title: loadedHints[i]?.title ?? "", icon: loadedHints[i]?.icon ?? "" });
  const hintExtras: Draft["hintExtras"] = [extraOf(0), extraOf(1), extraOf(2)];
  const hasHintExtras = hintExtras.some((extra) => extra.title !== "" || extra.icon !== "");

  const accusation = isRecord(raw.accusation) ? raw.accusation : {};
  noteExtras(accusation, ["questions"], "The accusation", notes);
  const solution = isRecord(raw.solution) ? raw.solution : {};
  noteExtras(solution, ["contradictions", "redactions", "accusation", "explanation"], "The solution", notes);

  const answers = isRecord(solution.accusation) ? solution.accusation : {};
  const questions = list(accusation.questions)
    .filter(isRecord)
    .map((question) => {
      const id = str(question.id);
      noteExtras(question, ["id", "prompt", "options"], `Question "${id}"`, notes);
      const options = list(question.options).map((option) => ({ key: key(), text: str(option) }));
      const answer = Object.hasOwn(answers, id) ? str(answers[id]).trim() : "";
      const match = answer === "" ? undefined : options.find((option) => option.text.trim() === answer);
      if (answer !== "" && !match) {
        notes.push(`The answer to question "${id}" ("${answer}") is not one of its options, so no answer is selected.`);
      }
      return { key: key(), id, prompt: str(question.prompt), options, answerKey: match ? match.key : "" };
    });
  for (const id of Object.keys(answers)) {
    if (!questions.some((question) => question.id === id)) {
      notes.push(`The solution has an answer for "${id}", which is not a question in this case, so it was left out.`);
    }
  }

  const pairs = list(solution.contradictions)
    .filter(isRecord)
    .map((pair) => {
      noteExtras(pair, ["claims", "required", "note"], "A contradiction", notes);
      const claims = list(pair.claims);
      return {
        key: key(),
        a: str(claims[0]).trim(),
        b: str(claims[1]).trim(),
        required: pair.required !== false,
        note: str(pair.note),
      };
    });

  const inFiles = new Set(indexMarkup(files.map(fileToJson)).redactions.map((redaction) => redaction.id));
  const redactionAnswers: Record<string, string> = {};
  if (isRecord(solution.redactions)) {
    for (const [id, value] of Object.entries(solution.redactions)) {
      const accepted = texts(value);
      noteCommas(accepted, `Redaction "${id}"`, "answer", notes);
      if (!inFiles.has(id)) {
        notes.push(`The answer for redaction "${id}" is left out of the output, because no file has [REDACTED:${id}].`);
      }
      // defineProperty, so an id like "__proto__" stays plain data.
      Object.defineProperty(redactionAnswers, id, {
        value: accepted.join(", "),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }

  const tier = str(raw.tier).trim();
  const draft: Draft = {
    v: 1,
    id: str(raw.id),
    title: str(raw.title),
    tier: tier === "" ? (config.tiers[0]?.id ?? "") : tier,
    timeLimit: raw.timeLimitSec === undefined || raw.timeLimitSec === null ? "" : str(raw.timeLimitSec),
    briefing: str(raw.briefing),
    draft: raw.draft === true,
    files,
    hints: [allHints[0] ?? "", allHints[1] ?? "", allHints[2] ?? ""],
    ...(hasHintExtras ? { hintExtras } : {}),
    questions,
    pairs,
    redactionAnswers,
    explanation: str(solution.explanation),
    closing: str(raw.closing),
  };
  return { draft, notes };
}

// ---------------------------------------------------------------------------
// Writing the JSON text
// ---------------------------------------------------------------------------

const LINE_WIDTH = 100;

function isPlain(value: unknown): boolean {
  return value === null || typeof value !== "object";
}

function writeJson(value: unknown, indent: string, room: number, oneLine: boolean, rowList: boolean): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    if (value.every(isPlain)) {
      const flat = `[${value.map((item) => JSON.stringify(item) ?? "null").join(", ")}]`;
      if (oneLine || flat.length <= room) return flat;
    }
    const inner = `${indent}  `;
    const items = value.map((item) => inner + writeJson(item, inner, LINE_WIDTH - inner.length, rowList, false));
    return `[\n${items.join(",\n")}\n${indent}]`;
  }
  if (isRecord(value)) {
    const keys = Object.keys(value).filter((key) => value[key] !== undefined);
    if (keys.length === 0) return "{}";
    const inner = `${indent}  `;
    const lines = keys.map((key) => {
      const head = `${inner}${JSON.stringify(key)}: `;
      return head + writeJson(value[key], inner, LINE_WIDTH - head.length, false, key === "rows");
    });
    return `{\n${lines.join(",\n")}\n${indent}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * JSON with a 2 space indent, laid out like the hand-edited files in
 * content/cases: short lists of words stay on one line, and every log row is
 * one line, so a log still reads like a table.
 */
export function formatCaseJson(value: unknown): string {
  return writeJson(value, "", LINE_WIDTH, false, false);
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------

/** The first words of a text, for a select option. */
export function firstWords(text: string, max = 60): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${space > 20 ? cut.slice(0, space) : cut}...`;
}
