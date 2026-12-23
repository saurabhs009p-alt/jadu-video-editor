# Jadu Video Editor

Browser-based photo, video and audio editing with a server-side Gemini command planner.

## Run locally

Requires Node.js 20 or newer. No npm packages are required.

```sh
node server.js
```

Open `http://localhost:4174`. In **AI settings**, add a Google AI Studio API key and model, then use **Test connection**. The key stays in server memory and is lost when the server stops; it is never saved in browser storage or this repository.

Google AI Studio free quota and model availability depend on the account and region. The Gemini connection interprets commands and returns a constrained edit plan. Video rendering runs in the browser. It can assemble photos into a pan-and-zoom slideshow, replace audio, add captions and apply a basic cinematic grade; it does not generate new AI motion or perform arbitrary edits.

Do not expose this local server publicly: settings are held in shared server memory and there is no user authentication.
