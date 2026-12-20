
"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CloudSun,
  Download,
  Globe2,
  MapPin,
  Newspaper,
  Printer,
  Sparkles,
  Sun,
} from "lucide-react";

type Language = "English" | "Hindi" | "Sanskrit";
type Stage = "Foundational" | "Preparatory" | "Middle" | "Secondary";

type Item = {
  title: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: string;
};

type News = {
  international: Item[];
  national: Item[];
  state: Item[];
  sports: Item[];
};

type Result = {
  date: string;
  window: string;
  news: News;
  thought: { text: string; reference: string };
  word: {
    word: string;
    meaning: string;
    sentence: string;
    reference: string;
  };
  weather: {
    city: string;
    description: string;
    max: number | null;
    min: number | null;
    humidity: number | null;
    precipitation: number | null;
  };
  warnings: string[];
};

const states = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar",
  "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh",
  "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh",
  "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
  "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
  "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand",
  "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi",
  "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];

const stageInfo: [Stage, string, string, string][] = [
  ["Foundational", "Classes 1–2", "Build confidence through simple words and ideas.", "🌱"],
  ["Preparatory", "Classes 3–5", "Grow curiosity, vocabulary and communication.", "📚"],
  ["Middle", "Classes 6–8", "Explore ideas, events and wider perspectives.", "🔭"],
  ["Secondary", "Classes 9–12", "Engage with current affairs and deeper thinking.", "🎓"],
];

const classMap: Record<Stage, number[]> = {
  Foundational: [1, 2],
  Preparatory: [3, 4, 5],
  Middle: [6, 7, 8],
  Secondary: [9, 10, 11, 12],
};

const pledge: Record<Language, string> = {
  English:
    "India is my country. All Indians are my brothers and sisters. I love my country, and I am proud of its rich and varied heritage. I shall always strive to be worthy of it. I shall give my parents, teachers and all elders respect, and treat everyone with courtesy. To my country and my people, I pledge my devotion. In their well-being and prosperity alone lies my happiness.",
  Hindi:
    "भारत मेरा देश है। सभी भारतीय मेरे भाई-बहन हैं। मैं अपने देश से प्रेम करता/करती हूँ और इसकी समृद्ध एवं विविध विरासत पर गर्व करता/करती हूँ। मैं सदैव इसका योग्य बनने का प्रयत्न करूँगा/करूँगी। मैं अपने माता-पिता, शिक्षकों और सभी बड़ों का आदर करूँगा/करूँगी तथा सबके साथ शिष्टता का व्यवहार करूँगा/करूँगी। मैं अपने देश और देशवासियों के प्रति निष्ठा की प्रतिज्ञा करता/करती हूँ। उनके कल्याण और समृद्धि में ही मेरा सुख निहित है।",
  Sanskrit:
    "भारतं मम देशः अस्ति। सर्वे भारतीयाः मम भ्रातरः भगिन्यश्च सन्ति। अहं स्वदेशं प्रेम करोमि। अस्य समृद्धायाः विविधायाश्च संस्कृतेः गौरवं अनुभवामि। अहं सर्वदा अस्य योग्यः नागरिकः भवितुं प्रयतिष्ये। अहं मातापितॄन्, शिक्षकान्, सर्वान् ज्येष्ठांश्च आदरिष्यामि तथा सर्वैः सह विनयेन व्यवहरिष्यामि। स्वदेशाय देशवासिभ्यश्च अहं निष्ठां प्रतिजानामि। तेषां कल्याणे समृद्धौ च एव मम सुखम् अस्ति।",
};

const text: Record<Language, Record<string, string>> = {
  English: {
    pledge: "National Pledge",
    thought: "Thought of the Day",
    word: "Word of the Day",
    news: "Daily News",
    weather: "Weather Report",
    international: "International",
    national: "National",
    state: "State",
    sports: "Sports",
  },
  Hindi: {
    pledge: "राष्ट्रीय प्रतिज्ञा",
    thought: "आज का सुविचार",
    word: "आज का नया शब्द",
    news: "दैनिक समाचार",
    weather: "मौसम रिपोर्ट",
    international: "अंतरराष्ट्रीय",
    national: "राष्ट्रीय",
    state: "राज्य",
    sports: "खेल",
  },
  Sanskrit: {
    pledge: "राष्ट्रप्रतिज्ञा",
    thought: "दिनस्य सुविचारः",
    word: "नूतनः शब्दः",
    news: "दैनिकवार्ताः",
    weather: "मौसमवृत्तम्",
    international: "अन्ताराष्ट्रियाः",
    national: "राष्ट्रीयाः",
    state: "राज्यस्य",
    sports: "क्रीडाः",
  },
};

