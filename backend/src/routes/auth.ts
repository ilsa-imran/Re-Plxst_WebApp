import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { fail } from "../lib/AppError.js";
import { signAuthToken } from "../lib/jwt.js";
import { requireAuth } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";

export const authRouter = Router();
const limit = rateLimit(20, 10 * 60 * 1000);

const email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(200);
const password = z.string().min(8, "Use at least 8 characters for your password.").max(100);

const signupBody = z.object({
  email, password,
  name: z.string().trim().min(2, "Enter your name.").max(100),
  phone: z.string().trim().min(10, "Enter a valid phone number.").max(20),
  area: z.string().trim().max(120).default(""),
});

authRouter.post("/signup", limit, async (req, res) => {
  const b = signupBody.parse(req.body);
  if (await prisma.user.findUnique({ where: { email: b.email } })) fail("An account with this email already exists. Try logging in.", 409);
  const user = await prisma.user.create({
    data: { email: b.email, password_hash: await bcrypt.hash(b.password, 10), name: b.name, phone: b.phone, area: b.area },
  });
  res.status(201).json({ token: signAuthToken(user.id, user.role), email: user.email });
});

const loginBody = z.object({ email, password: z.string().min(1, "Enter your password.").max(100) });

async function checkLogin(body: unknown) {
  const b = loginBody.parse(body);
  const user = await prisma.user.findUnique({ where: { email: b.email } });
  // Same message for a wrong email or a wrong password, so nobody can find out which emails have accounts.
  if (!user || !(await bcrypt.compare(b.password, user.password_hash))) fail("Wrong email or password.", 401);
  return user!;
}

authRouter.post("/login", limit, async (req, res) => {
  const user = await checkLogin(req.body);
  res.json({ token: signAuthToken(user.id, user.role), email: user.email });
});

// Team login: only accounts marked as ADMIN.
authRouter.post("/admin-login", limit, async (req, res) => {
  const user = await checkLogin(req.body);
  if (user.role !== "ADMIN") fail("This account doesn't have team access.", 403);
  res.json({ token: signAuthToken(user.id, user.role), email: user.email });
});

const changeBody = z.object({ current: z.string().min(1, "Enter your current password."), password });

authRouter.post("/change-password", requireAuth, limit, async (req, res) => {
  const b = changeBody.parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await bcrypt.compare(b.current, user.password_hash))) fail("Your current password is wrong.", 400);
  await prisma.user.update({ where: { id: user.id }, data: { password_hash: await bcrypt.hash(b.password, 10) } });
  res.json({ ok: true });
});
