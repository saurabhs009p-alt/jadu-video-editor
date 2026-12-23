const state = {
  media: [],
  clips: [],
  captions: [],
  selectedClipId: null,
  current: null,
  duration: 0,
  audioMedia: null,
  filter: "none",
  muted: false,
  exporting: false
};

const $ = (id) => document.getElementById(id);
const isVisual = (media) => media.type === "image" || media.type === "video";
const visualClips = () => state.clips.filter((clip) => clip.type !== "audio");
const audioClip = () => state.clips.find((clip) => clip.type === "audio");
const formatTime = (value) => {
  const seconds = Math.max(0, Math.floor(value || 0));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};

function message(text, user = false) {
  const item = document.createElement("div");
  item.className = `ai-message${user ? " user" : ""}`;
  item.textContent = text;
  $("aiLog").append(item);
  $("aiLog").scrollTop = $("aiLog").scrollHeight;
}

function syncStatus(text) {
  $("timelineStatus").textContent = text;
}

async function addFiles(files) {
  const accepted = [...files].filter((file) =>
    file.type.startsWith("image/") || file.type.startsWith("video/") || file.type.startsWith("audio/")
  );
  for (const file of accepted) {
    const media = {
      id: crypto.randomUUID(),
      name: file.name,
      type: file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : "audio",
      url: URL.createObjectURL(file),
      file,
      duration: 0
    };
    if (media.type === "video" || media.type === "audio") {
      media.duration = await readDuration(media);
    }
    state.media.push(media);
    if (media.type === "audio" && !state.audioMedia) {
      state.audioMedia = media;
      addAudioClip(media);
    }
  }
  renderMedia();
  if (!state.current) {
    const firstVisual = state.media.find(isVisual);
    if (firstVisual) loadMedia(firstVisual);
  }
  syncStatus(`${accepted.length} file(s) imported`);
}

function readDuration(media) {
  return new Promise((resolve) => {
    const element = document.createElement(media.type);
    element.preload = "metadata";
    element.onloadedmetadata = () => resolve(Number.isFinite(element.duration) ? element.duration : 0);
    element.onerror = () => resolve(0);
    element.src = media.url;
  });
}

function renderMedia() {
  const grid = $("mediaGrid");
  grid.querySelectorAll(".media-item").forEach((item) => item.remove());
  for (const media of state.media) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "media-item";
    card.title = `${media.name} — click to add to timeline`;
    if (media.type === "image") {
      const image = document.createElement("img");
      image.src = media.url;
      image.alt = media.name;
      card.append(image);
    } else if (media.type === "video") {
      const video = document.createElement("video");
      video.src = media.url;
      video.muted = true;
      video.preload = "metadata";
      card.append(video);
    } else {
      const icon = document.createElement("span");
      icon.className = "audio-thumb";
      icon.textContent = "♫";
      card.append(icon);
    }
    const badge = document.createElement("span");
    badge.className = "media-type";
    badge.textContent = media.type;
    card.append(badge);
    card.addEventListener("click", () => isVisual(media) ? addClip(media) : addAudioClip(media));
    card.addEventListener("dblclick", () => loadMedia(media));
    grid.append(card);
  }
}

function loadMedia(media) {
  if (!media) return;
  state.current = media;
  const video = $("preview");
  const image = $("stillPreview");
  video.pause();
  video.classList.toggle("visible", media.type === "video");
  image.classList.toggle("visible", media.type === "image");
  $("canvasEmpty").classList.toggle("hidden", media.type !== "audio");
  if (media.type === "video") {
    video.src = media.url;
    video.load();
    video.onloadedmetadata = () => {
      state.duration = media.duration || video.duration || 0;
      $("durationTime").textContent = formatTime(state.duration);
    };
  } else if (media.type === "image") {
    image.src = media.url;
    state.duration = 0;
    $("durationTime").textContent = "00:04";
  } else {
    video.removeAttribute("src");
    image.removeAttribute("src");
    $("canvasEmpty").classList.remove("hidden");
    $("durationTime").textContent = formatTime(media.duration);
  }
  updateCaptionPreview();
}

function addClip(media, duration = null) {
  if (!isVisual(media)) return;
  const prior = visualClips().reduce((end, clip) => Math.max(end, clip.end), 0);
  const length = duration || (media.type === "image" ? 4 : media.duration || 5);
  const clip = {
    id: crypto.randomUUID(),
    mediaId: media.id,
    name: media.name,
    type: media.type,
    start: prior,
    end: prior + Math.max(1, length),
    trimStart: 0
  };
  state.clips.push(clip);
  state.selectedClipId = clip.id;
  loadMedia(media);
  renderTimeline();
}

