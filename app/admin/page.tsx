
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BookOpen,
  Check,
  ChevronRight,
  CloudDownload,
  FileUp,
  Languages,
  LayoutDashboard,
  LogOut,
  Newspaper,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";

type Stage = "foundational" | "preparatory" | "middle" | "secondary";
type ContentType = "thought" | "vocabulary";

type Content = {
  id: number;
  stage_code: Stage;
  language_code: string;
  subject: string;
  word?: string;
  meaning?: string;
  example_sentence?: string;
  thought?: string;
  source_name?: string;
  source_url?: string;
  created_at?: string;
};

type Job = {
  id: number;
  trigger_type: string;
  status: string;
  edition_date: string;
  states_expected: number;
  states_completed: number;
  languages_expected: number;
  languages_completed: number;
  stories_saved: number;
  error_details?: unknown;
  started_at: string;
  completed_at?: string | null;
};

const stages: {
  value: Stage;
  label: string;
  classes: string;
  detail: string;
}[] = [
  {
    value: "foundational",
    label: "Foundational",
    classes: "Classes 1–2",
    detail: "Build curiosity and basic expression",
  },
  {
    value: "preparatory",
    label: "Preparatory",
    classes: "Classes 3–5",
    detail: "Develop confidence and language",
  },
  {
    value: "middle",
    label: "Middle",
    classes: "Classes 6–8",
    detail: "Strengthen reasoning and knowledge",
  },
  {
    value: "secondary",
    label: "Secondary",
    classes: "Classes 9–12",
    detail: "Advanced ideas and expression",
  },
];

const languages = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "sa", label: "Sanskrit" },
];

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < source.length; i++) {
    const char = source[i];

    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (quoted) {
    throw new Error("CSV has an unclosed quotation mark.");
  }

  if (cell.length || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }

  return rows;
}

function csvToRecords(
  text: string,
  type: ContentType,
  stage: Stage
) {
  const matrix = parseCsv(text).filter((row) =>
    row.some((value) => value.trim())
  );

  if (matrix.length < 2) {
    throw new Error(
      "CSV must contain a header and at least one data row."
    );
  }

  const headers = matrix[0].map((header) =>
    header.trim().toLowerCase().replace(/[ _-]/g, "")
  );

  const required =
    type === "thought"
      ? ["language", "thought"]
      : ["language", "word", "meaning", "sentence"];

  for (const header of required) {
    if (!headers.includes(header)) {
      throw new Error(`Missing required column: ${header}`);
    }
  }

  const at = (row: string[], key: string) =>
    row[headers.indexOf(key)]?.trim() || "";

  return matrix.slice(1).map((row, index) => {
    const languageRaw = at(row, "language").toLowerCase();

    const language = (
      {
        english: "en",
        en: "en",
        hindi: "hi",
        hi: "hi",
        sanskrit: "sa",
        sa: "sa",
      } as Record<string, string>
    )[languageRaw];

    if (!language) {
      throw new Error(
        `Row ${index + 2}: language must be English/en, Hindi/hi or Sanskrit/sa.`
      );
    }

    const record: Record<string, unknown> = {
      type,
      stage,
      language,
      subject: at(row, "subject") || "General",
      sourceName: at(row, "sourcename"),
      sourceUrl: at(row, "sourceurl"),
    };

    if (type === "thought") {
      record.thought = at(row, "thought");
    } else {
      record.word = at(row, "word");
      record.meaning = at(row, "meaning");
      record.sentence = at(row, "sentence");
    }

    return record;
  });
}

