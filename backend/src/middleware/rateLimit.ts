import type { NextFunction, Request, Response } from "express";

// Simple limit on login/sign-up attempts per IP address, to slow down password guessing.
export function rateLimit(max: number, windowMs: number) {
  const hits = new Map<string, { n: number; until: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip ?? "?", now = Date.now();
    const h = hits.get(key);
    if (!h || h.until < now) { hits.set(key, { n: 1, until: now + windowMs }); return next(); }
    if (++h.n > max) return res.status(429).json({ error: "Too many tries. Please wait a few minutes and try again." });
    next();
  };
}
