const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || "127.0.0.1";
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".ico": "image/x-icon"
};

const phrasebook = {
  "hello": { zh: "你好", "zh-CN": "你好", ja: "こんにちは", ko: "안녕하세요", fr: "bonjour", es: "hola" },
  "good morning": { zh: "早上好", "zh-CN": "早上好", ja: "おはようございます", ko: "좋은 아침", fr: "bonjour", es: "buenos dias" },
  "thank you": { zh: "谢谢", "zh-CN": "谢谢", ja: "ありがとうございます", ko: "감사합니다", fr: "merci", es: "gracias" },
  "how are you": { zh: "你好吗", "zh-CN": "你好吗", ja: "お元気ですか", ko: "어떻게 지내세요", fr: "comment ca va", es: "como estas" },
  "goodbye": { zh: "再见", "zh-CN": "再见", ja: "さようなら", ko: "안녕히 가세요", fr: "au revoir", es: "adios" },
  "i love you": { zh: "我爱你", "zh-CN": "我爱你", ja: "愛しています", ko: "사랑해요", fr: "je t'aime", es: "te quiero" },
  "what is your name": { zh: "你叫什么名字", "zh-CN": "你叫什么名字", ja: "お名前は何ですか", ko: "이름이 무엇인가요", fr: "comment vous appelez-vous", es: "como te llamas" },
  "let's get started": { zh: "我们开始吧", "zh-CN": "我们开始吧" },
  "can you hear me": { zh: "你能听到我说话吗", "zh-CN": "你能听到我说话吗" },
  "please share your screen": { zh: "请共享你的屏幕", "zh-CN": "请共享你的屏幕" },
  "i have a question": { zh: "我有一个问题", "zh-CN": "我有一个问题" },
  "could you repeat that": { zh: "你能重复一遍吗", "zh-CN": "你能重复一遍吗" },
  "let's move on": { zh: "我们继续下一个话题", "zh-CN": "我们继续下一个话题" },
  "what do you think": { zh: "你怎么看", "zh-CN": "你怎么看" },
  "that makes sense": { zh: "这说得通", "zh-CN": "这说得通" },
  "i agree": { zh: "我同意", "zh-CN": "我同意" },
  "i disagree": { zh: "我不同意", "zh-CN": "我不同意" },
  "we need to follow up": { zh: "我们需要跟进", "zh-CN": "我们需要跟进" },
  "thank you everyone": { zh: "谢谢大家", "zh-CN": "谢谢大家" },
  "你好": { en: "hello", ja: "こんにちは", ko: "안녕하세요", fr: "bonjour", es: "hola" },
  "谢谢": { en: "thank you", ja: "ありがとうございます", ko: "감사합니다", fr: "merci", es: "gracias" },
  "再见": { en: "goodbye", ja: "さようなら", ko: "안녕히 가세요", fr: "au revoir", es: "adios" }
};

const LANGUAGE_NAMES = {
  auto: "auto-detected language",
  "zh-CN": "Simplified Chinese",
  zh: "Simplified Chinese",
  en: "English",
  ja: "Japanese",
  ko: "Korean",
  fr: "French",
  es: "Spanish",
  de: "German",
  ru: "Russian"
};

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function getRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) {
        req.destroy();
        reject(new Error("请求内容过大"));
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const requested = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const filePath = path.normalize(path.join(PUBLIC_DIR, requested));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    res.writeHead(200, {
      "Content-Type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream"
    });
    res.end(data);
  });
}

function normalizeLanguage(language) {
  if (!language || language === "auto") return "auto";
  if (language === "zh") return "zh-CN";
  return language;
}

function languageName(language) {
  return LANGUAGE_NAMES[language] || language || "the target language";
}

function timeoutSignal(ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return {
    signal: controller.signal,
    clear: () => clearTimeout(timer)
  };
}

