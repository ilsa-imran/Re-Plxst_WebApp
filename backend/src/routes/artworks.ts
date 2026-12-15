// Team dashboard → Givers: who gave what, what it was made into, what it sold for, and paying the giver their share.
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { fail } from "../lib/AppError.js";
import { GIVER_SHARE, shareOf } from "../lib/artworks.js";
import { clean } from "../lib/util.js";

// Mounted inside the admin router, so every route here already needs an ADMIN login.
export const artworksRouter = Router();
artworksRouter.param("id", (_req, _res, next, id) => { if (!z.string().uuid().safeParse(id).success) fail("Artwork not found.", 404); next(); });

const KEPT = "The giver wants to keep this artwork, so it can't be sold. If they changed their mind, switch it to selling first.";
const price = z.number().int().min(1, "Enter the price.").max(1_000_000);
const find = async (id: string) => (await prisma.artwork.findUnique({ where: { id } })) ?? fail("Artwork not found.", 404);

// ---------- record an artwork, with the person who gave the item ----------
const artworkBody = z.object({
  title: z.string().trim().min(3, "Enter the artwork's name.").max(100),
  made_from: z.string().trim().min(2, "Enter what it's made from.").max(200),
  pickup_id: z.string().uuid().nullable().optional(),
  giver_name: z.string().trim().max(100).default(""), giver_phone: z.string().trim().max(20).default(""),
  giver_email: z.string().trim().toLowerCase().max(200).default(""),
  keep: z.boolean().default(false), // only used without a pickup; a pickup already has the giver's choice
});
artworksRouter.post("/", async (req, res) => {
  const b = artworkBody.parse(req.body);
  let giver: { user_id: string | null; pickup_id: string | null; giver_name: string; giver_phone: string; keep: boolean };
  if (b.pickup_id) {
    const p = await prisma.pickup.findUnique({ where: { id: b.pickup_id } });
    if (!p || p.status !== "Collected") fail("Choose a pickup that has been collected.");
    giver = { user_id: p!.user_id, pickup_id: p!.id, giver_name: p!.name, giver_phone: p!.phone, keep: p!.keep };
  } else {
    // Given by hand, e.g. at a stall. With their account email, they can follow it in the app too.
    if (b.giver_name.length < 2) fail("Enter the giver's name.");
    if (b.giver_phone.length < 10) fail("Enter the giver's phone number.");
    const user = b.giver_email ? await prisma.user.findUnique({ where: { email: b.giver_email } }) : null;
    if (b.giver_email && !user) fail("No account with this email. Check it, or leave it empty.");
    giver = { user_id: user?.id ?? null, pickup_id: null, giver_name: b.giver_name, giver_phone: b.giver_phone, keep: b.keep };
  }
  res.status(201).json(clean(await prisma.artwork.create({ data: { ...giver, title: b.title, made_from: b.made_from, share: GIVER_SHARE } })));
});

// ---------- finished: put it up for sale, in the app's shop or somewhere else ----------
artworksRouter.post("/:id/list", async (req, res) => {
  const b = z.object({ price, in_shop: z.boolean() }).parse(req.body), art = await find(req.params.id);
  if (art!.keep) fail(KEPT);
  await prisma.$transaction(async tx => {
    const n = await tx.artwork.updateMany({ where: { id: art!.id, keep: false, status: "Being made" }, data: { status: "For sale", price: b.price } });
    if (!n.count) fail("This artwork is already up for sale.");
    if (!b.in_shop) return;
    const prod = await tx.product.create({ data: {
      name: art!.title, cat: "Upcycled art", price: b.price, stock: 1, icon: "art", color: "#E9D2AC",
      description: `One of a kind, made by hand from ${art!.made_from}. ${art!.share}% of the sale goes to the person who gave it.`,
    } });
    await tx.artwork.update({ where: { id: art!.id }, data: { product_id: prod.id } });
  });
  res.json({ ok: true });
});