function addAudioClip(media) {
  if (media.type !== "audio") return;
  state.clips = state.clips.filter((clip) => clip.type !== "audio");
  state.audioMedia = media;
  state.muted = false;
  state.clips.push({
    id: crypto.randomUUID(),
    mediaId: media.id,
    name: media.name,
    type: "audio",
    start: 0,
    end: Math.max(1, media.duration || 5)
  });
  renderTimeline();
  syncStatus(`Audio track set to ${media.name}`);
}

function renderTimeline() {
  $("videoTrack").replaceChildren();
  $("audioTrack").replaceChildren();
  $("textTrack").replaceChildren();
  for (const clip of state.clips) {
    const el = document.createElement("div");
    el.className = `timeline-clip${clip.type === "audio" ? " audio" : ""}`;
    if (clip.id === state.selectedClipId) el.classList.add("selected");
    el.style.left = `${clip.start * 16}px`;
    el.style.width = `${Math.max(95, (clip.end - clip.start) * 16)}px`;
    el.textContent = clip.name;
    el.title = clip.name;
    el.addEventListener("click", () => {
      state.selectedClipId = clip.id;
      if (clip.type !== "audio") loadMedia(state.media.find((item) => item.id === clip.mediaId));
      renderTimeline();
    });
    (clip.type === "audio" ? $("audioTrack") : $("videoTrack")).append(el);
  }
  for (const caption of state.captions) {
    const el = document.createElement("div");
    el.className = "timeline-clip text";
    el.style.left = `${caption.start * 16}px`;
    el.style.width = `${Math.max(95, (caption.end - caption.start) * 16)}px`;
    el.textContent = caption.text;
    $("textTrack").append(el);
  }
  const duration = visualClips().reduce((end, clip) => Math.max(end, clip.end), 0);
  $("timelineStatus").textContent = state.clips.length
    ? `${visualClips().length} visual clip(s) · ${formatTime(duration)}`
    : "Add photos or video to timeline";
  updateCaptionPreview();
}

function updateCaptionPreview() {
  const now = $("preview").currentTime || 0;
  const caption = state.captions.find((item) => now >= item.start && now <= item.end);
  $("captionPreview").textContent = caption?.text || "";
}

function createSlideshow() {
  const photos = state.media.filter((media) => media.type === "image");
  if (!photos.length) return false;
  state.clips = state.clips.filter((clip) => clip.type === "audio");
  for (const photo of photos) addClip(photo, 4);
  renderTimeline();
  return true;
}

function addCaption(text) {
  const at = visualClips().reduce((end, clip) => Math.max(end, clip.end), 0);
  state.captions.push({ id: crypto.randomUUID(), text, start: Math.max(0, at - 4), end: at || 4 });
  renderTimeline();
}

function applyCommand(input) {
  const raw = input.trim();
  if (!raw) return;
  message(raw, true);
  const text = raw.toLocaleLowerCase();
  const photoIntent = /(photo|photos|image|images|picture|pictures|tasveer|tasveerein|फोटो|तस्वीर)/i.test(text);
  const createIntent = /(make|create|build|generate|turn|convert|bana|banao|bana do|taiyar|video|वीडियो)/i.test(text);
  const audioIntent = /(audio|music|sound|song|gaana|आवाज़|गाना|ऑडियो)/i.test(text);
  const replaceIntent = /(replace|change|swap|add|use|badal|badlo|lagao|jod|जोड़|बदल)/i.test(text);

  if (photoIntent && createIntent) {
    if (createSlideshow()) {
      message(`Aapki ${state.media.filter((item) => item.type === "image").length} photos ko 4-second clips ke saath timeline par jod diya. Export se video render karein.`);
      return;
    }
    message("Pehle Media → Add se photos upload karein, phir yeh command dein.");
    return;
  }
  if (audioIntent && replaceIntent) {
    const audio = [...state.media].reverse().find((item) => item.type === "audio");
    if (audio) {
      addAudioClip(audio);
      message(`${audio.name} audio track par set hua. Export par current video ki original audio ki jagah yeh use hoga.`);
    } else {
      message("Audio replace karne ke liye pehle ek audio file upload karein.");
    }
    return;
  }
  if (/(unmute|turn.*sound on|आवाज़ चालू)/i.test(text)) {
    state.muted = false;
    $("preview").muted = false;
    message("Audio unmuted.");
    return;
  }
  if (/(mute|silence|volume.*zero|आवाज़ बंद)/i.test(text)) {
    state.muted = true;
    $("preview").muted = true;
    message("Preview muted. Export ke liye audio track ko remove karein ya audio file replace karein.");
    return;
  }
  if (/(caption|subtitle|text|शीर्षक|कैप्शन)/i.test(text)) {
    const captionText = raw.replace(/.*?(caption|subtitle|text|शीर्षक|कैप्शन)\s*/i, "").trim();
    if (captionText) {
      addCaption(captionText);
      message(`Caption timeline par add kiya: ${captionText}`);
    } else {
      message("Caption ka text bhi likhein, jaise: “add caption Happy birthday”.");
    }
    return;
  }
  if (/(better|improve|cinematic|bright|achch|accha|अच्छा|cinematic)/i.test(text)) {
    state.filter = "cinematic";
    $("preview").style.filter = "brightness(1.08) contrast(1.08) saturate(1.15)";
    message("Cinematic brightness, contrast aur color grade export ke liye apply kiya.");
    return;
  }
  if (/^(play|start|चलाओ|प्ले)/i.test(text)) {
    $("preview").play().catch(() => message("Preview play karne ke liye pehle video clip select karein."));
    return;
  }
  runAICommand(raw);
}

