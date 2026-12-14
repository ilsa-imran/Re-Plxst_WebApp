import type { NextFunction, Request, Response } from "express";
import type { Role } from "@prisma/client";
import { AppError } from "../lib/AppError.js";
import { verifyAuthToken } from "../lib/jwt.js";
import { prisma } from "../lib/prisma.js";

declare global {
  namespace Express {
    interface Request { user?: { id: string; role: Role } }
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next(new AppError(401, "Please log in again."));
  try {
    const p = verifyAuthToken(header.slice(7));
    // Check the account still exists and use its current role (so removed admins lose access at once).
    const u = await prisma.user.findUnique({ where: { id: p.sub }, select: { id: true, role: true } });
    if (!u) return next(new AppError(401, "Please log in again."));
    req.user = u;
    next();
  } catch {
    next(new AppError(401, "Please log in again."));
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.role !== "ADMIN") return next(new AppError(403, "Only the Re-Plxst team can do this."));
  next();
}