// ---------- sold outside the app (a stall, Instagram, WhatsApp). Shop orders are marked sold when they're delivered. ----------
artworksRouter.post("/:id/sold", async (req, res) => {
  const b = z.object({ price }).parse(req.body), art = await find(req.params.id);
  if (art!.keep) fail(KEPT);
  await prisma.$transaction(async tx => {
    // Take it out of the shop first, so nobody can order it at the same moment.
    if (art!.product_id) await tx.product.updateMany({ where: { id: art!.product_id }, data: { stock: 0 } });
    const n = await tx.artwork.updateMany({
      where: { id: art!.id, keep: false, status: { not: "Sold" }, order_id: null },
      data: { status: "Sold", sold_price: b.price, sold_at: new Date(), giver_amount: shareOf(b.price, art!.share) },
    });
    if (!n.count) fail("This artwork is already sold, or a customer has ordered it. Check Orders.");
  });
  res.json({ ok: true });
});

// ---------- made for the giver to keep: ready, then handed over ----------
artworksRouter.post("/:id/keep-status", async (req, res) => {
  const { status } = z.object({ status: z.enum(["Ready", "Handed over"]) }).parse(req.body);
  const n = await prisma.artwork.updateMany({ where: { id: req.params.id, keep: true, status: status === "Ready" ? "Being made" : "Ready" }, data: { status } });
  if (!n.count) fail("This artwork was already updated.");
  res.json({ ok: true });
});

// ---------- the giver changed their mind: keep it, or sell it ----------
artworksRouter.post("/:id/choice", async (req, res) => {
  const { keep } = z.object({ keep: z.boolean() }).parse(req.body);
  const n = await prisma.artwork.updateMany({ where: { id: req.params.id, status: { in: ["Being made", "Ready"] } }, data: { keep, status: "Being made" } });
  if (!n.count) fail("This can only be changed before the artwork is for sale or handed over.");
  res.json({ ok: true });
});

// ---------- the giver got their share ----------
artworksRouter.post("/:id/paid", async (req, res) => {
  const b = z.object({ method: z.enum(["JazzCash", "Easypaisa", "Bank transfer", "Cash"], { message: "Choose how you paid." }), ref: z.string().trim().max(60).default("") }).parse(req.body);
  const n = await prisma.artwork.updateMany({ where: { id: req.params.id, status: "Sold", paid_at: null }, data: { paid_at: new Date(), paid_method: b.method, paid_ref: b.ref } });
  if (!n.count) fail("This was already marked as paid, or it isn't sold yet.");
  res.json({ ok: true });
});

// ---------- fix a mistake: undo "paid", or undo a sale marked by hand ----------
artworksRouter.post("/:id/undo", async (req, res) => {
  const art = await find(req.params.id);
  if (art!.paid_at) {
    await prisma.artwork.update({ where: { id: art!.id }, data: { paid_at: null, paid_method: null, paid_ref: "" } });
  } else if (art!.status === "Sold") {
    if (art!.order_id) fail("This was sold in an order. Change the order's status in Orders instead.");
    await prisma.$transaction(async tx => {
      await tx.artwork.update({ where: { id: art!.id }, data: { status: art!.price ? "For sale" : "Being made", sold_price: null, sold_at: null, giver_amount: null } });
      if (art!.product_id) await tx.product.updateMany({ where: { id: art!.product_id }, data: { stock: 1 } });
    });
  } else if (art!.status === "Handed over") {
    await prisma.artwork.update({ where: { id: art!.id }, data: { status: "Ready" } });
  } else fail("There's nothing to undo.");
  res.json({ ok: true });
});

// ---------- recorded by mistake ----------
artworksRouter.delete("/:id", async (req, res) => {
  const art = await find(req.params.id);
  await prisma.$transaction(async tx => {
    const n = await tx.artwork.deleteMany({ where: { id: art!.id, status: { notIn: ["Sold", "Handed over"] }, order_id: null } });
    if (!n.count) fail("Sold, ordered or handed over artworks can't be deleted, so the giver's record stays safe.");
    if (art!.product_id) await tx.product.deleteMany({ where: { id: art!.product_id } });
  });
  res.json({ ok: true });
});
