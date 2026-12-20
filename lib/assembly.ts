
import Parser from "rss-parser";

import {
  readDailyEdition,
  readApprovedThought,
  readApprovedVocabulary,
  startNewsRefreshJob,
  initializeNewsRefreshItems,
  saveRefreshCommonPayload,
  readRefreshCommonPayload,
  getPendingNewsRefreshItems,
  claimNewsRefreshItem,
  markNewsRefreshItemSucceeded,
  markNewsRefreshItemFailed,
  recoverStaleNewsRefreshItems,
  getNewsRefreshProgress,
  publishStagedEdition,
  finishNewsRefreshJob
} from "@/lib/store";

import type { NewsLanguage } from "@/lib/store";

const parser = new Parser({ timeout: 12000 });

const TZ = process.env.NEWS_TIMEZONE || "Asia/Kolkata";
const CUTOFF_HOUR = Math.max(
  0,
  Math.min(23, Number(process.env.NEWS_CUTOFF_HOUR || 14))
);

const MAX_ATTEMPTS = 3;
const BATCH_SIZE = 8;
const MAX_RUN_MS = 220000;
const FEED_TIMEOUT_MS = 15000;

export type Language = "English" | "Hindi" | "Sanskrit";

export type Story = {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: string;
};

type CommonNews = {
  international: Story[];
  national: Story[];
  sports: Story[];
};

type SavedCommonPayload = {
  windowStart?: string;
  windowEnd?: string;
  label?: string;
  byLanguage?: Partial<Record<NewsLanguage, CommonNews>>;
};

function dateInIndia(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function getWindow(
  now = new Date(),
  triggerType: "automatic" | "manual" = "automatic"
) {
  const offsetMs = 330 * 60 * 1000;

  if (triggerType === "manual") {
    const end = new Date(now);
    const start = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    return {
      start,
      end,
      label: `${start.toISOString()} – ${end.toISOString()}`
    };
  }

  const istWall = new Date(now.getTime() + offsetMs);

  let boundary =
    Date.UTC(
      istWall.getUTCFullYear(),
      istWall.getUTCMonth(),
      istWall.getUTCDate(),
      CUTOFF_HOUR,
      0,
      0,
      0
    ) - offsetMs;

  if (now.getTime() < boundary) {
    boundary -= 24 * 60 * 60 * 1000;
  }

  const end = new Date(boundary);
  const start = new Date(boundary - 24 * 60 * 60 * 1000);

  return {
    start,
    end,
    label: `${dateInIndia(start)} ${String(CUTOFF_HOUR).padStart(2, "0")}:00 – ${dateInIndia(end)} ${String(CUTOFF_HOUR).padStart(2, "0")}:00 IST`
  };
}

function clean(value = "") {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function sourceName(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "News source";
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchFeedOnce(
  url: string,
  category: string,
  start: Date,
  end: Date
): Promise<Story[]> {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "SchoolAssemblyNews/2.0"
    },
    signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`RSS request failed with HTTP ${response.status}`);
  }

  const xml = await response.text();
  const feed = await parser.parseString(xml);

  return (feed.items || [])
    .map((item: any): Story => {
      const published = item.isoDate || item.pubDate;
      const date = published ? new Date(published) : null;
      const link = item.link || "";

      return {
        id: `${category}-${Buffer.from(
          link || item.title || ""
        ).toString("base64").slice(0, 24)}`,
        title: clean(item.title || ""),
        summary: clean(item.contentSnippet || item.content || ""),
        source: clean(item.creator || sourceName(link)),
        url: link,
        publishedAt:
          date && !Number.isNaN(date.getTime())
            ? date.toISOString()
            : ""
      };
    })
    .filter(
      (story) =>
        story.title &&
        story.url &&
        story.publishedAt &&
        new Date(story.publishedAt) >= start &&
        new Date(story.publishedAt) < end
    );
}

/** Retry temporary feed failures without retrying successful requests. */
async function fetchFeed(
  url: string,
  category: string,
  start: Date,
  end: Date,
  attempts = 2
): Promise<Story[]> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fetchFeedOnce(url, category, start, end);
    } catch (error) {
      lastError = error;

      if (attempt < attempts) {
        await delay(500 * attempt);
      }
    }
  }

  throw new Error(errorMessage(lastError));
}

function googleRss(
  query: string,
  start: Date,
  end: Date,
  locale = "en-IN",
  ceid = "IN:en"
) {
  const endPlusOneDay = new Date(
    end.getTime() + 24 * 60 * 60 * 1000
  );

  const datedQuery =
    `${query} after:${dateInIndia(start)} before:${dateInIndia(endPlusOneDay)}`;

  const params = new URLSearchParams({
    q: datedQuery,
    hl: locale,
    gl: "IN",
    ceid
  });

  return `https://news.google.com/rss/search?${params.toString()}`;
}