async function runAICommand(prompt) {
  try {
    message("Gemini is understanding your request…");
    const response = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        media: state.media.map(({ name, type }) => ({ name, type }))
      })
    });
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401) {
        message("AI key not set. Open AI settings, add a Google AI Studio key, then retry.");
      } else {
        message(`AI request failed: ${data.error || response.statusText}`);
      }
      return;
    }

    let executed = 0;
    for (const action of data.actions || []) {
      switch (action.type) {
        case "make_slideshow":
          executed += Number(createSlideshow());
          break;
        case "replace_audio": {
          const audio = [...state.media].reverse().find((item) => item.type === "audio");
          if (audio) {
            addAudioClip(audio);
            executed++;
          }
          break;
        }
        case "cinematic_grade":
          state.filter = "cinematic";
          $("preview").style.filter = "brightness(1.08) contrast(1.08) saturate(1.15)";
          executed++;
          break;
        case "add_caption":
          if (typeof action.text === "string" && action.text.trim()) {
            addCaption(action.text.trim());
            executed++;
          }
          break;
        case "mute_audio":
          state.muted = true;
          $("preview").muted = true;
          executed++;
          break;
        case "unmute_audio":
          state.muted = false;
          $("preview").muted = false;
          executed++;
          break;
        default:
          break;
      }
    }
    renderTimeline();
    message(data.reply || (executed ? "Editing actions applied." : "No supported editing action was returned."));
    if (executed) syncStatus(`${executed} AI action(s) applied`);
  } catch (error) {
    message(`AI server is not available: ${error.message}. Start the editor with “node server.js”.`);
  }
}

async function refreshAISettings() {
  $("settingsStatus").textContent = "Checking AI server…";
  try {
    const response = await fetch("/api/settings");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    $("settingsStatus").textContent = data.configured
      ? `Connected to ${data.provider} (${data.model}). Key stays in server memory.`
      : "Server ready. Add a Google AI Studio key; key is kept in server memory only.";
    $("modelName").value = data.model || "gemini-2.5-flash";
    $("apiKey").required = !data.configured;
    $("apiKey").placeholder = data.configured ? "Already configured; leave blank to keep it" : "Paste your API key";
  } catch {
    $("settingsStatus").textContent = "AI backend is not running. Start with “node server.js”; this editor must use that server.";
  }
}