async function translateWithLibre({ text, source, target, endpoint, apiKey }) {
  const baseUrl = endpoint || process.env.LIBRETRANSLATE_URL;
  if (!baseUrl) return null;

  const timeout = timeoutSignal(6000);
  const response = await fetch(new URL("/translate", baseUrl), {
    method: "POST",
    signal: timeout.signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      q: text,
      source: source === "auto" ? "auto" : source,
      target: normalizeLanguage(target).replace("zh-CN", "zh"),
      format: "text",
      api_key: apiKey || process.env.LIBRETRANSLATE_API_KEY || undefined
    })
  }).finally(timeout.clear);

  if (!response.ok) {
    throw new Error(`LibreTranslate 返回 ${response.status}`);
  }

  const data = await response.json();
  return {
    translatedText: data.translatedText,
    provider: "LibreTranslate"
  };
}

function extractOpenAIOutput(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  if (!Array.isArray(data.output)) return "";
  return data.output
    .flatMap((item) => Array.isArray(item.content) ? item.content : [])
    .map((content) => content.text || "")
    .join("")
    .trim();
}

async function translateWithOpenAI({ text, source, target, openaiApiKey, openaiModel }) {
  const apiKey = openaiApiKey || process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const model = openaiModel || process.env.OPENAI_MODEL || "gpt-4.1-mini";
  const sourceName = source === "auto" ? "the detected source language" : languageName(source);
  const targetName = languageName(target);
  const timeout = timeoutSignal(12000);

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    signal: timeout.signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      instructions: [
        "You are a professional conference interpreter and technical translator.",
        "Translate faithfully and naturally. Preserve product names, abbreviations, code, and UI terms when appropriate.",
        "Return only the translated text, with no explanations, quotes, or labels."
      ].join(" "),
      input: `Translate from ${sourceName} to ${targetName}:\n\n${text}`,
      temperature: 0.2
    })
  }).finally(timeout.clear);

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`OpenAI 返回 ${response.status}: ${detail.slice(0, 160)}`);
  }

  const data = await response.json();
  const translatedText = extractOpenAIOutput(data);
  if (!translatedText) {
    throw new Error("OpenAI 未返回译文");
  }

  return { translatedText, provider: `OpenAI ${model}` };
}

async function translateWithGoogle({ text, source, target }) {
  const from = source === "auto" ? "auto" : normalizeLanguage(source);
  const to = normalizeLanguage(target);
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", from);
  url.searchParams.set("tl", to.replace("zh-CN", "zh-CN"));
  url.searchParams.set("dt", "t");
  url.searchParams.set("q", text);

  const timeout = timeoutSignal(1800);
  const response = await fetch(url, {
    method: "GET",
    signal: timeout.signal,
    headers: {
      "User-Agent": "Mozilla/5.0"
    }
  }).finally(timeout.clear);

  if (!response.ok) {
    throw new Error(`Google Translate 返回 ${response.status}`);
  }

  const data = await response.json();
  const translatedText = Array.isArray(data?.[0])
    ? data[0].map((part) => part?.[0] || "").join("").trim()
    : "";

  if (!translatedText) {
    throw new Error("Google Translate 未返回译文");
  }

  return { translatedText, provider: "Google Translate" };
}

function splitForTranslation(text, maxLength = 450) {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (normalized.length <= maxLength) return [normalized];

  const parts = [];
  const blocks = normalized.split(/(\n{2,})/);

  for (const block of blocks) {
    if (!block.trim()) continue;
    const sentences = block
      .split(/(?<=[.!?。！？])\s+/)
      .filter(Boolean);

    for (const sentence of sentences.length ? sentences : [block]) {
      if (sentence.length <= maxLength) {
        parts.push(sentence.trim());
        continue;
      }

      const words = sentence.split(/\s+/);
      let current = "";
      for (const word of words) {
        const next = current ? `${current} ${word}` : word;
        if (next.length > maxLength && current) {
          parts.push(current);
          current = word;
        } else {
          current = next;
        }
      }
      if (current) parts.push(current);
    }
  }

  const merged = [];
  for (const part of parts) {
    const last = merged[merged.length - 1];
    if (last && `${last} ${part}`.length <= maxLength) {
      merged[merged.length - 1] = `${last} ${part}`;
    } else {
      merged.push(part);
    }
  }

  return merged;
}