function unique(stories: Story[]) {
  const seen = new Set<string>();

  return stories.filter((story) => {
    const key = story.title
      .normalize("NFKC")
      .toLocaleLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, "");

    if (!key || seen.has(key)) return false;

    seen.add(key);
    return true;
  });
}

export const INDIAN_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry"
];

const NEWS_LANGUAGES: NewsLanguage[] = ["English", "Hindi"];

function commonQueries(language: NewsLanguage) {
  return language === "Hindi"
    ? [
        "विश्व विज्ञान शिक्षा पर्यावरण प्रौद्योगिकी अंतरिक्ष स्वास्थ्य",
        "भारत राष्ट्रीय समाचार विज्ञान शिक्षा इसरो पर्यावरण",
        "भारत खेल क्रिकेट हॉकी बैडमिंटन एथलेटिक्स शतरंज"
      ]
    : [
        "world science education environment technology space health",
        "India national science education ISRO environment technology",
        "India sports cricket hockey badminton athletics chess"
      ];
}

async function collectCommonNews(
  language: NewsLanguage,
  start: Date,
  end: Date
): Promise<CommonNews> {
  const locale = language === "Hindi" ? "hi-IN" : "en-IN";
  const ceid = language === "Hindi" ? "IN:hi" : "IN:en";
  const queries = commonQueries(language);

  const results = await Promise.all([
    fetchFeed(
      googleRss(queries[0], start, end, locale, ceid),
      "international",
      start,
      end
    ),
    fetchFeed(
      googleRss(queries[1], start, end, locale, ceid),
      "national",
      start,
      end
    ),
    fetchFeed(
      googleRss(queries[2], start, end, locale, ceid),
      "sports",
      start,
      end
    )
  ]);

  const common: CommonNews = {
    international: unique(results[0]).slice(0, 12),
    national: unique(results[1]).slice(0, 12),
    sports: unique(results[2]).slice(0, 12)
  };

  if (
    common.international.length +
      common.national.length +
      common.sports.length ===
    0
  ) {
    throw new Error(`No usable common ${language} news stories.`);
  }

  return common;
}

async function collectStateEdition(
  runId: number,
  state: string,
  language: NewsLanguage,
  commonNews: CommonNews,
  start: Date,
  end: Date,
  label: string,
  editionDate: string,
  triggerType: "automatic" | "manual",
  generatedAt: string
) {
  const locale = language === "Hindi" ? "hi-IN" : "en-IN";
  const ceid = language === "Hindi" ? "IN:hi" : "IN:en";

  const stateQuery =
    language === "Hindi"
      ? `"${state}" शिक्षा विज्ञान पर्यावरण बुनियादी ढांचा`
      : `"${state}" education science environment infrastructure`;

  const stateStories = await fetchFeed(
    googleRss(stateQuery, start, end, locale, ceid),
    "state",
    start,
    end
  );

  const payload = {
    news: {
      ...commonNews,
      state: unique(stateStories).slice(0, 12)
    },
    window: label,
    generatedAt,
    triggerType
  };

  await markNewsRefreshItemSucceeded(
    runId,
    state,
    language,
    payload,
    editionDate
  );

  return (
    payload.news.international.length +
    payload.news.national.length +
    payload.news.state.length +
    payload.news.sports.length
  );
}

/**
 * Resumable refresh engine.
 *
 * Each invocation works within a time budget. Successful editions remain
 * staged in Neon. A later invocation resumes pending and failed editions.
 */
