// server.js
// Simple local backend for Mani MacroBot
// - Serves static files from /public
// - Proxies NewsAPI requests (avoids browser CORS / dev-plan limitations)
// - Proxies LLM calls to Ollama on http://localhost:11434

const express = require("express");
const path = require("path");

const app = express();
const PORT = 3000;

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// ---- Proxy to NewsAPI ---- //
// We let the frontend send the API key in the body for simplicity.
// For a more secure setup, you could store API key in an env variable here instead.

app.post("/api/news", async (req, res) => {
  try {
    const { apiKey, query, fromDate, toDate, pageSize } = req.body || {};

    if (!apiKey) {
      return res.status(400).json({ error: "Missing NewsAPI key" });
    }
    if (!query) {
      return res.status(400).json({ error: "Missing query" });
    }

    const params = new URLSearchParams({
      apiKey,
      q: query,
      from: fromDate || "",
      to: toDate || "",
      language: "en",
      sortBy: "publishedAt",
      pageSize: String(pageSize || 20),
    });

    const url = `https://newsapi.org/v2/everything?${params.toString()}`;

    const upstream = await fetch(url);
    const data = await upstream.json();

    if (!upstream.ok) {
      // Mirror NewsAPI error to frontend
      return res.status(upstream.status).json(data);
    }

    res.json(data);
  } catch (err) {
    console.error("Error in /api/news:", err);
    res.status(500).json({ error: "Internal server error in /api/news" });
  }
});

// ---- Proxy to Ollama ---- //

app.post("/api/llm", async (req, res) => {
  try {
    const { model, prompt } = req.body || {};
    if (!prompt) {
      return res.status(400).json({ error: "Missing prompt" });
    }

    const bodyForOllama = {
      model: model || "llama3",
      prompt,
      stream: false,
    };

    const upstream = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bodyForOllama),
    });

    const data = await upstream.json();

    if (!upstream.ok) {
      return res.status(upstream.status).json(data);
    }

    res.json(data);
  } catch (err) {
    console.error("Error in /api/llm:", err);
    res.status(500).json({ error: "Internal server error in /api/llm" });
  }
});

// ---- Start server ---- //

app.listen(PORT, () => {
  console.log(`Mani MacroBot server listening at http://localhost:${PORT}`);
});