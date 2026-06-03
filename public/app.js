const sourceLang = document.querySelector("#sourceLang");
const targetLang = document.querySelector("#targetLang");
const sourceText = document.querySelector("#sourceText");
const resultText = document.querySelector("#resultText");
const translateButton = document.querySelector("#translateButton");
const swapLang = document.querySelector("#swapLang");
const clearInput = document.querySelector("#clearInput");
const copyResult = document.querySelector("#copyResult");
const useResult = document.querySelector("#useResult");
const charCount = document.querySelector("#charCount");
const providerLabel = document.querySelector("#providerLabel");
const endpoint = document.querySelector("#endpoint");
const apiKey = document.querySelector("#apiKey");
const openaiApiKey = document.querySelector("#openaiApiKey");
const openaiModel = document.querySelector("#openaiModel");
const allowPublicApi = document.querySelector("#allowPublicApi");
const autoSpeak = document.querySelector("#autoSpeak");
const autoTranslateSpeech = document.querySelector("#autoTranslateSpeech");
const historyList = document.querySelector("#historyList");
const clearHistory = document.querySelector("#clearHistory");
const toast = document.querySelector("#toast");
const speechSupport = document.querySelector("#speechSupport");
const speechStatus = document.querySelector("#speechStatus");
const startInterpret = document.querySelector("#startInterpret");
const stopInterpret = document.querySelector("#stopInterpret");
const liveTranscript = document.querySelector("#liveTranscript");
const liveTranslation = document.querySelector("#liveTranslation");
const speechLog = document.querySelector("#speechLog");

const HISTORY_KEY = "translator.history";
const SETTINGS_KEY = "translator.settings.v2";
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

let historyItems = [];
let recognition = null;
let interpreting = false;
let restartTimer = null;
let lastFinalTranscript = "";

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 2200);
}

function loadSettings() {
  const settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
  endpoint.value = settings.endpoint || "";
  apiKey.value = settings.apiKey || "";
  openaiApiKey.value = settings.openaiApiKey || "";
  openaiModel.value = settings.openaiModel || "gpt-4.1-mini";
  allowPublicApi.checked = settings.allowPublicApi !== false;
  autoSpeak.checked = settings.autoSpeak !== false;
  autoTranslateSpeech.checked = settings.autoTranslateSpeech !== false;
}

function saveSettings() {
  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({
      endpoint: endpoint.value.trim(),
      apiKey: apiKey.value.trim(),
      openaiApiKey: openaiApiKey.value.trim(),
      openaiModel: openaiModel.value.trim(),
      allowPublicApi: allowPublicApi.checked,
      autoSpeak: autoSpeak.checked,
      autoTranslateSpeech: autoTranslateSpeech.checked
    })
  );
}

function loadHistory() {
  historyItems = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
  renderHistory();
}

function saveHistory() {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(historyItems.slice(0, 30)));
}

function renderHistory() {
  historyList.innerHTML = "";

  if (!historyItems.length) {
    const empty = document.createElement("p");
    empty.className = "muted-empty";
    empty.textContent = "还没有翻译记录";
    historyList.append(empty);
    return;
  }

  historyItems.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "history-item";
    button.innerHTML = `<strong>${escapeHtml(item.source)}</strong><small>${item.sourceLang} → ${item.targetLang}</small>`;
    button.addEventListener("click", () => {
      sourceLang.value = item.sourceLang;
      targetLang.value = item.targetLang;
      sourceText.value = item.source;
      resultText.textContent = item.result;
      providerLabel.textContent = item.provider;
      updateCharCount();
      showToast(`已载入第 ${index + 1} 条记录`);
    });
    historyList.append(button);
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function addHistory(entry) {
  historyItems = [
    entry,
    ...historyItems.filter((item) => item.source !== entry.source || item.targetLang !== entry.targetLang)
  ].slice(0, 30);
  saveHistory();
  renderHistory();
}

function updateCharCount() {
  charCount.textContent = `${sourceText.value.length} 字符`;
}

async function requestTranslation(text, source, target) {
  const response = await fetch("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      source,
      target,
      endpoint: endpoint.value.trim(),
      apiKey: apiKey.value.trim(),
      openaiApiKey: openaiApiKey.value.trim(),
      openaiModel: openaiModel.value.trim(),
      allowPublicApi: allowPublicApi.checked
    })
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "翻译失败");
  return data;
}

async function translate() {
  const text = sourceText.value.trim();
  if (!text) {
    showToast("请输入要翻译的内容");
    sourceText.focus();
    return;
  }

  saveSettings();
  translateButton.disabled = true;
  translateButton.textContent = "翻译中";
  providerLabel.textContent = "请求翻译服务";

  try {
    const data = await requestTranslation(text, sourceLang.value, targetLang.value);
    resultText.textContent = data.translatedText;
    providerLabel.textContent = data.note ? `${data.provider}，${data.note}` : data.provider;
    addHistory({
      source: text,
      result: data.translatedText,
      sourceLang: sourceLang.value,
      targetLang: targetLang.value,
      provider: data.provider,
      createdAt: Date.now()
    });
  } catch (error) {
    providerLabel.textContent = "翻译失败";
    resultText.textContent = "";
    showToast(error.message || "翻译失败");
  } finally {
    translateButton.disabled = false;
    translateButton.textContent = "翻译";
  }
}