export async function refreshAllStateNews(
  options: {
    triggerType?: "automatic" | "manual";
  } = {}
) {
  const triggerType = options.triggerType || "automatic";
  const now = new Date();
  const editionDate = dateInIndia(now);

  const initialWindow = getWindow(now, triggerType);

  const expected = INDIAN_STATES.length * NEWS_LANGUAGES.length;

  const runId = await startNewsRefreshJob({
    triggerType,
    editionDate,
    windowStart: initialWindow.start,
    windowEnd: initialWindow.end,
    statesExpected: expected,
    languagesExpected: NEWS_LANGUAGES.length
  });

  const failures: string[] = [];
  let storiesSavedThisRun = 0;

  try {
    await initializeNewsRefreshItems(
      runId,
      INDIAN_STATES,
      NEWS_LANGUAGES
    );

    // Recover work abandoned by an interrupted earlier invocation.
    await recoverStaleNewsRefreshItems(runId, 2);

    // Reuse the original time window when resuming a manual refresh.
    const savedCommonResult = await readRefreshCommonPayload(runId);

    const savedPayload = (
      savedCommonResult?.common_payload || {}
    ) as SavedCommonPayload;

    const start = savedPayload.windowStart
      ? new Date(savedPayload.windowStart)
      : initialWindow.start;

    const end = savedPayload.windowEnd
      ? new Date(savedPayload.windowEnd)
      : initialWindow.end;

    const label =
      savedPayload.label || initialWindow.label;

    const generatedAt = new Date().toISOString();

    const commonByLanguage: Partial<
      Record<NewsLanguage, CommonNews>
    > = {
      ...(savedPayload.byLanguage || {})
    };

    // Fetch and persist common news once per language.
    for (const language of NEWS_LANGUAGES) {
      if (commonByLanguage[language]) continue;

      try {
        const common = await collectCommonNews(
          language,
          start,
          end
        );

        commonByLanguage[language] = common;

        await saveRefreshCommonPayload(
          runId,
          {
            windowStart: start.toISOString(),
            windowEnd: end.toISOString(),
            label,
            byLanguage: commonByLanguage
          },
          label
        );
      } catch (error) {
        failures.push(
          `${language} common feeds: ${errorMessage(error)}`
        );
      }
    }

    const deadline = Date.now() + MAX_RUN_MS;

    // Process small batches until the time budget or retry allowance ends.
    while (Date.now() < deadline) {
      const pending = await getPendingNewsRefreshItems(
        runId,
        MAX_ATTEMPTS,
        BATCH_SIZE
      );

      if (pending.length === 0) break;

      const claimResults = await Promise.all(
        pending.map(async (item) => ({
          item,
          claimed: await claimNewsRefreshItem(
            runId,
            item.state,
            item.language,
            MAX_ATTEMPTS
          )
        }))
      );

      const claimed = claimResults.filter(
        (entry) => entry.claimed
      );

      if (claimed.length === 0) break;

      await Promise.all(
        claimed.map(async ({ item }) => {
          const common = commonByLanguage[item.language];

          if (!common) {
            const message =
              `Common ${item.language} news is unavailable for this refresh.`;

            await markNewsRefreshItemFailed(
              runId,
              item.state,
              item.language,
              message
            );

            failures.push(`${item.language} ${item.state}: ${message}`);
            return;
          }

          try {
            const count = await collectStateEdition(
              runId,
              item.state,
              item.language,
              common,
              start,
              end,
              label,
              editionDate,
              triggerType,
              generatedAt
            );

            storiesSavedThisRun += count;
          } catch (error) {
            const message = errorMessage(error);

            await markNewsRefreshItemFailed(
              runId,
              item.state,
              item.language,
              message
            );

            failures.push(
              `${item.language} ${item.state}: ${message}`
            );
          }
        })
      );
    }

    const progress = await getNewsRefreshProgress(runId);

    const complete =
      progress.total === expected &&
      progress.succeeded === expected &&
      progress.running === 0 &&
      progress.pending === 0 &&
      progress.failed === 0;

    if (!complete) {
      const status =
        progress.succeeded === 0 ? "failed" : "partial";

      await finishNewsRefreshJob(runId, {
        status,
        statesCompleted: progress.succeeded,
        languagesCompleted: NEWS_LANGUAGES.filter((language) => {
          // A language is complete only when all 36 states succeeded.
          return INDIAN_STATES.every((state) =>
            progress.succeeded === expected
              ? true
              : false
          );
        }).length,
        storiesSaved: storiesSavedThisRun,
        errors: failures
      });

      return {
        runId,
        triggerType,
        complete: false,
        published: false,
        saved: progress.succeeded,
        expected,
        pending: progress.pending,
        running: progress.running,
        failed: progress.failed,
        storiesSaved: storiesSavedThisRun,
        failures,
        message:
          "Refresh is incomplete. Successful editions are saved and can be resumed. The previous published edition remains unchanged."
      };
    }

    const publication = await publishStagedEdition(
      runId,
      editionDate,
      expected
    );

    await finishNewsRefreshJob(runId, {
      status: "succeeded",
      statesCompleted: progress.succeeded,
      languagesCompleted: NEWS_LANGUAGES.length,
      storiesSaved: storiesSavedThisRun,
      errors: []
    });

    return {
      runId,
      triggerType,
      complete: true,
      published: true,
      saved: publication.staged,
      expected,
      pending: 0,
      running: 0,
      failed: 0,
      storiesSaved: storiesSavedThisRun,
      failures: [],
      message:
        "All 72 state-language editions were successfully published."
    };
  } catch (error) {
    const message = errorMessage(error);

    try {
      const progress = await getNewsRefreshProgress(runId);

      await finishNewsRefreshJob(runId, {
        status: progress.succeeded > 0 ? "partial" : "failed",
        statesCompleted: progress.succeeded,
        languagesCompleted: 0,
        storiesSaved: storiesSavedThisRun,
        errors: [...failures, message]
      });
    } catch {
      // Preserve the original error.
    }

    throw error;
  }
}

