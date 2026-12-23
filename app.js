const state = {
  media: [],
  clips: [],
  captions: [],
  current: null,
  selectedClipId: null,
  duration: 0,
  playbackTimer: null,
  history: [],
  redo: []
};

const $ = (id) => document.getElementById(id);

function formatTime(seconds) {
  seconds = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function saveSnapshot() {
  state.history.push(JSON.stringify({
    clips: state.clips,
    captions: state.captions
  }));
  if (state.history.length > 30) state.history.shift();
  state.redo = [];
}

function undo() {
  if (!state.history.length) return;
  state.redo.push(JSON.stringify({ clips: state.clips, captions: state.captions }));
  restoreSnapshot(state.history.pop());
}

function redo() {
  if (!state.redo.length) return;
  state.history.push(JSON.stringify({ clips: state.clips, captions: state.captions }));
  restoreSnapshot(state.redo.pop());
}

function restoreSnapshot(snapshot) {
  const data = JSON.parse(snapshot);
  state.clips = data.clips;
  state.captions = data.captions;
  renderTimeline();
  renderCaptions();
}

async function addFiles(files) {
  for (const file of files) {
    if (!file.type.startsWith("video") && !file.type.startsWith("audio")) continue;
    const url = URL.createObjectURL(file);
    const media = {
      id: crypto.randomUUID(),
      name: file.name,
      type: file.type.startsWith("video") ? "video" : "audio",
      url,
      file
    };
    state.media.push(media);
  }
  renderMedia();
  if (state.media.length && !state.current) {
    loadMedia(state.media[0]);
  }
}

function renderMedia() {
  const grid = $("mediaGrid");
  grid.querySelectorAll(".media-item").forEach((item) => item.remove());
  for (const media of state.media) {
    const card = document.createElement("div");
    card.className = "media-item";
    card.dataset.id = media.id;
    card.title = media.name;
    if (media.type === "video") {
      const video = document.createElement("video");
      video.src = media.url;
      video.muted = true;
      card.appendChild(video);
    } else {
      card.style.display = "grid";
      card.style.placeItems = "center";
      card.textContent = "♫";
    }
    const badge = document.createElement("span");
    badge.className = "media-type";
    badge.textContent = media.type;
    card.appendChild(badge);
    card.addEventListener("dblclick", () => loadMedia(media));
    card.addEventListener("click", () => addClip(media));
    grid.appendChild(card);
  }
}

function loadMedia(media) {
  state.current = media;
  const preview = $("preview");
  preview.src = media.url;
  preview.load();
  preview.classList.toggle("visible", media.type === "video");
  $("canvasEmpty").classList.toggle("hidden", media.type === "video");
  preview.onloadedmetadata = () => {
    state.duration = preview.duration || 0;
    $("durationTime").textContent = formatTime(state.duration);
  };
}

function addClip(media) {
  saveSnapshot();
  const preview = $("preview");
  let start = preview.currentTime || 0;
  let end = Math.max(start + 5, 5);
  if (media.type === "video") end = Math.min(state.duration || end, end);
  const clip = {
    id: crypto.randomUUID(),
    mediaId: media.id,
    name: media.name,
    type: media.type,
    start,
    end
  };
  state.clips.push(clip);
  state.selectedClipId = clip.id;
  loadMedia(media);
  renderTimeline();
  $("timelineStatus").textContent = `${state.clips.length} clip(s) on timeline`;
}

function renderTimeline() {
  $("videoTrack").innerHTML = "";
  $("audioTrack").innerHTML = "";
  $("textTrack").innerHTML = "";
  state.clips.forEach((clip, index) => {
    const el = document.createElement("div");
    el.className = `timeline-clip ${clip.type === "audio" ? "audio" : ""}`;
    el.dataset.id = clip.id;
    if (state.selectedClipId === clip.id) el.classList.add("selected");
    el.style.left = `${clip.start * 16}px`;
    el.style.width = `${Math.max(6, (clip.end - clip.start) * 16)}px`;
    el.textContent = clip.name;
    el.addEventListener("click", () => selectClip(clip.id));
    (clip.type === "audio" ? $("audioTrack") : $("videoTrack")).appendChild(el);
  });
  state.captions.forEach((caption) => {
    const el = document.createElement("div");
    el.className = "timeline-clip text";
    el.dataset.id = caption.id;
    el.style.left = `${caption.start * 16}px`;
    el.style.width = `${Math.max(6, (caption.end - caption.start) * 16)}px`;
    el.textContent = caption.text;
    $("textTrack").appendChild(el);
  });
  updatePlayhead();
}

function selectClip(id) {
  state.selectedClipId = id;
  renderTimeline();
}

function updatePlayhead() {
  const preview = $("preview");
  const time = preview.currentTime || 0;
  $("playhead").style.left = `${52 + time * 16}px`;
  $("seekRange").value = state.duration ? (time / state.duration) * 100 : 0;
  $("currentTime").textContent = formatTime(time);
  const caption = state.captions.find((item) => time >= item.start && time <= item.end);
  $("captionPreview").textContent = caption ? caption.text : "";
}

function splitSelected() {
  const preview = $("preview");
  const time = preview.currentTime || 0;
  if (!state.selectedClipId) {
    addUserMessage(`Playhead par split: ${formatTime(time)}`);
    return;
  }
  saveSnapshot();
  const index = state.clips.findIndex((clip) => clip.id === state.selectedClipId);
  const clip = state.clips[index];
  if (!clip || time <= clip.start || time >= clip.end) return;
  const second = { ...clip, id: crypto.randomUUID(), start: time };
  clip.end = time;
  state.clips.splice(index + 1, 0, second);
  renderTimeline();
  addAIMessage(`Clip ${formatTime(time)} par split hua.`);
}

function deleteSelected() {
  if (!state.selectedClipId) return;
  saveSnapshot();
  state.clips = state.clips.filter((clip) => clip.id !== state.selectedClipId);
  state.selectedClipId = null;
  renderTimeline();
  $("timelineStatus").textContent = "Clip deleted";
}

function addCaption(text = "New caption") {
  saveSnapshot();
  const time = $("preview").currentTime || 0;
  const caption = { id: crypto.randomUUID(), text, start: time, end: Math.min(time + 5, state.duration || time + 5) };
  state.captions.push(caption);
  renderCaptions();
  renderTimeline();
}

function renderCaptions() {
  const list = $("captionsList");
  list.innerHTML = "";
  state.captions.forEach((caption) => {
    const row = document.createElement("div");
    row.className = "caption-row";
    const input = document.createElement("input");
    input.value = caption.text;
    input.addEventListener("change", () => {
      caption.text = input.value;
      renderTimeline();
    });
    const time = document.createElement("small");
    time.textContent = `${formatTime(caption.start)} — ${formatTime(caption.end)}`;
    row.append(input, time);
    list.appendChild(row);
  });
}

function addAIMessage(text) {
  const log = $("aiLog");
  const el = document.createElement("div");
  el.className = "ai-message";
  el.textContent = text;
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
}

function addUserMessage(text) {
  const log = $("aiLog");
  const el = document.createElement("div");
  el.className = "ai-message user";
  el.textContent = text;
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
}

async function runLocalCommand(raw) {
  raw = String(raw ?? "").trim();
  const command = raw.toLowerCase();
  addUserMessage(raw);

  if (command.includes("split")) {
    const match = command.match(/(\d+(?:\.\d+)?)\s*(second|seconds|sec|s)/);
    if (match) $("preview").currentTime = Number(match[1]);
    splitSelected();
    return;
  }
  if (command.includes("delete") || command.includes("remove")) {
    deleteSelected();
    addAIMessage("Selected clip remove kar diya.");
    return;
  }
  if (command.includes("caption") || command.includes("text")) {
    const text = raw.replace(/.*?(caption|text)\s*/i, "").trim() || "New caption";
    addCaption(text);
    addAIMessage(`Caption add hua: “${text}”`);
    return;
  }
  if (command.includes("mute") || command.includes("volume 0")) {
    $("preview").muted = true;
    addAIMessage("Audio mute kar diya.");
    return;
  }
  if (command.includes("unmute")) {
    $("preview").muted = false;
    addAIMessage("Audio unmute kar diya.");
    return;
  }
  if (command.includes("play")) {
    await $("preview").play();
    addAIMessage("Preview play kar raha hoon.");
    return;
  }
  if (command.includes("pause") || command.includes("stop")) {
    $("preview").pause();
    addAIMessage("Preview pause ho gaya.");
    return;
  }

  await runExternalAI(raw);
}

async function runExternalAI(prompt) {
  const settings = JSON.parse(localStorage.getItem("jadu-ai-settings") || "{}");
  if (!settings.endpoint) {
    addAIMessage("Is command ke liye AI settings me endpoint aur model set karein. Abhi main basic local commands samajhta hoon.");
    return;
  }
  addAIMessage("AI soch raha hai…");
  try {
    const response = await fetch(settings.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(settings.key ? { Authorization: `Bearer ${settings.key}` } : {})
      },
      body: JSON.stringify({
        model: settings.model || "llama3.2",
        messages: [
          { role: "system", content: "You are a video editor assistant. Return a short actionable answer for commands like split, delete, add text, mute, or play. Do not claim to modify files." },
          { role: "user", content: prompt }
        ],
        temperature: 0.2
      })
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    addAIMessage(data.choices?.[0]?.message?.content || "AI se valid response nahi mila.");
  } catch (error) {
    addAIMessage(`AI connection nahi hua: ${error.message}`);
  }
}

function setupSpeech() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    addAIMessage("Browser voice recognition support nahi karta.");
    return;
  }
  const recognition = new SpeechRecognition();
  recognition.lang = "hi-IN";
  recognition.interimResults = false;
  recognition.onstart = () => $("micBtn").classList.add("listening");
  recognition.onend = () => $("micBtn").classList.remove("listening");
  recognition.onresult = (event) => {
    const text = event.results[0][0].transcript;
    $("aiCommand").value = text;
    runLocalCommand(text);
  };
  recognition.start();
}

