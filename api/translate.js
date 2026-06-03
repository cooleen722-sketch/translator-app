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

const phrasebook = {
  hello: { "zh-CN": "你好", zh: "你好" },
  "good morning": { "zh-CN": "早上好", zh: "早上好" },
  "thank you": { "zh-CN": "谢谢", zh: "谢谢" },
  goodbye: { "zh-CN": "再见", zh: "再见" },
  "let's get started": { "zh-CN": "我们开始吧", zh: "我们开始吧" },
  "can you hear me": { "zh-CN": "你能听到我说话吗", zh: "你能听到我说话吗" },
  "please share your screen": { "zh-CN": "请共享你的屏幕", zh: "请共享你的屏幕" },
  "i have a question": { "zh-CN": "我有一个问题", zh: "我有一个问题" },
  "could you repeat that": { "zh-CN": "你能重复一遍吗", zh: "你能重复一遍吗" },
  "let's move on": { "zh-CN": "我们继续下一个话题", zh: "我们继续下一个话题" }
};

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

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");

  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) {
        reject(new Error("请求内容过大"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(JSON.parse(body || "{}")));
    req.on("error", reject);
  });
}

function extractOpenAIOutput(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  if (!Array.isArray(data.output)) return "";
  return data.output
    .flatMap((item) => (Array.isArray(item.content) ? item.content : []))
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
    throw new Error(`OpenAI 返回 ${response.status}`);
  }

  const data = await response.json();
  const translatedText = extractOpenAIOutput(data);
  if (!translatedText) throw new Error("OpenAI 未返回译文");
  return { translatedText, provider: `OpenAI ${model}` };
}

async function translateWithGoogle({ text, source, target }) {
  const from = source === "auto" ? "auto" : normalizeLanguage(source);
  const to = normalizeLanguage(target);
  const url = new URL("https://translate.googleapis.com/translate_a/single");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", from);
  url.searchParams.set("tl", to);
  url.searchParams.set("dt", "t");
  url.searchParams.set("q", text);

  const timeout = timeoutSignal(1800);
  const response = await fetch(url, {
    method: "GET",
    signal: timeout.signal,
    headers: { "User-Agent": "Mozilla/5.0" }
  }).finally(timeout.clear);

  if (!response.ok) throw new Error(`Google Translate 返回 ${response.status}`);

  const data = await response.json();
  const translatedText = Array.isArray(data?.[0])
    ? data[0].map((part) => part?.[0] || "").join("").trim()
    : "";

  if (!translatedText) throw new Error("Google Translate 未返回译文");
  return { translatedText, provider: "Google Translate" };
}

function splitForTranslation(text, maxLength = 450) {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (normalized.length <= maxLength) return [normalized];

  const parts = [];
  const sentences = normalized.split(/(?<=[.!?。！？])\s+/).filter(Boolean);

  for (const sentence of sentences.length ? sentences : [normalized]) {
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

  return parts;
}

async function translateWithMyMemorySingle({ text, source, target }) {
  const from = source === "auto" ? "en" : normalizeLanguage(source);
  const to = normalizeLanguage(target);
  const url = new URL("https://api.mymemory.translated.net/get");
  url.searchParams.set("q", text);
  url.searchParams.set("langpair", `${from}|${to}`);

  const timeout = timeoutSignal(3500);
  const response = await fetch(url, { method: "GET", signal: timeout.signal }).finally(timeout.clear);
  if (!response.ok) throw new Error(`MyMemory 返回 ${response.status}`);

  const data = await response.json();
  const translatedText = data?.responseData?.translatedText;
  if (!translatedText) throw new Error("MyMemory 未返回译文");
  if (/QUERY LENGTH LIMIT EXCEEDED/i.test(translatedText)) throw new Error("MyMemory 单段长度超限");
  if (data?.responseStatus && Number(data.responseStatus) >= 400) throw new Error(translatedText);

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

  if (translatedText) return { translatedText, provider: "本地短语词库" };

  return {
    translatedText: `暂未接入可用翻译服务。原文：${text}`,
    provider: "本地兜底"
  };
}

async function translate(payload) {
  const text = String(payload.text || "").trim();
  const source = payload.source || "auto";
  const target = payload.target || "zh-CN";

  if (!text) throw new Error("请输入要翻译的文本");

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

  return result;
}

module.exports = async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "POST") {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  try {
    const payload = await readBody(req);
    const result = await translate(payload);
    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (error) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: error.message || "翻译失败" }));
  }
};

module.exports.translate = translate;
