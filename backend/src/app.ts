import cors from "cors";
import express from "express";
import { env } from "./lib/env.js";
import { authRouter } from "./routes/auth.js";
import { catalogRouter } from "./routes/catalog.js";
import { meRouter } from "./routes/me.js";
import { photosRouter } from "./routes/photos.js";
import { adminRouter } from "./routes/admin.js";
import { errorHandler } from "./middleware/errorHandler.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  // Only the Re-Plxst website may call this API from a browser.
  app.use(cors({ origin: (origin, cb) => cb(null, !origin || env.allowedOrigins.includes(origin)) }));
  app.use(express.json({ limit: "6mb" }));
  app.use((_req, res, next) => { res.set("X-Content-Type-Options", "nosniff"); next(); });

  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/auth", authRouter);
  app.use("/catalog", catalogRouter);
  app.use("/me", meRouter);
  app.use("/photos", photosRouter);
  app.use("/admin", adminRouter);
  app.use((_req, res) => res.status(404).json({ error: "Not found." }));
  app.use(errorHandler);
  return app;
}