function limitWords(text: string, maximum: number) {
  const parts = text.trim().split(/\s+/);

  return parts.length <= maximum
    ? text
    : parts.slice(0, maximum).join(" ") + "…";
}

export async function generateAssembly(input: {
  language: Language;
  stage: string;
  classNo?: number;
  state: string;
  city: string;
  includeWeather?: boolean;
}) {
  const languageCode =
    input.language === "English"
      ? "en"
      : input.language === "Hindi"
        ? "hi"
        : "sa";

  const editionDate = dateInIndia(new Date());

  const stored =
    input.language === "Sanskrit"
      ? null
      : await readDailyEdition(
          input.state,
          input.language,
          editionDate
        );

  const stageCode = (
    input.stage || "preparatory"
  )
    .toLowerCase()
    .replace(/\s+stage$/, "") as
    | "foundational"
    | "preparatory"
    | "middle"
    | "secondary";

  const safeStage = [
    "foundational",
    "preparatory",
    "middle",
    "secondary"
  ].includes(stageCode)
    ? stageCode
    : "preparatory";

  const [thoughtRow, wordRow] = await Promise.all([
    readApprovedThought(safeStage, languageCode),
    readApprovedVocabulary(safeStage, languageCode)
  ]);

  const storySets = (stored as any)?.news || {
    international: [],
    national: [],
    state: [],
    sports: []
  };

  const maxSummaryWords =
    safeStage === "foundational"
      ? 35
      : safeStage === "preparatory"
        ? 55
        : safeStage === "middle"
          ? 75
          : 100;

  const shorten = (items: Story[]) =>
    items.slice(0, 2).map((item) => ({
      ...item,
      summary: limitWords(
        item.summary,
        maxSummaryWords
      )
    }));

  const news = {
    international: shorten(storySets.international || []),
    national: shorten(storySets.national || []),
    state: shorten(storySets.state || []),
    sports: shorten(storySets.sports || [])
  };

  const weather =
    input.includeWeather === false
      ? {
          city: input.city,
          description: "Not selected",
          max: null,
          min: null,
          humidity: null,
          precipitation: null
        }
      : await getWeather(input.city, input.state);

  const date = new Intl.DateTimeFormat("en-IN", {
    timeZone: TZ,
    dateStyle: "full"
  }).format(new Date());

  const warnings: string[] = [];

  if (!thoughtRow) {
    warnings.push(
      `No approved original ${input.language} thought is stored for the ${safeStage} stage. The administrator must collect and approve content.`
    );
  }

  if (!wordRow) {
    warnings.push(
      `No approved original ${input.language} vocabulary is stored for the ${safeStage} stage. The administrator must collect and approve content.`
    );
  }

  if (!stored && input.language !== "Sanskrit") {
    warnings.push(
      "Today's news edition is not stored yet or is unavailable for this state and language."
    );
  }

  if (input.language === "Sanskrit") {
    warnings.push(
      "Sanskrit news is not configured until verified original-language sources are added."
    );
  }

  warnings.push(
    "Only administrator-approved database records are displayed. No cross-language translation is used."
  );

  return {
    date,
    window: (stored as any)?.window || "No edition stored yet",
    news,
    thought: thoughtRow
      ? {
          text: thoughtRow.thought,
          reference:
            thoughtRow.source_name ||
            "Administrator-approved database record"
        }
      : {
          text: "No approved thought available for this stage and language.",
          reference: "Admin content required"
        },
    word: wordRow
      ? {
          word: wordRow.word,
          meaning: wordRow.meaning,
          sentence: wordRow.example_sentence,
          reference:
            wordRow.source_name ||
            "Administrator-approved database record"
        }
      : {
          word: "—",
          meaning:
            "No approved vocabulary available for this stage and language.",
          sentence: "",
          reference: "Admin content required"
        },
    weather,
    warnings
  };
}