export default function Home() {
  const [language, setLanguage] = useState<Language | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [classNo, setClassNo] = useState<number | null>(null);
  const [state, setState] = useState("");
  const [cityQuery, setCityQuery] = useState("");
  const [city, setCity] = useState("");
  const [cities, setCities] = useState<
    { name: string; district: string; label: string }[]
  >([]);
  const [showCities, setShowCities] = useState(false);
  const [selected, setSelected] = useState({
    pledge: true,
    thought: true,
    word: true,
    news: true,
    weather: true,
  });
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [step, setStep] = useState(1);

  const t = text[language || "English"];
  const stepNames = ["Language", "Stage", "Class", "Location", "Your assembly"];
  const classes = useMemo(
    () => (stage ? classMap[stage] : []),
    [stage]
  );

  useEffect(() => {
    let live = true;

    if (cityQuery.trim().length < 2 || !state) {
      setCities([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const r = await fetch(
          `/api/cities?q=${encodeURIComponent(cityQuery)}&state=${encodeURIComponent(state)}`
        );
        const d = await r.json();
        if (live) setCities(d.cities || []);
      } catch {
        if (live) setCities([]);
      }
    }, 300);

    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [cityQuery, state]);

  function chooseLanguage(v: Language) {
    setLanguage(v);
    setStep(2);
    setResult(null);
  }

  function chooseStage(v: Stage) {
    setStage(v);
    setClassNo(null);
    setStep(3);
    setResult(null);
  }

  function chooseClass(v: number) {
    setClassNo(v);
    setStep(4);
    setResult(null);
  }

  async function prepare() {
    if (!language || !stage || !classNo || !state || !city) {
      setError("Please select language, stage, class, state and city.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const r = await fetch("/api/assembly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          stage,
          classNo,
          state,
          city,
          includeWeather: selected.weather,
        }),
      });

      const d = await r.json();

      if (!r.ok) {
        throw new Error(d.error || "Unable to load today's edition.");
      }

      setResult(d);
      setStep(5);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to load assembly."
      );
    } finally {
      setLoading(false);
    }
  }

  function toggle(k: keyof typeof selected) {
    setSelected((v) => ({ ...v, [k]: !v[k] }));
  }

  function download() {
    if (!result || !language) return;

    const data = {
      date: result.date,
      language,
      stage,
      classNo,
      state,
      city,
      sections: {
        ...(selected.pledge ? { pledge: pledge[language] } : {}),
        ...(selected.thought ? { thought: result.thought } : {}),
        ...(selected.word ? { word: result.word } : {}),
        ...(selected.news ? { news: result.news } : {}),
        ...(selected.weather ? { weather: result.weather } : {}),
      },
    };

    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      })
    );

    const a = document.createElement("a");
    a.href = url;
    a.download = `assembly-${state}-${classNo}-${result.date}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const sections: [keyof typeof selected, string, string][] = [
    ["pledge", "National Pledge", "book"],
    ["thought", "Thought of the Day", "thought"],
    ["word", "New Word", "word"],
    ["news", "Daily News", "news"],
    ["weather", "Weather Report", "weather"],
  ];

  return (
    <main className="app-shell">
      <header className="masthead">
        <a className="brand" href="#top">
          <span className="brand-icon"><Sun size={25} /></span>
          <span>
            <b>ASSEMBLY<span>360</span></b>
            <small>One nation · Every school morning</small>
          </span>
        </a>
        <div className="mast-tag">
          <Globe2 size={16} /> MADE FOR INDIA'S SCHOOLS
        </div>
      </header>

      <section className="hero" id="top">
        <div className="hero-copy">
          <div className="eyebrow"><span /> YOUR DAILY SCHOOL ASSEMBLY, READY</div>
          <h1>Every morning.<br /><em>A fresh beginning.</em></h1>
          <p>
            Choose your language, class and location. Your school's assembly
            is prepared from the shared daily edition — no repeated AI
            generation for every visitor.
          </p>
          <div className="hero-points">
            <span><Check size={15} /> Daily news edition</span>
            <span><Check size={15} /> Class-wise content</span>
            <span><Check size={15} /> Print-ready</span>
          </div>
        </div>
        <div className="hero-visual">
          <div className="sun-orbit" />
          <div className="visual-book"><BookOpen size={58} /></div>
          <div className="floating-note note-one">THINK · LEARN</div>
          <div className="floating-note note-two">GROW TOGETHER</div>
        </div>
      </section>

      <section className="journey">
        <div className="journey-top">
          <div>
            <div className="eyebrow dark">YOUR ASSEMBLY JOURNEY</div>
            <h2>Let's get started.</h2>
            <p>
              Five quick choices. Your edition stays the same for everyone
              selecting the same class, language and location.
            </p>
          </div>
          <div className="progress-track">
            {stepNames.map((s, i) => (
              <div
                key={s}
                className={`progress-step ${step >= i + 1 ? "done" : ""}`}
              >
                <span>{i + 1}</span>
                <small>{s}</small>
              </div>
            ))}
          </div>
        </div>

        <div className="step-panel" key={step}>
          {step === 1 && (
            <>
              <div className="step-heading">
                <span>01</span>
                <div>
                  <h3>Choose your assembly language</h3>
                  <p>Select the language in which the assembly should be presented.</p>
                </div>
              </div>
              <div className="choice-grid language-grid">
                {([
                  ["English", "English", "A clear start to the day", "EN", "#e9f3ff"],
                  ["Hindi", "हिन्दी", "हिंदी में प्रार्थना और समाचार", "हि", "#fff0e5"],
                  ["Sanskrit", "संस्कृतम्", "संस्कृत भाषा में सभा", "सं", "#f1edff"],
                ] as [Language, string, string, string, string][]).map(
                  ([v, title, sub, short, bg]) => (
                    <button
                      key={v}
                      className={`choice-card language-card ${language === v ? "chosen" : ""}`}
                      onClick={() => chooseLanguage(v)}
                    >
                      <span className="language-symbol" style={{ background: bg }}>{short}</span>
                      <span className="choice-title">{title}</span>
                      <span className="choice-sub">{sub}</span>
                      <span className="choice-arrow"><ArrowRight size={19} /></span>
                    </button>
                  )
                )}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="step-heading">
                <span>02</span>
                <div>
                  <h3>Choose the educational stage</h3>
                  <p>We will show only the classes belonging to this stage.</p>
                </div>
              </div>
              <div className="choice-grid stage-grid">
                {stageInfo.map(([v, range, sub, emoji]) => (
                  <button
                    key={v}
                    className={`choice-card stage-card ${stage === v ? "chosen" : ""}`}
                    onClick={() => chooseStage(v)}
                  >
                    <span className="stage-emoji">{emoji}</span>
                    <span className="choice-title">{v}</span>
                    <span className="stage-range">{range}</span>
                    <span className="choice-sub">{sub}</span>
                    <span className="choice-arrow"><ArrowRight size={19} /></span>
                  </button>
                ))}
              </div>
              <button className="back-link" onClick={() => setStep(1)}>
                <ArrowLeft size={16} /> Change language
              </button>
            </>
          )}

          {step === 3 && stage && (
            <>
              <div className="step-heading">
                <span>03</span>
                <div>
                  <h3>Select your class</h3>
                  <p>{stage} stage · {classes.length} class options</p>
                </div>
              </div>
              <div className="class-grid">
                {classes.map((n) => (
                  <button
                    key={n}
                    className={`class-card ${classNo === n ? "chosen" : ""}`}
                    onClick={() => chooseClass(n)}
                  >
                    <small>CLASS</small>
                    <b>{n}</b>
                    <span>Continue <ArrowRight size={15} /></span>
                  </button>
                ))}
              </div>
              <button className="back-link" onClick={() => setStep(2)}>
                <ArrowLeft size={16} /> Change stage
              </button>
            </>
          )}

          {step === 4 && (
            <>
              <div className="step-heading">
                <span>04</span>
                <div>
                  <h3>Choose your state and city</h3>
                  <p>Only your selected state's city suggestions will be shown.</p>
                </div>
              </div>

              <div className="location-form">
                <label className="field-label">
                  STATE / UNION TERRITORY
                  <select
                    value={state}
                    onChange={(e) => {
                      setState(e.target.value);
                      setCity("");
                      setCityQuery("");
                    }}
                  >
                    <option value="">Select your State / UT</option>
                    {states.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </label>

                <label className="field-label city-field">
                  CITY / TOWN <span>Search by typing the name</span>
                  <div className="city-input-wrap">
                    <MapPin size={18} />
                    <input
                      value={cityQuery}
                      disabled={!state}
                      onFocus={() => setShowCities(true)}
                      onChange={(e) => {
                        setCityQuery(e.target.value);
                        setCity("");
                        setShowCities(true);
                      }}
                      placeholder={state ? "Start typing your city name…" : "Select a state first"}
                    />
                    {city && <Check size={18} className="city-check" />}
                  </div>

                  {showCities && cities.length > 0 && (
                    <div className="city-results">
                      {cities.map((c) => (
                        <button
                          key={c.label}
                          onClick={() => {
                            setCity(c.name);
                            setCityQuery(c.label);
                            setShowCities(false);
                          }}
                        >
                          <MapPin size={15} />
                          <span>
                            <b>{c.name}</b>
                            <small>{c.district}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {city && <small className="selected-city">Selected: {city}</small>}
                </label>

                <button
                  className="continue-button"
                  disabled={!state || !city}
                  onClick={prepare}
                >
                  {loading ? "Preparing today's edition…" : "Prepare my assembly"}
                  <ArrowRight size={18} />
                </button>
                {error && <p className="error-message">{error}</p>}
              </div>

              <button className="back-link" onClick={() => setStep(3)}>
                <ArrowLeft size={16} /> Change class
              </button>
            </>
          )}

          {step === 5 && result && language && stage && classNo && (
            <>
              <div className="result-top">
                <div>
                  <div className="eyebrow dark">YOUR DAILY EDITION</div>
                  <h3>{language} · {stage} · Class {classNo}</h3>
                  <p>{state} · {city} · {result.date}</p>
                </div>
                <button className="edit-button" onClick={() => setStep(4)}>
                  Edit location
                </button>
              </div>

              <div className="result-layout">
                <aside className="section-picker">
                  <h4>Choose sections</h4>
                  <p>Tap a card to include or remove it from your printout.</p>

                  {sections.map(([key, label, icon]) => (
                    <button
                      key={key}
                      className={`section-toggle ${selected[key] ? "on" : ""}`}
                      onClick={() => toggle(key)}
                    >
                      <span className="section-icon">
                        {icon === "book" ? <BookOpen /> :
                          icon === "news" ? <Newspaper /> :
                            icon === "weather" ? <CloudSun /> : <Sparkles />}
                      </span>
                      <span>
                        {label}
                        <small>{selected[key] ? "Included" : "Not included"}</small>
                      </span>
                      <span className="toggle-mark">
                        {selected[key] ? <Check size={17} /> : "+"}
                      </span>
                    </button>
                  ))}

                  <div className="result-actions">
                    <button onClick={download}><Download size={17} /> Download</button>
                    <button onClick={() => window.print()}><Printer size={17} /> Print / PDF</button>
                  </div>
                </aside>

                <div className="assembly-preview" id="print-area">
                  <div className="preview-paper-head">
                    <span>ASSEMBLY 360</span>
                    <small>{result.date}<br />{result.window}</small>
                  </div>

                  {result.warnings.map((w, i) => (
                    <p className="warning" key={i}>{w}</p>
                  ))}

                  {selected.pledge && (
                    <article className="assembly-card pledge-card">
                      <h4>{t.pledge}</h4>
                      <p>{pledge[language]}</p>
                    </article>
                  )}

                  {selected.thought && (
                    <article className="assembly-card">
                      <h4>{t.thought}</h4>
                      <p className="thought-copy">{result.thought.text}</p>
                    </article>
                  )}

                  {selected.word && (
                    <article className="assembly-card">
                      <h4>{t.word}</h4>
                      <table className="print-content-table">
                        <thead><tr><th>Word</th><th>Meaning</th></tr></thead>
                        <tbody><tr><td className="print-word-cell">{result.word.word}</td><td>{result.word.meaning}</td></tr></tbody>
                      </table>
                      {result.word.sentence && <p className="print-example"><b>Example:</b> <i>{result.word.sentence}</i></p>}
                    </article>
                  )}

                  {selected.news && (
                    <article className="assembly-card">
                      <h4>{t.news}</h4>
                      {(["international", "national", "state", "sports"] as (keyof News)[]).map((k) => (
                        <section className="news-block" key={k}>
                          <h5>{t[k]}</h5>
                          {result.news[k].length ? (
                            result.news[k].map((n, i) => (
                              <div className="news-story" key={n.url + i}>
                                <b>{i + 1}.</b>
                                <div>
                                  <strong>{n.title}</strong>
                                  {n.summary && <p>{n.summary}</p>}
                                  <a href={n.url} target="_blank" rel="noreferrer">
                                    {n.source || "Read source"} ↗
                                  </a>
                                </div>
                              </div>
                            ))
                          ) : (
                            <p className="no-news">
                              No verified feed items were stored for this category today.
                            </p>
                          )}
                        </section>
                      ))}
                    </article>
                  )}

                  {selected.weather && (
                    <article className="assembly-card">
                      <h4>{t.weather} · {result.weather.city}</h4>
                      <div className="weather-line">
                        <b>{result.weather.max ?? "—"}°C</b>
                        <span>Max</span>
                        <b>{result.weather.min ?? "—"}°C</b>
                        <span>Min</span>
                        <span>{result.weather.description}</span>
                      </div>
                    </article>
                  )}

                  <footer className="preview-foot">
                    Please verify current-affairs items with their linked publishers before presentation.
                  </footer>
                </div>
              </div>

              <button
                className="start-over"
                onClick={() => {
                  setResult(null);
                  setStep(1);
                  setLanguage(null);
                  setStage(null);
                  setClassNo(null);
                }}
              >
                ← Start a new selection
              </button>
            </>
          )}
        </div>
      </section>

      <footer className="site-footer">
        <span>ASSEMBLY360</span>
        <span>One shared daily news edition · Built for schools across India</span>
      </footer>
    </main>
  );
}