async function translateWithMyMemorySingle({ text, source, target }) {
  const from = source === "auto" ? "en" : normalizeLanguage(source);
  const to = normalizeLanguage(target);
  const url = new URL("https://api.mymemory.translated.net/get");
  url.searchParams.set("q", text);
  url.searchParams.set("langpair", `${from}|${to}`);

  const timeout = timeoutSignal(3500);
  const response = await fetch(url, { method: "GET", signal: timeout.signal }).finally(timeout.clear);
  if (!response.ok) {
    throw new Error(`MyMemory 返回 ${response.status}`);
  }

  const data = await response.json();
  const translatedText = data?.responseData?.translatedText;
  if (!translatedText) {
    throw new Error("MyMemory 未返回译文");
  }

  if (/QUERY LENGTH LIMIT EXCEEDED/i.test(translatedText)) {
    throw new Error("MyMemory 单段长度超限");
  }

  if (data?.responseStatus && Number(data.responseStatus) >= 400) {
    throw new Error(translatedText);
  }

  return { translatedText, provider: "MyMemory" };
}

async function translateWithMyMemory({ text, source, target }) {
  const chunks = splitForTranslation(text);
  const translated = [];

  for (const chunk of chunks) {
    const result = await translateWithMyMemorySingle({ text: chunk, source, target });
    translated.push(result.translatedText);
  }

  return {
    translatedText: translated.join("\n").replace(/\n{3,}/g, "\n\n"),
    provider: chunks.length > 1 ? `MyMemory 分段翻译 (${chunks.length} 段)` : "MyMemory"
  };
}

function translateLocally({ text, target }) {
  const trimmed = text.trim();
  const direct = phrasebook[trimmed] || phrasebook[trimmed.toLowerCase()];
  const translatedText = direct?.[target] || direct?.[normalizeLanguage(target)];

  if (translatedText) {
    return { translatedText, provider: "本地短语词库" };
  }

  return {
    translatedText: `暂未接入可用翻译服务。原文：${text}`,
    provider: "本地兜底"
  };
}

async function handleTranslate(req, res) {
  try {
    const rawBody = await getRequestBody(req);
    const payload = JSON.parse(rawBody || "{}");
    const text = String(payload.text || "").trim();
    const source = payload.source || "auto";
    const target = payload.target || "zh-CN";

    if (!text) {
      sendJson(res, 400, { error: "请输入要翻译的文本" });
      return;
    }

    let result = null;
    let lastError = null;

    try {
      result = await translateWithOpenAI({
        text,
        source,
        target,
        openaiApiKey: payload.openaiApiKey,
        openaiModel: payload.openaiModel
      });
    } catch (error) {
      lastError = error;
    }

    if (!result) try {
      result = await translateWithLibre({
        text,
        source,
        target,
        endpoint: payload.endpoint,
        apiKey: payload.apiKey
      });
    } catch (error) {
      lastError = error;
    }

    if (!result && payload.allowPublicApi !== false) {
      try {
        result = await translateWithGoogle({ text, source, target });
      } catch (error) {
        lastError = error;
      }
    }

    if (!result && payload.allowPublicApi !== false) {
      try {
        result = await translateWithMyMemory({ text, source, target });
      } catch (error) {
        lastError = error;
      }
    }

    if (!result) {
      result = translateLocally({ text, target });
      if (lastError) result.note = lastError.message;
    }

    sendJson(res, 200, result);
  } catch (error) {
    sendJson(res, 500, { error: error.message || "翻译失败" });
  }
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/translate") {
    handleTranslate(req, res);
    return;
  }

  if (req.method === "GET") {
    serveStatic(req, res);
    return;
  }

  res.writeHead(405);
  res.end("Method not allowed");
});

server.listen(PORT, HOST, () => {
  const shownHost = HOST === "0.0.0.0" ? "localhost" : HOST;
  console.log(`Translator is running at http://${shownHost}:${PORT}`);
});
