// app.js

// ---- Topic definitions & keyword tagging ---- //

const TOPICS = {
  india: {
    label: "India",
    query:
      '(India OR Indian economy OR RBI OR "Reserve Bank of India" OR Nifty OR Sensex) AND (geopolitics OR election OR budget OR policy OR war OR sanctions OR trade OR inflation OR rates)',
    keywords: [
      "india",
      "indian",
      "rbi",
      "nifty",
      "sensex",
      "modi",
      "lok sabha",
      "rupee",
    ],
  },
  canada: {
    label: "Canada / US",
    query:
      '(Canada OR Canadian economy OR "Bank of Canada" OR US OR USA OR America) AND (rates OR inflation OR housing OR policy OR election OR sanctions OR trade OR debt ceiling)',
    keywords: [
      "canada",
      "canadian",
      "toronto",
      "bank of canada",
      "boc",
      "usa",
      "u.s.",
      "federal reserve",
      "fed",
      "us economy",
    ],
  },
  em: {
    label: "Emerging Markets",
    query:
      '("emerging markets" OR EM OR Brazil OR China OR Russia OR Turkey OR South Africa OR Indonesia OR Mexico) AND (crisis OR default OR sanctions OR war OR trade OR currency OR debt)',
    keywords: [
      "emerging market",
      "em",
      "brazil",
      "china",
      "russia",
      "turkey",
      "south africa",
      "indonesia",
      "mexico",
    ],
  },
  rates: {
    label: "Rates & Inflation",
    query:
      '(inflation OR "interest rates" OR yields OR bonds OR "central bank") AND (hike OR cut OR meeting OR decision OR pivot)',
    keywords: [
      "inflation",
      "rate hike",
      "rate cut",
      "interest rate",
      "central bank",
      "bond yield",
      "yields",
    ],
  },
  energy: {
    label: "Energy / Oil",
    query:
      '(oil OR energy OR OPEC OR "supply disruption" OR gas pipeline) AND (sanctions OR war OR production cut OR outage OR embargo)',
    keywords: [
      "oil",
      "brent",
      "wti",
      "opec",
      "energy",
      "gas pipeline",
      "supply disruption",
      "embargo",
      "oil prices",
    ],
  },
};

// Tagging/scoring helper
function tagAndScoreArticle(article) {
  const text =
    (article.title || "") +
    " " +
    (article.description || "") +
    " " +
    (article.content || "");
  const lower = text.toLowerCase();

  const tags = [];
  let score = 0;

  for (const [key, topic] of Object.entries(TOPICS)) {
    if (topic.keywords.some((kw) => lower.includes(kw.toLowerCase()))) {
      tags.push(topic.label);
      score += 1;
    }
  }

  const strongSignals = [
    "war",
    "invasion",
    "sanction",
    "default",
    "crisis",
    "recession",
    "oil shock",
    "missile",
    "escalation",
    "tariff",
    "trade war",
    "budget",
  ];

  if (strongSignals.some((kw) => lower.includes(kw))) {
    score += 1;
  }

  return { tags: [...new Set(tags)], score };
}

function formatDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ---- DOM elements ---- //

const form = document.getElementById("config-form");
const runBtn = document.getElementById("run-btn");
const statusEl = document.getElementById("status");
const summaryOutput = document.getElementById("summary-output");
const articlesOutput = document.getElementById("articles-output");

// ---- Main flow ---- //

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearOutputs();
  const config = readConfigFromForm();
  if (!config) return;

  try {
    setStatus("Fetching news from backend…");
    setLoading(true);

    const allArticles = await fetchAllTopics(config);
    setStatus(`Fetched ${allArticles.length} articles. Filtering & tagging…`);

    const processed = processArticles(allArticles);

    renderArticles(processed);

    setStatus(
      `Kept ${processed.length} relevant articles. Asking Ollama for summary…`
    );

    const summaryText = await summarizeWithLocalLLM(processed, config);
    renderSummary(summaryText);
    setStatus("Done ✅");
  } catch (err) {
    console.error(err);
    setStatus(
      "Error: " +
        (err && err.message
          ? err.message
          : "Something went wrong. See console.")
    );
  } finally {
    setLoading(false);
  }
});

// ---- Config & dates ---- //

function readConfigFromForm() {
  const apiKeyInput = document.getElementById("news-api-key");
  const daysInput = document.getElementById("days");
  const maxArticlesInput = document.getElementById("max-articles");
  const llmModelInput = document.getElementById("llm-model");

  const apiKey = apiKeyInput.value.trim();
  if (!apiKey) {
    alert("Please enter your NewsAPI key.");
    return null;
  }

  const days = Number(daysInput.value) || 3;
  const maxArticles = Number(maxArticlesInput.value) || 15;

  const llmModel = llmModelInput.value.trim() || "llama3";

  const selectedTopics = Array.from(
    document.querySelectorAll(".checkbox-group input:checked")
  ).map((el) => el.value);

  if (selectedTopics.length === 0) {
    alert("Please select at least one topic.");
    return null;
  }

  const now = new Date();
  const toDate = now.toISOString().split("T")[0];
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const fromDate = from.toISOString().split("T")[0];

  return {
    apiKey,
    fromDate,
    toDate,
    selectedTopics,
    maxArticles,
    llmModel,
  };
}

// ---- Fetching & processing ---- //