async function getWeather(city: string, state: string) {
  if (process.env.WEATHER_API_KEY) {
    try {
      const geoResponse = await fetch(
        `https://api.openweathermap.org/geo/1.0/direct?q=${encodeURIComponent(
          `${city},${state},India`
        )}&limit=1&appid=${process.env.WEATHER_API_KEY}`,
        {
          next: { revalidate: 86400 },
          signal: AbortSignal.timeout(8000)
        }
      );

      if (!geoResponse.ok) {
        throw new Error(
          `Weather geocoding failed (${geoResponse.status})`
        );
      }

      const geo = await geoResponse.json();
      const place = geo?.[0];

      if (!place) {
        throw new Error("City not found by weather provider");
      }

      const forecastResponse = await fetch(
        `https://api.openweathermap.org/data/2.5/forecast?lat=${place.lat}&lon=${place.lon}&appid=${process.env.WEATHER_API_KEY}&units=metric`,
        {
          next: { revalidate: 1800 },
          signal: AbortSignal.timeout(8000)
        }
      );

      if (!forecastResponse.ok) {
        throw new Error(
          `Weather forecast failed (${forecastResponse.status})`
        );
      }

      const forecast = await forecastResponse.json();
      const entries = (forecast.list || []).slice(0, 8);

      if (!entries.length) {
        throw new Error("No forecast data returned");
      }

      const temps = entries.map((entry: any) => entry.main.temp);
      const humidities = entries.map(
        (entry: any) => entry.main.humidity
      );

      const precipitation = Math.max(
        ...entries.map((entry: any) =>
          Math.round((entry.pop || 0) * 100)
        )
      );

      const first = entries[0];

      return {
        city: `${place.name}, ${place.state || place.country}`,
        description:
          first.weather?.[0]?.description ||
          "Conditions unavailable",
        max: Math.round(Math.max(...temps)),
        min: Math.round(Math.min(...temps)),
        humidity: Math.round(
          humidities.reduce(
            (a: number, b: number) => a + b,
            0
          ) / humidities.length
        ),
        precipitation
      };
    } catch (error) {
      console.warn(
        "OpenWeatherMap failed; falling back to Open-Meteo:",
        error
      );
    }
  }

  try {
    const geoResponse = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        city
      )}&count=10&language=en&format=json`,
      {
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(8000)
      }
    );

    if (!geoResponse.ok) {
      throw new Error(
        `Open-Meteo geocoding failed (${geoResponse.status})`
      );
    }

    const geo = await geoResponse.json();

    const normal = (value: string) =>
      value.toLowerCase().replace(/[^a-z]/g, "");

    const place =
      (geo.results || []).find(
        (entry: any) =>
          entry.country_code === "IN" &&
          normal(entry.admin1 || "") === normal(state)
      ) ||
      (geo.results || []).find(
        (entry: any) => entry.country_code === "IN"
      );

    if (!place) {
      throw new Error("City not found in selected state");
    }

    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}` +
      `&longitude=${place.longitude}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
      `&hourly=relative_humidity_2m` +
      `&timezone=${encodeURIComponent(TZ)}&forecast_days=1`;

    const forecastResponse = await fetch(url, {
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(8000)
    });

    if (!forecastResponse.ok) {
      throw new Error(
        `Open-Meteo forecast failed (${forecastResponse.status})`
      );
    }

    const data = await forecastResponse.json();
    const code = data.daily?.weather_code?.[0];

    const maximum = data.daily?.temperature_2m_max?.[0];
    const minimum = data.daily?.temperature_2m_min?.[0];

    if (
      typeof maximum !== "number" ||
      typeof minimum !== "number"
    ) {
      throw new Error("Incomplete weather forecast returned");
    }

    return {
      city: `${place.name}, ${place.admin1 || place.country}`,
      description: weatherText(code),
      max: Math.round(maximum),
      min: Math.round(minimum),
      humidity:
        data.hourly?.relative_humidity_2m?.[8] ?? null,
      precipitation:
        data.daily?.precipitation_probability_max?.[0] ??
        null
    };
  } catch (error) {
    console.warn("Open-Meteo weather lookup failed:", error);

    return {
      city,
      description: "Weather unavailable",
      max: null,
      min: null,
      humidity: null,
      precipitation: null
    };
  }
}

function weatherText(code: number) {
  if (code === 0) return "Clear sky";

  if ([1, 2, 3].includes(code)) {
    return "Partly cloudy";
  }

  if ([45, 48].includes(code)) return "Fog";

  if ([51, 53, 55, 56, 57].includes(code)) {
    return "Drizzle";
  }

  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
    return "Rain";
  }

  if ([71, 73, 75, 77, 85, 86].includes(code)) {
    return "Snow";
  }

  if ([95, 96, 99].includes(code)) {
    return "Thunderstorm";
  }

  return "Variable conditions";
}
