import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { fail } from "../lib/AppError.js";
import { verifyPhotoToken } from "../lib/jwt.js";
import { requireAuth } from "../middleware/auth.js";

export const photosRouter = Router();

const uploadBody = z.object({ data: z.string().max(5_000_000) });

// Upload a picture (sent as a data URL). Returns its id, used as photo_path / proof_path.
photosRouter.post("/", requireAuth, async (req, res) => {
  const { data } = uploadBody.parse(req.body);
  const m = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(data);
  if (!m) fail("Upload a JPG or PNG picture.");
  const bytes = Buffer.from(m![2], "base64");
  if (bytes.length > 3 * 1024 * 1024) fail("That picture is too big. Please use a smaller one.");
  // Check the file really is a JPG or PNG, not just named like one.
  const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const isPng = bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  if (!isJpg && !isPng) fail("Upload a JPG or PNG picture.");
  const photo = await prisma.photo.create({ data: { user_id: req.user!.id, mime: isJpg ? "image/jpeg" : "image/png", data: bytes } });
  res.status(201).json({ path: photo.id });
});

// View a picture with the 1-hour link the server handed out.
photosRouter.get("/:id", async (req, res) => {
  try { verifyPhotoToken(String(req.query.t ?? ""), req.params.id); } catch { return res.status(403).send("Link expired. Reload the page."); }
  const photo = await prisma.photo.findUnique({ where: { id: req.params.id } });
  if (!photo) return res.status(404).send("Not found");
  res.set({ "Content-Type": photo.mime, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" }).send(Buffer.from(photo.data));
});
