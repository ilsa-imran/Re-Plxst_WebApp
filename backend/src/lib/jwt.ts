import jwt from "jsonwebtoken";
import type { Role } from "@prisma/client";
import { env } from "./env.js";

export interface AuthTokenPayload { sub: string; role: Role; kind: "auth" }
export interface PhotoTokenPayload { pid: string; kind: "photo" }

export const signAuthToken = (sub: string, role: Role) =>
  jwt.sign({ sub, role, kind: "auth" } satisfies AuthTokenPayload, env.jwtSecret, { expiresIn: "30d" });

export function verifyAuthToken(token: string): AuthTokenPayload {
  const p = jwt.verify(token, env.jwtSecret) as AuthTokenPayload;
  if (p.kind !== "auth") throw new Error("wrong token");
  return p;
}

// Photos are private: list responses carry a link that works for 1 hour only.
export const photoUrl = (id: string | null | undefined) =>
  id ? `/photos/${id}?t=${jwt.sign({ pid: id, kind: "photo" } satisfies PhotoTokenPayload, env.jwtSecret, { expiresIn: "1h" })}` : null;

export function verifyPhotoToken(token: string, id: string) {
  const p = jwt.verify(token, env.jwtSecret) as PhotoTokenPayload;
  if (p.kind !== "photo" || p.pid !== id) throw new Error("wrong token");
}
