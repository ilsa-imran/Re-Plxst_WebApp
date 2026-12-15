// The Re-Plxst team dashboard. Every route here needs an ADMIN login.
import { Router } from "express";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { fail } from "../lib/AppError.js";
import { photoUrl } from "../lib/jwt.js";
import { asDate, clean, pkToday } from "../lib/util.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { saveShopSettings } from "../lib/settings.js";
import { releaseOrder, sellFromOrder } from "../lib/artworks.js";
import { artworksRouter } from "./artworks.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);
adminRouter.use("/artworks", artworksRouter);

const withPhoto = <T extends { photo_path?: string | null; proof_path?: string | null }>(r: T) =>
  ({ ...clean(r), photo_url: photoUrl(r.photo_path ?? r.proof_path) });

adminRouter.get("/all", async (_req, res) => {
  const byDate = { orderBy: { created_at: "asc" as const } };
  const [reports, pickups, orders, bookings, invites, volunteers, artworks] = await Promise.all([
    prisma.report.findMany(byDate), prisma.pickup.findMany(byDate), prisma.order.findMany(byDate),
    prisma.booking.findMany(byDate), prisma.invite.findMany(byDate), prisma.volunteer.findMany(byDate),
    prisma.artwork.findMany({ ...byDate, include: { user: { select: { email: true, payout_method: true, payout_number: true, payout_name: true } } } }),
  ]);
  res.json({
    reports: reports.map(withPhoto), pickups: pickups.map(withPhoto), orders: clean(orders),
    bookings: bookings.map(withPhoto), invites: clean(invites), volunteers: clean(volunteers), artworks: clean(artworks),
  });
});

// ---------- change the status of a request ----------
const STATUSES = {
  reports: ["Reported", "Verified", "Cleared", "Passed to city"],
  pickups: ["Requested", "Confirmed", "On the way", "Cancelled"], // "Collected" goes through /collect so stamps are added
  orders: ["Placed", "Confirmed", "Delivered", "Cancelled"],
  invites: ["Pending", "Confirmed", "Declined"],
  volunteers: ["Pending", "Approved", "Declined"],
} as const;
type Table = keyof typeof STATUSES;

adminRouter.patch("/:table/:id/status", async (req, res) => {
  const table = req.params.table as Table;
  if (!(table in STATUSES)) fail("Not found.", 404);
  const status = z.object({ status: z.string() }).parse(req.body).status;
  if (!(STATUSES[table] as readonly string[]).includes(status)) fail("Choose a valid status.");
  const id = req.params.id;

  if (table === "orders") {
    await prisma.$transaction(async tx => {
      const o = await tx.order.findUnique({ where: { id } });
      if (!o) fail("Order not found.", 404);
      if (o!.status === "Cancelled") fail("This order was cancelled and can't be changed.");
      await tx.order.update({ where: { id }, data: { status } });
      // Delivered = the money is in, so the giver's share is due. Any other status takes the sale back.
      if (status === "Delivered") await sellFromOrder(tx, o!);
      else await releaseOrder(tx, id, status === "Cancelled");
      if (status === "Cancelled") {
        // Put the items back in stock and give back any stamps the customer spent.
        let stamps = o!.disc > 0 ? 1 : 0, rewards = 0;
        for (const l of o!.items as { id: string; qty: number; reward: boolean }[]) {
          if (l.reward) { rewards++; stamps += 5; continue; }
          await tx.product.updateMany({ where: { id: l.id }, data: { stock: { increment: l.qty } } });
        }
        if (stamps) await tx.user.update({ where: { id: o!.user_id }, data: { stamps_used: { decrement: stamps }, rewards_claimed: { decrement: rewards } } });
      }
    });
  } else if (table === "pickups") {
    const n = await prisma.pickup.updateMany({ where: { id, status: { notIn: ["Collected", "Cancelled"] } }, data: { status } });
    if (!n.count) fail("This pickup is already closed.");
  } else {
    // reports, invites, volunteers
    const model = { reports: prisma.report, invites: prisma.invite, volunteers: prisma.volunteer }[table] as unknown as
      { updateMany(a: { where: { id: string }; data: { status: string } }): Promise<{ count: number }> };
    const n = await model.updateMany({ where: { id }, data: { status } });
    if (!n.count) fail("Not found.", 404);
  }
  res.json({ ok: true });
});

// ---------- pickups: mark collected and add 1 stamp per kg (at least 1) ----------
adminRouter.post("/pickups/:id/collect", async (req, res) => {
  const kg = z.object({ kg: z.number().gt(0, "Enter the kg collected.").max(1000, "Enter the kg collected.") }).parse(req.body).kg;
  await prisma.$transaction(async tx => {
    const n = await tx.pickup.updateMany({ where: { id: req.params.id, status: { notIn: ["Collected", "Cancelled"] } }, data: { status: "Collected", kg: Math.round(kg * 10) / 10 } });
    if (!n.count) fail("This pickup is already closed.");
    const p = await tx.pickup.findUniqueOrThrow({ where: { id: req.params.id } });
    await tx.user.update({ where: { id: p.user_id }, data: { stamps_earned: { increment: Math.max(1, Math.floor(kg)) } } });
  });
  res.json({ ok: true });
});