document.querySelectorAll(".rail-button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".rail-button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    document.querySelectorAll(".panel-view").forEach((view) => view.classList.remove("active"));
    document.querySelector(`.panel-view[data-view="${button.dataset.panel}"]`).classList.add("active");
  });
});

$("uploadBtn").addEventListener("click", () => $("fileInput").click());
$("dropCard").addEventListener("click", () => $("fileInput").click());
$("fileInput").addEventListener("change", (event) => addFiles(event.target.files));
$("addCaptionBtn").addEventListener("click", () => addCaption("Your text"));
$("splitBtn").addEventListener("click", splitSelected);
$("deleteBtn").addEventListener("click", deleteSelected);
$("undoBtn").addEventListener("click", undo);
$("redoBtn").addEventListener("click", redo);
$("micBtn").addEventListener("click", setupSpeech);

$("playBtn").addEventListener("click", async () => {
  const preview = $("preview");
  if (!preview.src) return;
  if (preview.paused) await preview.play(); else preview.pause();
  $("playBtn").textContent = preview.paused ? "▶" : "Ⅱ";
});
$("muteBtn").addEventListener("click", () => {
  const preview = $("preview");
  preview.muted = !preview.muted;
  $("muteBtn").textContent = preview.muted ? "×" : "♪";
});
$("seekRange").addEventListener("input", (event) => {
  if (!state.duration) return;
  $("preview").currentTime = (Number(event.target.value) / 100) * state.duration;
  updatePlayhead();
});
$("preview").addEventListener("timeupdate", updatePlayhead);
$("preview").addEventListener("ended", () => $("playBtn").textContent = "▶");
$("volumeRange").addEventListener("input", (event) => {
  $("preview").volume = Number(event.target.value) / 100;
  $("volumeOutput").textContent = `${event.target.value}%`;
});
$("speedRange").addEventListener("input", (event) => {
  $("preview").playbackRate = Number(event.target.value);
  $("speedOutput").textContent = `${event.target.value}×`;
});