async function saveAISettings(event) {
  event.preventDefault();
  const button = $("saveSettings");
  button.disabled = true;
  try {
    const response = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apiKey: $("apiKey").value,
        model: $("modelName").value.trim()
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    $("apiKey").value = "";
    await refreshAISettings();
  } catch (error) {
    $("settingsStatus").textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function testAISettings() {
  const button = $("testSettings");
  button.disabled = true;
  try {
    if ($("apiKey").value.trim()) {
      const save = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apiKey: $("apiKey").value,
          model: $("modelName").value.trim()
        })
      });
      const saved = await save.json();
      if (!save.ok) throw new Error(saved.error || `HTTP ${save.status}`);
      $("apiKey").value = "";
    }
    $("settingsStatus").textContent = "Checking Google AI Studio key…";
    const response = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "Reply with a short connection test and no actions.", media: [] })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
    $("settingsStatus").textContent = `Connection works with ${$("modelName").value.trim()}.`;
  } catch (error) {
    $("settingsStatus").textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function waitForVideo(video) {
  if (video.readyState >= 2) return;
  await new Promise((resolve, reject) => {
    video.onloadeddata = resolve;
    video.onerror = () => reject(new Error("Video file could not be decoded by this browser."));
  });
}

function drawCover(ctx, source, width, height, zoom = 1) {
  const sw = source.videoWidth || source.naturalWidth || source.width;
  const sh = source.videoHeight || source.naturalHeight || source.height;
  if (!sw || !sh) return;
  const scale = Math.max(width / sw, height / sh) * zoom;
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(source, (width - dw) / 2, (height - dh) / 2, dw, dh);
}

function drawCaptions(ctx, seconds, width, height) {
  const caption = state.captions.find((item) => seconds >= item.start && seconds <= item.end);
  if (!caption) return;
  ctx.font = "bold 38px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.lineWidth = 5;
  ctx.strokeStyle = "rgba(0,0,0,.85)";
  ctx.fillStyle = "#fff";
  ctx.strokeText(caption.text, width / 2, height - 38, width - 100);
  ctx.fillText(caption.text, width / 2, height - 38, width - 100);
}

function recorderMime(hasAudio) {
  const choices = hasAudio
    ? ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
    : ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  return choices.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

async function exportVideo() {
  const clips = visualClips();
  if (!clips.length) {
    syncStatus("Add at least one photo or video before exporting.");
    return;
  }
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    syncStatus("Video export is not supported in this browser. Try recent Chrome on Android or desktop.");
    return;
  }
  const hasAudio = !state.muted && Boolean(state.audioMedia || clips.some((clip) => clip.type === "video"));
  const mimeType = recorderMime(hasAudio);
  if (!mimeType) {
    syncStatus("This browser cannot encode WebM. Try recent Chrome or desktop Chrome.");
    return;
  }

  state.exporting = true;
  const exportButton = $("startExport");
  exportButton.disabled = true;
  exportButton.textContent = "Rendering…";
  syncStatus("Rendering your timeline… keep this tab open.");

  const width = 1280;
  const height = 720;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const videoStream = canvas.captureStream(30);
  const tracks = [...videoStream.getVideoTracks()];
  let audioContext;
  let mediaSource;
  let audioElement;
  let audioSource;
  let audioDestination;
  const sourceVideo = document.createElement("video");
  sourceVideo.playsInline = true;
  sourceVideo.crossOrigin = "anonymous";
  sourceVideo.muted = false;
  sourceVideo.volume = 1;

  try {
    if (hasAudio && (window.AudioContext || window.webkitAudioContext)) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      audioContext = new Audio();
      audioDestination = audioContext.createMediaStreamDestination();
      if (state.audioMedia) {
        audioElement = document.createElement("audio");
        audioElement.src = state.audioMedia.url;
        audioElement.loop = true;
        audioSource = audioContext.createMediaElementSource(audioElement);
        audioSource.connect(audioDestination);
        audioSource.connect(audioContext.destination);
      } else if (clips.some((clip) => clip.type === "video")) {
        mediaSource = audioContext.createMediaElementSource(sourceVideo);
        mediaSource.connect(audioDestination);
        mediaSource.connect(audioContext.destination);
      }
      tracks.push(...audioDestination.stream.getAudioTracks());
      await audioContext.resume();
    }

    const stream = new MediaStream(tracks);
    const chunks = [];
    const recorder = new MediaRecorder(stream, { mimeType });
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    const stopped = new Promise((resolve, reject) => {
      recorder.onstop = resolve;
      recorder.onerror = (event) => reject(event.error || new Error("Video rendering failed."));
    });
    recorder.start(250);
    if (audioElement) await audioElement.play();

    let elapsed = 0;
    for (const clip of clips) {
      const media = state.media.find((item) => item.id === clip.mediaId);
      if (!media) throw new Error(`Missing source file: ${clip.name}`);
      let source;
      if (media.type === "image") {
        source = new Image();
        source.src = media.url;
        await source.decode();
      } else {
        source = sourceVideo;
        source.src = media.url;
        source.load();
        await waitForVideo(source);
        source.currentTime = clip.trimStart || 0;
        await source.play();
      }
      const duration = Math.max(1, clip.end - clip.start);
      const start = performance.now();
      await new Promise((resolve) => {
        const frame = (now) => {
          const progress = Math.min(1, (now - start) / (duration * 1000));
          ctx.fillStyle = "#000";
          ctx.fillRect(0, 0, width, height);
          ctx.save();
          ctx.filter = state.filter === "cinematic" ? "brightness(1.08) contrast(1.08) saturate(1.15)" : "none";
          drawCover(ctx, source, width, height, media.type === "image" ? 1 + progress * 0.06 : 1);
          ctx.restore();
          drawCaptions(ctx, elapsed + progress * duration, width, height);
          if (progress >= 1) resolve();
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
      if (media.type === "video") source.pause();
      elapsed += duration;
      syncStatus(`Rendering ${formatTime(elapsed)} / ${formatTime(clips.reduce((sum, item) => sum + item.end - item.start, 0))}`);
    }

    if (audioElement) audioElement.pause();
    recorder.stop();
    await stopped;
    const blob = new Blob(chunks, { type: mimeType });
    if (!blob.size) throw new Error("The browser returned an empty video file.");
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `jadu-video-${Date.now()}.webm`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    syncStatus(`Video exported (${(blob.size / 1024 / 1024).toFixed(1)} MB).`);
    message("Rendered video download ho gaya. Photos timeline mein 4-second clips hain; audio track use hua.");
    $("exportDialog").close();
  } catch (error) {
    syncStatus(`Export failed: ${error.message}`);
    message(`Export nahi hua: ${error.message}`);
  } finally {
    state.exporting = false;
    exportButton.disabled = false;
    exportButton.textContent = "Start export";
    if (audioContext) await audioContext.close();
  }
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
$("fileInput").addEventListener("change", (event) => {
  addFiles(event.target.files);
  event.target.value = "";
});
$("addCaptionBtn").addEventListener("click", () => addCaption("Your text"));
$("sendBtn").addEventListener("click", () => {
  const input = $("aiCommand");
  applyCommand(input.value);
  input.value = "";
});
$("aiCommand").addEventListener("keydown", (event) => {
  if (event.key === "Enter") $("sendBtn").click();
});
$("micBtn").addEventListener("click", () => {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    message("Voice input is not supported by this browser. Type your command instead.");
    return;
  }
  const recognition = new Recognition();
  recognition.lang = "hi-IN";
  recognition.onstart = () => $("micBtn").classList.add("listening");
  recognition.onend = () => $("micBtn").classList.remove("listening");
  recognition.onerror = (event) => message(`Voice input error: ${event.error}`);
  recognition.onresult = (event) => applyCommand(event.results[0][0].transcript);
  recognition.start();
});
$("preview").addEventListener("timeupdate", updateCaptionPreview);
$("playBtn").addEventListener("click", async () => {
  if (state.current?.type !== "video") {
    message("Select a video clip to preview; use Export to play the full rendered timeline.");
    return;
  }
  const video = $("preview");
  if (video.paused) await video.play(); else video.pause();
  $("playBtn").textContent = video.paused ? "▶" : "Ⅱ";
});
$("volumeRange").addEventListener("input", (event) => {
  $("preview").volume = Number(event.target.value) / 100;
  $("volumeOutput").textContent = `${event.target.value}%`;
});
$("speedRange").addEventListener("input", (event) => {
  $("preview").playbackRate = Number(event.target.value);
  $("speedOutput").textContent = `${event.target.value}×`;
});
$("aiSettingsBtn").addEventListener("click", async () => {
  $("settingsDialog").showModal();
  await refreshAISettings();
});
$("closeSettings").addEventListener("click", () => $("settingsDialog").close());
$("settingsForm").addEventListener("submit", saveAISettings);
$("testSettings").addEventListener("click", testAISettings);
$("exportBtn").addEventListener("click", () => $("exportDialog").showModal());
$("startExport").addEventListener("click", (event) => {
  event.preventDefault();
  if (!state.exporting) exportVideo();
});
$("splitBtn").addEventListener("click", () => message("Split command is not enabled yet; timeline export supports sequential clips."));
$("deleteBtn").addEventListener("click", () => {
  if (!state.selectedClipId) return;
  state.clips = state.clips.filter((clip) => clip.id !== state.selectedClipId);
  state.selectedClipId = null;
  renderTimeline();
});
$("muteBtn").addEventListener("click", () => {
  $("preview").muted = !$("preview").muted;
  $("muteBtn").textContent = $("preview").muted ? "×" : "♪";
});

renderTimeline();