function downloadCsv(type: ContentType) {
  const header =
    type === "thought"
      ? "language,subject,thought,sourceName,sourceUrl\n" +
        'en,General,"Learning begins with curiosity.",Sample source,https://example.org\n'
      : "language,subject,word,meaning,sentence,sourceName,sourceUrl\n" +
        "en,General,Curiosity,The desire to learn or know something,Curiosity helps us discover new ideas.,Sample source,https://example.org\n";

  const blob = new Blob(["\uFEFF" + header], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download =
    type === "thought"
      ? "assembly360-thoughts-template.csv"
      : "assembly360-new-words-template.csv";

  anchor.click();
  URL.revokeObjectURL(url);
}

export default function AdminPage() {
  const [logged, setLogged] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeKind, setNoticeKind] = useState<
    "success" | "error" | "info"
  >("info");

  const [tab, setTab] = useState("overview");

  const [stage, setStage] = useState<Stage>("preparatory");
  const [language, setLanguage] = useState("en");
  const [kind, setKind] = useState<ContentType>("vocabulary");
  const [subject, setSubject] = useState("General");
  const [count, setCount] = useState("8");

  const [manualType, setManualType] =
    useState<ContentType>("thought");
  const [manualStage, setManualStage] =
    useState<Stage>("preparatory");
  const [manualLang, setManualLang] = useState("en");
  const [manualSubject, setManualSubject] = useState("General");
  const [manualThought, setManualThought] = useState("");
  const [manualWord, setManualWord] = useState("");
  const [manualMeaning, setManualMeaning] = useState("");
  const [manualSentence, setManualSentence] = useState("");

  const [words, setWords] = useState<Content[]>([]);
  const [thoughts, setThoughts] = useState<Content[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [filter, setFilter] = useState("");
  const [refreshBusy, setRefreshBusy] = useState(false);

  const [uploadType, setUploadType] =
    useState<ContentType>("thought");
  const [uploadStage, setUploadStage] =
    useState<Stage>("preparatory");
  const [fileName, setFileName] = useState("");
  const [uploadSummary, setUploadSummary] = useState<any>(null);

  const fileRef = useRef<HTMLInputElement>(null);

  const totalPending = words.length + thoughts.length;
  const selectedStage = stages.find(
    (item) => item.value === stage
  )!;

  function message(
    text: string,
    kind: "success" | "error" | "info" = "info"
  ) {
    setNotice(text);
    setNoticeKind(kind);
  }

  async function load() {
    const response = await fetch("/api/admin/content", {
      cache: "no-store",
    });

    if (!response.ok) {
      setLogged(false);
      return;
    }

    const data = await response.json();

    setWords(data.words || []);
    setThoughts(data.thoughts || []);
    setLogged(true);

    const historyResponse = await fetch(
      "/api/admin/news-refresh",
      { cache: "no-store" }
    );

    if (historyResponse.ok) {
      const historyData = await historyResponse.json();
      setJobs(historyData.history || []);
    }
  }

  useEffect(() => {
    void load().catch(() => {});
  }, []);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);

    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Login failed.");
      }

      setPassword("");
      await load();
      message("Welcome to Assembly360 Admin.", "success");
    } catch (error) {
      message(
        error instanceof Error ? error.message : "Login failed.",
        "error"
      );
    } finally {
      setBusy(false);
    }
  }

  async function collect() {
    setBusy(true);
    message(
      "AI is researching content for the selected educational stage..."
    );

    try {
      const response = await fetch("/api/admin/collect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          stage,
          kind,
          subject,
          count: Number(count),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "AI collection failed.");
      }

      message(
        `${data.provider}: ${data.saved} saved for review · ${data.duplicates} duplicates · ${data.rejected} rejected.`,
        "success"
      );

      await load();
    } catch (error) {
      message(
        error instanceof Error
          ? error.message
          : "Collection failed.",
        "error"
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveManual() {
    if (
      manualType === "thought" &&
      !manualThought.trim()
    ) {
      message("Please enter the thought.", "error");
      return;
    }

    if (
      manualType === "vocabulary" &&
      (!manualWord.trim() ||
        !manualMeaning.trim() ||
        !manualSentence.trim())
    ) {
      message(
        "Please enter the word, meaning and example sentence.",
        "error"
      );
      return;
    }

    setBusy(true);

    try {
      const body =
        manualType === "thought"
          ? {
              type: manualType,
              stage: manualStage,
              language: manualLang,
              subject: manualSubject,
              thought: manualThought,
            }
          : {
              type: manualType,
              stage: manualStage,
              language: manualLang,
              subject: manualSubject,
              word: manualWord,
              meaning: manualMeaning,
              sentence: manualSentence,
            };

      const response = await fetch("/api/admin/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Save failed.");
      }

      message(
        data.duplicate
          ? "This record already exists."
          : "Saved to pending approval.",
        data.duplicate ? "info" : "success"
      );

      setManualThought("");
      setManualWord("");
      setManualMeaning("");
      setManualSentence("");

      await load();
    } catch (error) {
      message(
        error instanceof Error ? error.message : "Save failed.",
        "error"
      );
    } finally {
      setBusy(false);
    }
  }

  async function uploadCsv() {
    const file = fileRef.current?.files?.[0];

    if (!file) {
      message("Choose a CSV file first.", "error");
      return;
    }

    setBusy(true);
    setUploadSummary(null);

    try {
      const text = await file.text();
      const records = csvToRecords(
        text,
        uploadType,
        uploadStage
      );

      const response = await fetch("/api/admin/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "csv-import",
          records,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "CSV import failed.");
      }

      setUploadSummary(data);
      setFileName(file.name);

      message(
        "CSV processed. Imported records are pending approval.",
        "success"
      );

      await load();
    } catch (error) {
      message(
        error instanceof Error
          ? error.message
          : "CSV import failed.",
        "error"
      );
    } finally {
      setBusy(false);
    }
  }

  async function importLegacy() {
    if (
      !window.confirm(
        "Import the supplied English thoughts and vocabulary datasets into the new stage-based database? Existing records will be skipped as duplicates. New records will remain pending approval."
      )
    ) {
      return;
    }

    setBusy(true);
    setUploadSummary(null);

    try {
      const response = await fetch("/api/admin/import-legacy", {
        method: "POST",
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Legacy import failed.");
      }

      setUploadSummary({
        legacy: true,
        ...data,
      });

      message(
        `Legacy import completed: ${data.insertedThoughts ?? 0} thoughts and ${data.insertedVocabulary ?? 0} words added for approval.`,
        "success"
      );

      await load();
    } catch (error) {
      message(
        error instanceof Error
          ? error.message
          : "Legacy import failed.",
        "error"
      );
    } finally {
      setBusy(false);
    }
  }

  async function review(
    type: ContentType,
    id: number,
    status: "approved" | "rejected"
  ) {
    setBusy(true);

    try {
      const response = await fetch("/api/admin/content", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, id, status }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Review failed.");
      }

      message(`Record ${status}.`, "success");
      await load();
    } catch (error) {
      message(
        error instanceof Error ? error.message : "Review failed.",
        "error"
      );
    } finally {
      setBusy(false);
    }
  }

  async function refreshNews() {
    if (
      !window.confirm(
        "Start or resume the news refresh for all 36 States/UTs in English and Hindi?"
      )
    ) {
      return;
    }

    setRefreshBusy(true);

    message(
      "News refresh started. The existing published edition remains available until a complete replacement is ready."
    );

    try {
      const response = await fetch(
        "/api/admin/news-refresh",
        { method: "POST" }
      );

      const data = await response.json();

      if (!response.ok || !data.ok) {
        throw new Error(
          data.error || "News refresh failed."
        );
      }

      if (data.complete) {
        message(
          `News published successfully: ${data.saved}/${data.expected} editions.`,
          "success"
        );
      } else {
        message(
          `Refresh is incomplete. ${data.saved ?? 0}/${data.expected ?? 72} editions are ready. Progress has been saved; unfinished tasks can be resumed. The previous published edition remains available.`,
          "info"
        );
      }
    } catch (error) {
      message(
        error instanceof Error
          ? error.message
          : "News refresh failed.",
        "error"
      );
    } finally {
      setRefreshBusy(false);
      await load();
    }
  }

  async function logout() {
    await fetch("/api/admin/login", {
      method: "DELETE",
    });

    setLogged(false);
    setPassword("");
    setNotice("");
  }

  const filteredWords = useMemo(
    () =>
      words.filter((item) =>
        `${item.word} ${item.meaning} ${item.stage_code} ${item.language_code}`
          .toLowerCase()
          .includes(filter.toLowerCase())
      ),
    [words, filter]
  );

  const filteredThoughts = useMemo(
    () =>
      thoughts.filter((item) =>
        `${item.thought} ${item.stage_code} ${item.language_code}`
          .toLowerCase()
          .includes(filter.toLowerCase())
      ),
    [thoughts, filter]
  );

  if (!logged) {
    return (
      <main className="admin-login">
        <div className="login-art">
          <div className="login-mark">
            <BookOpen size={28} />
          </div>
          <span className="login-kicker">
            SCHOOL ASSEMBLY PLATFORM
          </span>
          <h1>
            Assembly<span>360</span>
          </h1>
          <p>
            One intelligent workspace for meaningful mornings.
          </p>
          <div className="login-orbit">✦</div>
        </div>

        <form className="login-panel" onSubmit={login}>
          <span className="eyebrow">
            ADMINISTRATOR ACCESS
          </span>
          <h2>Welcome back</h2>
          <p>
            Sign in to manage content, review submissions and
            publish news.
          </p>

          <label>
            Admin password
            <input
              type="password"
              value={password}
              onChange={(event) =>
                setPassword(event.target.value)
              }
              autoComplete="current-password"
              placeholder="Enter your password"
              required
            />
          </label>

          <button
            className="primary-button"
            disabled={busy}
          >
            {busy ? "Signing in..." : "Sign in to dashboard"}
            <ChevronRight size={17} />
          </button>

          {notice && (
            <p className={`notice ${noticeKind}`}>
              {notice}
            </p>
          )}
        </form>
      </main>
    );
  }

  const nav = [
    {
      id: "overview",
      label: "Overview",
      icon: LayoutDashboard,
    },
    {
      id: "studio",
      label: "AI Content Studio",
      icon: Sparkles,
    },
    {
      id: "import",
      label: "CSV Import Centre",
      icon: FileUp,
    },
    {
      id: "review",
      label: "Approval Queue",
      icon: Check,
    },
    {
      id: "news",
      label: "Daily News",
      icon: Newspaper,
    },
  ];

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <a className="admin-brand" href="/">
          <span>
            <BookOpen size={21} />
          </span>
          <b>
            ASSEMBLY<span>360</span>
            <small>ADMIN CONSOLE</small>
          </b>
        </a>

        <div className="side-label">WORKSPACE</div>

        <nav>
          {nav.map((item) => (
            <button
              key={item.id}
              className={
                tab === item.id ? "active" : ""
              }
              onClick={() => setTab(item.id)}
            >
              <item.icon size={18} />
              {item.label}
              {item.id === "review" &&
                totalPending > 0 && (
                  <i>{totalPending}</i>
                )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="secure-chip">
            <Activity size={16} />
            <span>
              <b>System workspace</b>
              <small>Administrator session active</small>
            </span>
          </div>

          <button
            className="logout-button"
            onClick={logout}
          >
            <LogOut size={17} />
            Sign out
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div>
            <span className="top-kicker">
              ASSEMBLY360 / ADMINISTRATION
            </span>
            <h1>
              {nav.find((item) => item.id === tab)?.label}
            </h1>
          </div>

          <div className="top-actions">
            <span className="live-dot">
              ● LIVE WORKSPACE
            </span>

            <button
              className="icon-button"
              onClick={() => void load()}
              title="Refresh dashboard"
            >
              <RefreshCw size={17} />
            </button>

            <div className="avatar">A</div>
          </div>
        </header>

        {notice && (
          <div
            className={`notice global-notice ${noticeKind}`}
            role="status"
          >
            {notice}
            <button onClick={() => setNotice("")}>
              <X size={16} />
            </button>
          </div>
        )}

        {tab === "overview" && (
          <>
            <section className="welcome-banner">
              <div>
                <span className="eyebrow light">
                  YOUR MORNING, WELL ORGANISED
                </span>
                <h2>Good morning, Administrator.</h2>
                <p>
                  Curate meaningful assembly content and keep
                  every school morning informed.
                </p>
                <button
                  className="banner-button"
                  onClick={() => setTab("studio")}
                >
                  Open Content Studio
                  <ChevronRight size={16} />
                </button>
              </div>

              <div className="banner-graphic">
                <div className="sun-disc">✦</div>
                <div className="banner-lines" />
              </div>
            </section>

            <div className="stats-grid">
              <article className="stat-card">
                <span className="stat-icon purple">
                  <BookOpen size={19} />
                </span>
                <small>Pending new words</small>
                <strong>{words.length}</strong>
                <em>Awaiting review</em>
              </article>

              <article className="stat-card">
                <span className="stat-icon amber">
                  <Sparkles size={19} />
                </span>
                <small>Pending thoughts</small>
                <strong>{thoughts.length}</strong>
                <em>Awaiting review</em>
              </article>

              <article className="stat-card">
                <span className="stat-icon teal">
                  <Languages size={19} />
                </span>
                <small>Languages supported</small>
                <strong>03</strong>
                <em>English · Hindi · Sanskrit</em>
              </article>

              <article className="stat-card">
                <span className="stat-icon blue">
                  <Newspaper size={19} />
                </span>
                <small>News editions</small>
                <strong>72</strong>
                <em>36 States/UTs × 2 languages</em>
              </article>
            </div>

            <section className="content-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">
                    QUICK ACCESS
                  </span>
                  <h3>Continue your work</h3>
                </div>
              </div>

              <div className="quick-grid">
                <button onClick={() => setTab("studio")}>
                  <Sparkles />
                  <b>Collect with AI</b>
                  <small>
                    Generate stage-wise content
                  </small>
                </button>

                <button onClick={() => setTab("import")}>
                  <UploadCloud />
                  <b>Import CSV</b>
                  <small>
                    Upload bulk thoughts and words
                  </small>
                </button>

                <button onClick={() => setTab("review")}>
                  <Check />
                  <b>Review submissions</b>
                  <small>
                    {totalPending} items waiting for approval
                  </small>
                </button>

                <button onClick={() => setTab("news")}>
                  <Newspaper />
                  <b>Manage daily news</b>
                  <small>
                    Refresh and inspect publication history
                  </small>
                </button>
              </div>
            </section>
          </>
        )}

        {tab === "studio" && (
          <div className="workspace-grid">
            <section className="content-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">
                    AI-POWERED CURATION
                  </span>
                  <h3>Collect educational content</h3>
                  <p>
                    One collection per stage and language.
                    No class-wise duplication.
                  </p>
                </div>
                <span className="panel-symbol">
                  <Sparkles />
                </span>
              </div>

              <div className="form-grid">
                <label>
                  Educational stage
                  <select
                    value={stage}
                    onChange={(event) =>
                      setStage(event.target.value as Stage)
                    }
                  >
                    {stages.map((item) => (
                      <option
                        key={item.value}
                        value={item.value}
                      >
                        {item.label} · {item.classes}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Language
                  <select
                    value={language}
                    onChange={(event) =>
                      setLanguage(event.target.value)
                    }
                  >
                    {languages.map((item) => (
                      <option
                        key={item.value}
                        value={item.value}
                      >
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Content type
                  <select
                    value={kind}
                    onChange={(event) =>
                      setKind(
                        event.target.value as ContentType
                      )
                    }
                  >
                    <option value="vocabulary">
                      New words
                    </option>
                    <option value="thought">
                      Thoughts
                    </option>
                  </select>
                </label>

                <label>
                  Number of suggestions
                  <select
                    value={count}
                    onChange={(event) =>
                      setCount(event.target.value)
                    }
                  >
                    {[5, 8, 10, 15, 20].map((number) => (
                      <option key={number}>
                        {number}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="full-field">
                  Subject / theme
                  <input
                    value={subject}
                    onChange={(event) =>
                      setSubject(event.target.value)
                    }
                    placeholder="General, Science, Environment..."
                  />
                </label>
              </div>

              <div className="stage-hint">
                <b>{selectedStage.label}</b>
                <span>{selectedStage.classes}</span>
                <p>
                  {selectedStage.detail}. All suggestions
                  are saved as pending approval.
                </p>
              </div>

              <button
                className="primary-button"
                disabled={busy}
                onClick={collect}
              >
                <Sparkles size={17} />
                {busy
                  ? "Collecting..."
                  : "Research and collect"}
              </button>
            </section>

            <section className="content-panel manual-panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">
                    TEACHER CONTRIBUTION
                  </span>
                  <h3>Add manually</h3>
                  <p>
                    Submit original content for administrator
                    review.
                  </p>
                </div>
                <Plus size={22} />
              </div>

              <div className="form-grid">
                <label>
                  Type
                  <select
                    value={manualType}
                    onChange={(event) =>
                      setManualType(
                        event.target.value as ContentType
                      )
                    }
                  >
                    <option value="thought">Thought</option>
                    <option value="vocabulary">New word</option>
                  </select>
                </label>

                <label>
                  Educational stage
                  <select
                    value={manualStage}
                    onChange={(event) =>
                      setManualStage(
                        event.target.value as Stage
                      )
                    }
                  >
                    {stages.map((item) => (
                      <option
                        key={item.value}
                        value={item.value}
                      >
                        {item.label} · {item.classes}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Language
                  <select
                    value={manualLang}
                    onChange={(event) =>
                      setManualLang(event.target.value)
                    }
                  >
                    {languages.map((item) => (
                      <option
                        key={item.value}
                        value={item.value}
                      >
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="full-field">
                  Subject
                  <input
                    value={manualSubject}
                    onChange={(event) =>
                      setManualSubject(event.target.value)
                    }
                  />
                </label>

                {manualType === "thought" ? (
                  <label className="full-field">
                    Thought
                    <textarea
                      value={manualThought}
                      onChange={(event) =>
                        setManualThought(event.target.value)
                      }
                      rows={4}
                    />
                  </label>
                ) : (
                  <>
                    <label className="full-field">
                      Word
                      <input
                        value={manualWord}
                        onChange={(event) =>
                          setManualWord(event.target.value)
                        }
                      />
                    </label>

                    <label className="full-field">
                      Meaning
                      <textarea
                        value={manualMeaning}
                        onChange={(event) =>
                          setManualMeaning(event.target.value)
                        }
                        rows={2}
                      />
                    </label>

                    <label className="full-field">
                      Example sentence
                      <textarea
                        value={manualSentence}
                        onChange={(event) =>
                          setManualSentence(event.target.value)
                        }
                        rows={2}
                      />
                    </label>
                  </>
                )}
              </div>

              <button
                className="secondary-button"
                disabled={busy}
                onClick={saveManual}
              >
                Save for approval
              </button>
            </section>
          </div>
        )}

        {tab === "import" && (
          <section className="content-panel import-panel">
            <div className="panel-heading">
              <div>
                <span className="eyebrow">
                  BULK CONTENT WORKFLOW
                </span>
                <h3>CSV Import Centre</h3>
                <p>
                  Select one educational stage, then upload a
                  language-mixed CSV file.
                </p>
              </div>
              <span className="panel-symbol">
                <FileUp />
              </span>
            </div>

            <div className="content-panel" style={{ marginBottom: 24 }}>
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">ONE-TIME DATA TRANSFER</span>
                  <h3>Import existing English datasets</h3>
                  <p>
                    Transfer the existing thoughts.json and vocabulary.json
                    files into the new stage-based database. Class numbers
                    are mapped automatically to educational stages.
                    Imported records require approval before publication.
                  </p>
                </div>
              </div>
              <button
                className="secondary-button"
                disabled={busy}
                onClick={importLegacy}
              >
                <CloudDownload size={17} />
                {busy ? "Importing..." : "Import legacy English content"}
              </button>
            </div>

            <div className="import-steps">
              <div>
                <b>01</b>
                <strong>Choose stage</strong>
                <small>
                  Applies to every row in this file
                </small>
              </div>
              <div>
                <b>02</b>
                <strong>Download template</strong>
                <small>
                  Use the correct column headings
                </small>
              </div>
              <div>
                <b>03</b>
                <strong>Upload and validate</strong>
                <small>
                  Duplicates and invalid rows are reported
                </small>
              </div>
            </div>

            <div className="form-grid import-controls">
              <label>
                Educational stage
                <select
                  value={uploadStage}
                  onChange={(event) =>
                    setUploadStage(
                      event.target.value as Stage
                    )
                  }
                >
                  {stages.map((item) => (
                    <option
                      key={item.value}
                      value={item.value}
                    >
                      {item.label} · {item.classes}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                CSV content type
                <select
                  value={uploadType}
                  onChange={(event) => {
                    setUploadType(
                      event.target.value as ContentType
                    );
                    setUploadSummary(null);
                  }}
                >
                  <option value="thought">Thoughts</option>
                  <option value="vocabulary">New words</option>
                </select>
              </label>
            </div>

            <div className="template-row">
              <div>
                <b>Sample CSV template</b>
                <small>
                  {uploadType === "thought"
                    ? "language, subject, thought, sourceName, sourceUrl"
                    : "language, subject, word, meaning, sentence, sourceName, sourceUrl"}
                </small>
              </div>

              <button
                className="secondary-button"
                onClick={() => downloadCsv(uploadType)}
              >
                <CloudDownload size={17} />
                Download sample
              </button>
            </div>

            <div
              className="drop-zone"
              onClick={() => fileRef.current?.click()}
            >
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={(event) =>
                  setFileName(
                    event.target.files?.[0]?.name || ""
                  )
                }
              />

              <span className="upload-icon">
                <UploadCloud size={25} />
              </span>

              <b>
                {fileName || "Choose a CSV file to upload"}
              </b>

              <small>
                CSV UTF-8 · Up to 1,000 rows per upload ·
                Click to browse
              </small>

              <button
                type="button"
                className="outline-button"
                onClick={(event) => {
                  event.stopPropagation();
                  fileRef.current?.click();
                }}
              >
                Browse files
              </button>
            </div>

            <button
              className="primary-button"
              disabled={busy || !fileName}
              onClick={uploadCsv}
            >
              <FileUp size={17} />
              {busy
                ? "Processing file..."
                : "Validate and import CSV"}
            </button>

            {uploadSummary && (
              <div className="import-results">
                <h4>
                  {uploadSummary.legacy
                    ? "Legacy dataset import summary"
                    : "CSV import summary"}
                </h4>

                {uploadSummary.legacy ? (
                  <div className="result-counts">
                    <span>
                      <b>{uploadSummary.insertedThoughts || 0}</b>
                      Thoughts inserted
                    </span>
                    <span>
                      <b>{uploadSummary.insertedVocabulary || 0}</b>
                      Words inserted
                    </span>
                    <span>
                      <b>
                        {(uploadSummary.duplicateThoughts || 0) +
                          (uploadSummary.duplicateVocabulary || 0)}
                      </b>
                      Duplicates
                    </span>
                    <span>
                      <b>
                        {(uploadSummary.invalidThoughts || 0) +
                          (uploadSummary.invalidVocabulary || 0)}
                      </b>
                      Invalid
                    </span>
                  </div>
                ) : (
                <div className="result-counts">
                  <span>
                    <b>
                      {(uploadSummary.insertedThoughts || 0) +
                        (uploadSummary.insertedVocabulary || 0)}
                    </b>
                    Inserted
                  </span>

                  <span>
                    <b>{uploadSummary.duplicates || 0}</b>
                    Duplicates
                  </span>

                  <span>
                    <b>{uploadSummary.invalid || 0}</b>
                    Invalid
                  </span>
                </div>
                )}

                <p>
                  All inserted records have been saved as
                  pending approval.
                </p>

                {uploadSummary.errors?.length > 0 && (
                  <div className="error-list">
                    {uploadSummary.errors.map(
                      (item: any, index: number) => (
                        <p key={index}>
                          Row {item.row}: {item.reason}
                        </p>
                      )
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {tab === "review" && (
          <section className="content-panel">
            <div className="panel-heading review-heading">
              <div>
                <span className="eyebrow">
                  QUALITY CONTROL
                </span>
                <h3>
                  Approval queue{" "}
                  <span className="count-pill">
                    {totalPending}
                  </span>
                </h3>
                <p>
                  Approve only after checking language,
                  accuracy and age suitability.
                </p>
              </div>

              <div className="search-box">
                <Search size={16} />
                <input
                  value={filter}
                  onChange={(event) =>
                    setFilter(event.target.value)
                  }
                  placeholder="Search pending content"
                />
              </div>
            </div>

            <h4 className="queue-title">
              New words <span>{filteredWords.length}</span>
            </h4>

            <div className="review-list">
              {filteredWords.map((item) => (
                <article
                  className="review-card"
                  key={`w${item.id}`}
                >
                  <div className="review-meta">
                    <span className="stage-tag">
                      {item.stage_code}
                    </span>
                    <span>
                      {languages.find(
                        (languageItem) =>
                          languageItem.value ===
                          item.language_code
                      )?.label || item.language_code}
                    </span>
                    <span>{item.subject}</span>
                  </div>

                  <h3>{item.word}</h3>
                  <p>{item.meaning}</p>
                  <blockquote>
                    {item.example_sentence}
                  </blockquote>

                  <small>
                    {item.source_name ||
                      "Source not specified"}{" "}
                    {item.source_url && (
                      <a
                        href={item.source_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open source
                      </a>
                    )}
                  </small>

                  <div className="review-actions">
                    <button
                      disabled={busy}
                      onClick={() =>
                        review(
                          "vocabulary",
                          item.id,
                          "approved"
                        )
                      }
                    >
                      <Check size={15} />
                      Approve
                    </button>

                    <button
                      disabled={busy}
                      onClick={() =>
                        review(
                          "vocabulary",
                          item.id,
                          "rejected"
                        )
                      }
                    >
                      <X size={15} />
                      Reject
                    </button>
                  </div>
                </article>
              ))}
            </div>

            <h4 className="queue-title">
              Thoughts <span>{filteredThoughts.length}</span>
            </h4>

            <div className="review-list">
              {filteredThoughts.map((item) => (
                <article
                  className="review-card"
                  key={`t${item.id}`}
                >
                  <div className="review-meta">
                    <span className="stage-tag">
                      {item.stage_code}
                    </span>
                    <span>
                      {languages.find(
                        (languageItem) =>
                          languageItem.value ===
                          item.language_code
                      )?.label || item.language_code}
                    </span>
                    <span>{item.subject}</span>
                  </div>

                  <h3 className="thought-review">
                    “{item.thought}”
                  </h3>

                  <small>
                    {item.source_name ||
                      "Source not specified"}{" "}
                    {item.source_url && (
                      <a
                        href={item.source_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open source
                      </a>
                    )}
                  </small>

                  <div className="review-actions">
                    <button
                      disabled={busy}
                      onClick={() =>
                        review(
                          "thought",
                          item.id,
                          "approved"
                        )
                      }
                    >
                      <Check size={15} />
                      Approve
                    </button>

                    <button
                      disabled={busy}
                      onClick={() =>
                        review(
                          "thought",
                          item.id,
                          "rejected"
                        )
                      }
                    >
                      <X size={15} />
                      Reject
                    </button>
                  </div>
                </article>
              ))}
            </div>

            {!totalPending && (
              <div className="empty-state">
                <Check size={28} />
                <b>All clear</b>
                <span>
                  No content is waiting for approval.
                </span>
              </div>
            )}
          </section>
        )}

        {tab === "news" && (
          <>
            <section className="news-hero">
              <div>
                <span className="eyebrow light">
                  NATIONAL NEWSROOM
                </span>
                <h2>Daily News Management</h2>
                <p>
                  Generate the latest news edition for all
                  Indian States and Union Territories in
                  English and Hindi.
                </p>
                <span className="schedule-pill">
                  ● Automatic refresh · Daily at 2:00 PM IST
                </span>
              </div>
              <Newspaper size={58} />
            </section>

            <section className="content-panel">
              <div className="news-action-row">
                <div>
                  <h3>Publish a new edition</h3>
                  <p>
                    All 72 state-language editions must
                    complete before publication. Existing
                    editions remain live if refresh fails.
                  </p>
                </div>

                <button
                  className="primary-button"
                  disabled={refreshBusy}
                  onClick={refreshNews}
                >
                  <RefreshCw size={17} />
                  {refreshBusy
                    ? "Refreshing..."
                    : "Generate / Resume News"}
                </button>
              </div>

              <div className="panel-heading">
                <div>
                  <span className="eyebrow">
                    AUDIT TRAIL
                  </span>
                  <h3>Refresh history</h3>
                </div>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Started (IST)</th>
                      <th>Trigger</th>
                      <th>Status</th>
                      <th>Editions</th>
                      <th>Languages</th>
                      <th>Stories</th>
                    </tr>
                  </thead>

                  <tbody>
                    {jobs.map((job) => (
                      <tr key={job.id}>
                        <td>
                          {new Date(
                            job.started_at
                          ).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                          })}
                        </td>
                        <td>{job.trigger_type}</td>
                        <td>
                          <span
                            className={`status-pill ${job.status}`}
                          >
                            {job.status}
                          </span>
                        </td>
                        <td>
                          {job.states_completed}/
                          {job.states_expected}
                        </td>
                        <td>
                          {job.languages_completed}/
                          {job.languages_expected}
                        </td>
                        <td>{job.stories_saved}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {!jobs.length && (
                  <div className="empty-state">
                    No refresh history available yet.
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        <footer className="admin-footer">
          ASSEMBLY360 <span>·</span> Built for meaningful
          school mornings
          <span className="footer-right">
            Secure administrator workspace
          </span>
        </footer>
      </main>
    </div>
  );
}
