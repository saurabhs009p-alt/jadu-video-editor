import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)));
const port = Number(process.env.PORT || 4174);
const settings = { apiKey: "", model: "gemini-2.5-flash" };
const maxBodyBytes = 32 * 1024;

const actionTypes = [
  "make_slideshow",
  "replace_audio",
  "cinematic_grade",
  "add_caption",
  "mute_audio",
  "unmute_audio"
];

function sendJson(response, status, body) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodyBytes) throw new Error("Request body is too large.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("Request must contain valid JSON.");
  }
}

async function callGemini(prompt, media) {
  if (!settings.apiKey) {
    const error = new Error("Add your Google AI Studio API key in AI Settings first.");
    error.status = 401;
    throw error;
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(settings.model)}:generateContent`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": settings.apiKey
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{
          text: `You are an editing assistant for a browser video editor. Understand the user's request in any language. You may return only these executable actions: ${actionTypes.join(", ")}. Return JSON with exactly the shape {"reply":"brief user-facing response in the user's language","actions":[{"type":"one allowed action","text":"optional caption text"}]}. Use make_slideshow for requests to assemble uploaded photos into a video, replace_audio for replacing video audio with an uploaded audio file, cinematic_grade for basic bright/cinematic improvement, add_caption with the requested caption, mute_audio or unmute_audio for audio controls. If the request requires unsupported operations such as generative image-to-video, object removal, speech transcription, or precise trimming, return actions: [] and explain the limitation honestly. Never claim that an action was completed; the application will execute returned actions.`
        }]
      },
      contents: [{
        role: "user",
        parts: [{
          text: JSON.stringify({
            command: prompt,
            uploadedMedia: media
          })
        }]
      }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          required: ["reply", "actions"],
          properties: {
            reply: { type: "STRING" },
            actions: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                required: ["type"],
                properties: {
                  type: { type: "STRING", enum: actionTypes },
                  text: { type: "STRING" }
                }
              }
            }
          }
        }
      }
    })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error?.message || `Gemini request failed (${response.status}).`);
    error.status = response.status === 429 ? 429 : 502;
    throw error;
  }
  const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini returned an empty response.");

  let plan;
  try {
    plan = JSON.parse(text);
  } catch {
    throw new Error("Gemini returned an invalid editing plan.");
  }
  const actions = Array.isArray(plan.actions)
    ? plan.actions.filter((action) => actionTypes.includes(action.type))
    : [];
  return {
    reply: typeof plan.reply === "string" ? plan.reply : "AI command processed.",
    actions
  };
}

async function handleApi(request, response, pathname) {
  if (pathname === "/api/settings" && request.method === "GET") {
    sendJson(response, 200, {
      configured: Boolean(settings.apiKey),
      provider: "Google Gemini",
      model: settings.model
    });
    return;
  }

  if (pathname === "/api/settings" && request.method === "POST") {
    const body = await readJson(request);
    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    const model = typeof body.model === "string" ? body.model.trim() : "";
    if (apiKey && (apiKey.length < 20 || apiKey.length > 300)) {
      sendJson(response, 400, { error: "Enter a valid Google AI Studio API key." });
      return;
    }
    if (!apiKey && !settings.apiKey) {
      sendJson(response, 400, { error: "Enter your Google AI Studio API key." });
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,80}$/.test(model)) {
      sendJson(response, 400, { error: "Model name has an unsupported format." });
      return;
    }
    if (apiKey) settings.apiKey = apiKey;
    settings.model = model;
    sendJson(response, 200, {
      configured: true,
      provider: "Google Gemini",
      model: settings.model
    });
    return;
  }

  if (pathname === "/api/ai" && request.method === "POST") {
    const body = await readJson(request);
    if (typeof body.prompt !== "string" || !body.prompt.trim() || body.prompt.length > 2000) {
      sendJson(response, 400, { error: "Command must be between 1 and 2,000 characters." });
      return;
    }
    const media = Array.isArray(body.media)
      ? body.media.slice(0, 100).map(({ name, type }) => ({
        name: String(name || "").slice(0, 200),
        type: String(type || "").slice(0, 20)
      }))
      : [];
    const plan = await callGemini(body.prompt.trim(), media);
    sendJson(response, 200, plan);
    return;
  }

  sendJson(response, 404, { error: "API route not found." });
}

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(request, response, url.pathname);
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }
    const relativePath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const filePath = resolve(root, `.${relativePath}`);
    if (!filePath.startsWith(`${root}${sep}`)) {
      sendJson(response, 403, { error: "Forbidden." });
      return;
    }
    const content = await readFile(filePath);
    response.writeHead(200, {
      "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(request.method === "HEAD" ? undefined : content);
  } catch (error) {
    if (response.headersSent) {
      response.destroy(error);
      return;
    }
    if (error.code === "ENOENT") {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    sendJson(response, error.status || 400, { error: error.message });
  }
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Jadu Editor listening on port ${port}`);
});