async function fetchAllTopics(config) {
  const { apiKey, fromDate, toDate, selectedTopics, maxArticles } = config;
  const results = [];

  for (const topicKey of selectedTopics) {
    const topic = TOPICS[topicKey];
    if (!topic) continue;

    setStatus(`Fetching: ${topic.label}…`);

    const res = await fetch("/api/news", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apiKey,
        query: topic.query,
        fromDate,
        toDate,
        pageSize: maxArticles,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(
        `NewsAPI error for ${topic.label}: ${data.message || JSON.stringify(data)}`
      );
    }

    if (Array.isArray(data.articles)) {
      data.articles.forEach((a) =>
        results.push({ ...a, _topicKey: topicKey })
      );
    }
  }

  return results;
}

function processArticles(articles) {
  const processed = articles
    .map((article) => {
      const { tags, score } = tagAndScoreArticle(article);
      return {
        ...article,
        _tags: tags,
        _score: score,
      };
    })
    .filter((a) => a._score > 0)
    .sort((a, b) => {
      if (b._score !== a._score) return b._score - a._score;
      return (
        new Date(b.publishedAt || 0).getTime() -
        new Date(a.publishedAt || 0).getTime()
      );
    });

  const seen = new Set();
  const unique = [];
  for (const a of processed) {
    const key = a.url || a.title;
    if (key && !seen.has(key)) {
      seen.add(key);
      unique.push(a);
    }
  }

  return unique;
}

// ---- Local LLM summary via backend (Ollama) ---- //

async function summarizeWithLocalLLM(articles, config) {
  if (!articles.length) {
    return "No high-relevance articles found in the selected window. No action needed – this is probably a 'stay the course' day.";
  }

  const top = articles.slice(0, 25);

  const bulletLines = top.map((a, idx) => {
    const tags = a._tags && a._tags.length ? ` [${a._tags.join(", ")}]` : "";
    const source = a.source && a.source.name ? ` (${a.source.name})` : "";
    return `${idx + 1}. ${a.title || "Untitled"}${tags}${source}`;
  });

  const headlinesBlock = bulletLines.join("\n");

  const prompt = `
You are a macro & geopolitics investing assistant for an investor named Mani.

Profile:
- Age 34
- Moderate risk tolerance
- Long-term horizon (retirement focused, 15–25+ years)
- Main exposures: India mutual funds, Canadian equity/ETFs, Emerging Markets ETFs
- Wants help turning geopolitics & macro news into "ignore / watch / act" signals, not trading tips.

Below are recent headlines and tags. Group them into 3–6 big themes, then:

1. For each theme:
   - Give a 1–2 sentence summary of what's happening.
   - Classify it as:
     (A) "Watch only, no portfolio action"
     (B) "Consider gradual rebalancing / opportunity"
     (C) "Major risk – review exposure"
   - Explain why in Mani's context (India, Canada, EM, long-term).

2. Then give a short section: "What this means for Mani this week" with 3–5 bullet points:
   - Focus on high-level actions only (e.g. "stay the course", "add slowly to EM on weakness", "avoid concentrated exposure to X").
   - Emphasize not over-trading on noise.

Headlines:
${headlinesBlock}
`;

  const res = await fetch("/api/llm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.llmModel || "llama3",
      prompt,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(
      `Local LLM error: ${data.error || JSON.stringify(data).slice(0, 120)}`
    );
  }

  const text =
    data.response ||
    (Array.isArray(data.choices) && data.choices[0]?.message?.content) ||
    JSON.stringify(data, null, 2);

  return text;
}

// ---- Rendering helpers ---- //

function clearOutputs() {
  summaryOutput.textContent =
    "Click “Fetch News & Generate Summary” to create today’s digest.";
  summaryOutput.classList.add("placeholder");
  articlesOutput.innerHTML =
    '<p class="placeholder">Articles will appear here after running.</p>';
}

function renderSummary(text) {
  summaryOutput.textContent = text;
  summaryOutput.classList.remove("placeholder");
}

function renderArticles(articles) {
  if (!articles.length) {
    articlesOutput.innerHTML =
      '<p class="placeholder">No relevant articles found for the selected window and topics.</p>';
    return;
  }

  const frag = document.createDocumentFragment();

  articles.forEach((a) => {
    const card = document.createElement("article");
    card.className = "article-card";

    const title = document.createElement("h3");
    if (a.url) {
      const link = document.createElement("a");
      link.href = a.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = a.title || "Untitled article";
      title.appendChild(link);
    } else {
      title.textContent = a.title || "Untitled article";
    }

    const meta = document.createElement("div");
    meta.className = "article-meta";
    const sourceName = a.source && a.source.name ? a.source.name : "Unknown source";
    meta.textContent = `${sourceName} · ${formatDate(a.publishedAt)} · Score ${a._score}`;

    const desc = document.createElement("p");
    desc.textContent = a.description || a.content || "";

    card.appendChild(title);
    card.appendChild(meta);
    card.appendChild(desc);

    if (a._tags && a._tags.length) {
      const tagsEl = document.createElement("div");
      tagsEl.className = "article-tags";
      a._tags.forEach((t) => {
        const span = document.createElement("span");
        span.className = "tag-pill";
        span.textContent = t;
        tagsEl.appendChild(span);
      });
      card.appendChild(tagsEl);
    }

    frag.appendChild(card);
  });

  articlesOutput.innerHTML = "";
  articlesOutput.appendChild(frag);
}

// ---- UI helpers ---- //

function setStatus(msg) {
  statusEl.textContent = msg;
}

function setLoading(isLoading) {
  runBtn.disabled = isLoading;
}