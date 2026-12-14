import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../lib/AppError.js";

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) return res.status(err.status).json({ error: err.message });
  if (err instanceof ZodError) return res.status(400).json({ error: err.issues[0]?.message || "Please check the form." });
  if (err && typeof err === "object" && (err as { type?: string }).type === "entity.too.large")
    return res.status(413).json({ error: "That picture is too big. Please use a smaller one." });
  console.error(err);
  return res.status(500).json({ error: "Something went wrong. Please try again." });
}