function setupSpeechRecognition() {
  if (!SpeechRecognition) {
    speechSupport.textContent = "当前浏览器不支持 Web Speech 语音识别，请使用新版 Chrome 或 Edge。";
    startInterpret.disabled = true;
    return;
  }

  speechSupport.textContent = "浏览器支持语音识别。首次开始时需要允许麦克风权限。";
  recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    speechStatus.textContent = "正在听英文会议声音";
  };

  recognition.onresult = (event) => {
    let interim = "";
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const transcript = event.results[index][0].transcript.trim();
      if (event.results[index].isFinal) {
        handleFinalTranscript(transcript);
      } else {
        interim += `${transcript} `;
      }
    }

    if (interim.trim()) {
      liveTranscript.textContent = interim.trim();
    }
  };

  recognition.onerror = (event) => {
    const message = event.error === "not-allowed" ? "麦克风权限被拒绝" : `语音识别错误：${event.error}`;
    speechStatus.textContent = message;
    showToast(message);
  };

  recognition.onend = () => {
    if (interpreting) {
      speechStatus.textContent = "语音识别短暂停止，正在自动恢复";
      restartTimer = window.setTimeout(() => {
        try {
          recognition.start();
        } catch (error) {
          speechStatus.textContent = "恢复语音识别失败";
        }
      }, 450);
      return;
    }

    speechStatus.textContent = "同传已停止";
  };
}

async function handleFinalTranscript(transcript) {
  const text = transcript.trim();
  if (!text || text === lastFinalTranscript) return;
  lastFinalTranscript = text;
  liveTranscript.textContent = text;
  appendSpeechLog(text, "翻译中");

  if (!autoTranslateSpeech.checked) return;

  try {
    const data = await requestTranslation(text, "en", "zh-CN");
    liveTranslation.textContent = data.translatedText;
    resultText.textContent = data.translatedText;
    providerLabel.textContent = data.provider;
    sourceText.value = text;
    updateCharCount();
    updateLastSpeechLog(data.translatedText);
    addHistory({
      source: text,
      result: data.translatedText,
      sourceLang: "en",
      targetLang: "zh-CN",
      provider: data.provider,
      createdAt: Date.now()
    });
    speakChinese(data.translatedText);
  } catch (error) {
    liveTranslation.textContent = "翻译失败";
    updateLastSpeechLog(error.message || "翻译失败");
  }
}

function appendSpeechLog(source, translation) {
  const item = document.createElement("article");
  item.className = "speech-log-item";
  item.innerHTML = `<p>${escapeHtml(source)}</p><strong>${escapeHtml(translation)}</strong>`;
  speechLog.prepend(item);
  while (speechLog.children.length > 12) speechLog.lastElementChild.remove();
}

function updateLastSpeechLog(translation) {
  const latest = speechLog.firstElementChild;
  if (!latest) return;
  const target = latest.querySelector("strong");
  target.textContent = translation;
}

function speakChinese(text) {
  if (!autoSpeak.checked || !window.speechSynthesis || !text) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "zh-CN";
  utterance.rate = 1.05;
  utterance.pitch = 1;
  window.speechSynthesis.speak(utterance);
}

function startInterpreter() {
  if (!recognition) return;
  saveSettings();
  sourceLang.value = "en";
  targetLang.value = "zh-CN";
  interpreting = true;
  lastFinalTranscript = "";
  startInterpret.disabled = true;
  stopInterpret.disabled = false;
  liveTranscript.textContent = "正在等待英文语音";
  liveTranslation.textContent = "识别到完整句子后会自动翻译";

  try {
    recognition.start();
  } catch (error) {
    speechStatus.textContent = "语音识别已经在运行";
  }
}

function stopInterpreter() {
  interpreting = false;
  window.clearTimeout(restartTimer);
  startInterpret.disabled = false;
  stopInterpret.disabled = true;
  if (recognition) recognition.stop();
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

sourceText.addEventListener("input", updateCharCount);
translateButton.addEventListener("click", translate);
sourceText.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    translate();
  }
});

swapLang.addEventListener("click", () => {
  if (sourceLang.value === "auto") {
    showToast("自动检测不能交换，请先选择源语言");
    return;
  }

  const oldSourceLang = sourceLang.value;
  sourceLang.value = targetLang.value;
  targetLang.value = oldSourceLang;

  const oldSourceText = sourceText.value;
  sourceText.value = resultText.textContent === "译文会显示在这里" ? "" : resultText.textContent;
  resultText.textContent = oldSourceText || "译文会显示在这里";
  updateCharCount();
});

clearInput.addEventListener("click", () => {
  sourceText.value = "";
  resultText.textContent = "译文会显示在这里";
  providerLabel.textContent = "等待输入";
  updateCharCount();
});

copyResult.addEventListener("click", async () => {
  const text = resultText.textContent.trim();
  if (!text || text === "译文会显示在这里") {
    showToast("没有可复制的译文");
    return;
  }

  await navigator.clipboard.writeText(text);
  showToast("译文已复制");
});

useResult.addEventListener("click", () => {
  const text = resultText.textContent.trim();
  if (!text || text === "译文会显示在这里") return;
  sourceText.value = text;
  resultText.textContent = "译文会显示在这里";
  updateCharCount();
  sourceText.focus();
});

clearHistory.addEventListener("click", () => {
  historyItems = [];
  saveHistory();
  renderHistory();
});

startInterpret.addEventListener("click", startInterpreter);
stopInterpret.addEventListener("click", stopInterpreter);

[endpoint, apiKey, openaiApiKey, openaiModel, allowPublicApi, autoSpeak, autoTranslateSpeech].forEach((control) => {
  control.addEventListener("change", saveSettings);
});

loadSettings();
loadHistory();
setupSpeechRecognition();
updateCharCount();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
