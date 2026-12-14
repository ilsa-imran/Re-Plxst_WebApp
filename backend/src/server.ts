import { createApp } from "./app.js";
import { env } from "./lib/env.js";

createApp().listen(env.port, () => console.log(`Re-Plxst API running on http://localhost:${env.port}`));