$("sendBtn").addEventListener("click", () => {
  const input = $("aiCommand");
  if (input.value.trim()) runLocalCommand(input.value.trim());
  input.value = "";
});
$("aiCommand").addEventListener("keydown", (event) => {
  if (event.key === "Enter") $("sendBtn").click();
});

$("aiSettingsBtn").addEventListener("click", () => {
  const saved = JSON.parse(localStorage.getItem("jadu-ai-settings") || "{}");
  $("apiEndpoint").value = saved.endpoint || "http://localhost:11434/v1/chat/completions";
  $("apiKey").value = saved.key || "";
  $("modelName").value = saved.model || "llama3.2";
  $("settingsDialog").showModal();
});
$("saveSettings").addEventListener("click", (event) => {
  event.preventDefault();
  localStorage.setItem("jadu-ai-settings", JSON.stringify({
    endpoint: $("apiEndpoint").value.trim(),
    key: $("apiKey").value.trim(),
    model: $("modelName").value.trim()
  }));
  $("settingsDialog").close();
  addAIMessage("AI provider settings save ho gayi.");
});

$("providerSelect").addEventListener("change", (event) => {
  if (event.target.value === "openai") {
    $("apiEndpoint").value = "https://api.openai.com/v1/chat/completions";
  } else if (event.target.value === "local") {
    $("apiEndpoint").value = "http://localhost:11434/v1/chat/completions";
  }
});

$("exportBtn").addEventListener("click", () => $("exportDialog").showModal());
$("startExport").addEventListener("click", (event) => {
  event.preventDefault();
  const preview = $("preview");
  if (!preview.src) {
    $("timelineStatus").textContent = "Export ke liye pehle media add karein";
    $("exportDialog").close();
    return;
  }
  const link = document.createElement("a");
  link.href = preview.src;
  link.download = `jadu-export-${Date.now()}.${preview.src.includes("audio") ? "mp3" : "media"}`;
  link.click();
  $("timelineStatus").textContent = "Source media download started";
  $("exportDialog").close();
});

document.querySelectorAll(".tool-button").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".tool-button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
  });
});

renderTimeline();