// ---------- workshop payments: approve or reject (rejecting frees the seats) ----------
adminRouter.post("/bookings/:id/review", async (req, res) => {
  const b = z.object({ approve: z.boolean(), note: z.string().max(300).default("") }).parse(req.body);
  await prisma.$transaction(async tx => {
    const bk = await tx.booking.findUnique({ where: { id: req.params.id } });
    if (!bk) fail("Booking not found.", 404);
    const n = await tx.booking.updateMany({
      where: { id: bk!.id, status: "Payment pending" },
      data: b.approve ? { status: "Booked", review_note: b.note.trim() } : { status: "Rejected", review_note: b.note.trim() || "We couldn't confirm this payment." },
    });
    if (!n.count) fail("This booking was already checked.");
    if (!b.approve && bk!.event_id)
      await tx.$executeRaw`UPDATE "events" SET "booked" = GREATEST("booked" - ${bk!.seats}, 0) WHERE "id" = ${bk!.event_id}`;
  });
  res.json({ ok: true });
});

// ---------- products ----------
const productBody = z.object({
  name: z.string().trim().min(2, "Enter the product name.").max(100), cat: z.string().trim().min(2, "Enter a category.").max(60),
  price: z.number().int().min(1, "Enter a price.").max(1_000_000), stock: z.number().int().min(0).max(100_000),
  description: z.string().trim().min(5, "Add a short description.").max(500),
  icon: z.enum(["key", "ring", "pen", "plant", "art", "gift"]).default("gift"),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#9CC3A6"), custom: z.boolean().default(false), sort: z.number().int().default(0),
});
adminRouter.post("/products", async (req, res) => res.status(201).json(clean(await prisma.product.create({ data: productBody.parse(req.body) }))));
adminRouter.patch("/products/:id", async (req, res) => {
  const data = z.object({ price: z.number().int().min(0).max(1_000_000), stock: z.number().int().min(0).max(100_000) }).partial().parse(req.body);
  const art = await prisma.artwork.findUnique({ where: { product_id: req.params.id } });
  // An artwork from a giver is one of a kind: more stock would mean sales we can't link to them.
  if (art && data.stock) {
    if (data.stock > 1) fail("This is a one-of-a-kind artwork, so it can only have 1 in stock.");
    if (art.status !== "For sale" || art.order_id) fail("This artwork is already sold or in an order.");
  }
  const n = await prisma.product.updateMany({ where: { id: req.params.id }, data });
  if (art && data.price) await prisma.artwork.updateMany({ where: { id: art.id, status: "For sale" }, data: { price: data.price } });
  if (!n.count) fail("Product not found.", 404);
  res.json({ ok: true });
});
adminRouter.delete("/products/:id", async (req, res) => {
  // Past orders keep their own copy of names and prices, so deleting is safe.
  await prisma.$transaction([
    prisma.artwork.updateMany({ where: { product_id: req.params.id }, data: { product_id: null } }),
    prisma.product.deleteMany({ where: { id: req.params.id } }),
  ]);
  res.json({ ok: true });
});

// ---------- events ----------
const eventBody = z.object({
  title: z.string().trim().min(3, "Enter the event title.").max(150), type: z.enum(["Workshop", "Stall"]).default("Workshop"),
  place: z.string().trim().min(3, "Enter the place.").max(200), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
  time: z.string().trim().max(60).default(""), price: z.number().int().min(0).max(1_000_000), seats: z.number().int().min(0).max(10_000),
  description: z.string().trim().max(1000).default(""),
});
adminRouter.post("/events", async (req, res) => {
  const b = eventBody.parse(req.body);
  if (b.date < pkToday()) fail("Choose today or a future date.");
  res.status(201).json(clean(await prisma.event.create({ data: { ...b, date: asDate(b.date) } })));
});
adminRouter.delete("/events/:id", async (req, res) => {
  await prisma.event.deleteMany({ where: { id: req.params.id } });
  res.json({ ok: true });
});

// ---------- help a customer who forgot their password ----------
// Gives a new temporary password to read out to the customer (e.g. on WhatsApp). They can change it in their profile.
adminRouter.post("/reset-password", async (req, res) => {
  const email = z.object({ email: z.string().trim().toLowerCase().email("Enter the customer's email.") }).parse(req.body).email;
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) fail("No account with this email.", 404);
  if (user!.role === "ADMIN") fail("Team passwords can't be reset here.");
  const temp = "RP-" + randomBytes(5).toString("hex");
  await prisma.user.update({ where: { id: user!.id }, data: { password_hash: await bcrypt.hash(temp, 10) } });
  res.json({ password: temp });
});

// ---------- shop settings: WhatsApp number and payment details ----------
adminRouter.put("/settings", async (req, res) => res.json(await saveShopSettings(req.body)));
