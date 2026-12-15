// Everything a logged-in customer can see and do. Each customer only ever sees their own data.
import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { fail } from "../lib/AppError.js";
import { photoUrl } from "../lib/jwt.js";
import { addDays, asDate, clean, pkToday } from "../lib/util.js";
import { requireAuth } from "../middleware/auth.js";

export const meRouter = Router();
meRouter.use(requireAuth);

const STAMPS_FOR_REWARD = 5;
const name = z.string().trim().min(2, "Enter your name.").max(100);
const phone = z.string().trim().min(10, "Enter a valid phone number.").max(20);
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.");
const shortList = z.array(z.string().trim().min(1).max(60)).min(1, "Choose at least one option.").max(10);

// The photo must have been uploaded by this same customer.
async function ownPhoto(userId: string, id: string | null | undefined) {
  if (!id) return null;
  const ok = z.string().uuid().safeParse(id).success && (await prisma.photo.count({ where: { id, user_id: userId } })) > 0;
  if (!ok) fail("Please upload the picture again.");
  return id;
}
const withPhoto = <T extends { photo_path?: string | null; proof_path?: string | null }>(r: T) =>
  ({ ...clean(r), photo_url: photoUrl(r.photo_path ?? r.proof_path) });

// ---------- everything for "My requests" and the profile ----------
meRouter.get("/", async (req, res) => {
  const uid = req.user!.id, mine = { where: { user_id: uid }, orderBy: { created_at: "asc" as const } };
  const [user, reports, pickups, orders, bookings, invites, volunteers, artworks] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: uid } }),
    prisma.report.findMany(mine), prisma.pickup.findMany(mine), prisma.order.findMany(mine),
    prisma.booking.findMany(mine), prisma.invite.findMany(mine), prisma.volunteer.findMany(mine),
    // The giver sees the sale and their share, never who bought it.
    prisma.artwork.findMany({ ...mine, omit: { order_id: true, user_id: true } }),
  ]);
  res.json({
    profile: clean({ ...user, role: undefined }),
    reports: reports.map(withPhoto), pickups: pickups.map(withPhoto), orders: clean(orders),
    bookings: clean(bookings), invites: clean(invites), volunteers: clean(volunteers), artworks: clean(artworks),
  });
});

const profileBody = z.object({
  name: z.string().trim().max(100), phone: z.string().trim().max(20),
  area: z.string().trim().max(120), address: z.string().trim().max(300),
  payout_method: z.enum(["JazzCash", "Easypaisa", "Bank transfer", "Cash"]), payout_number: z.string().trim().max(40), payout_name: z.string().trim().max(100),
}).partial();

meRouter.patch("/", async (req, res) => {
  await prisma.user.update({ where: { id: req.user!.id }, data: profileBody.parse(req.body) });
  res.json({ ok: true });
});

// ---------- report a littered spot ----------
const reportBody = z.object({
  photo_path: z.string(), lat: z.number().min(-90).max(90).nullable().optional(), lng: z.number().min(-180).max(180).nullable().optional(),
  area: z.string().trim().min(2, "Enter the area.").max(200), note: z.string().trim().max(1000).default(""),
});
meRouter.post("/reports", async (req, res) => {
  const b = reportBody.parse(req.body), uid = req.user!.id;
  const r = await prisma.report.create({ data: { ...b, lat: b.lat ?? null, lng: b.lng ?? null, user_id: uid, photo_path: await ownPhoto(uid, b.photo_path) } });
  res.status(201).json(clean(r));
});

// ---------- pickups ----------
const pickupBody = z.object({
  items: shortList, weight: z.string().trim().min(1, "Choose the weight.").max(40), photo_path: z.string().nullable().optional(),
  name, phone, address: z.string().trim().min(6, "Enter your address.").max(300), date: ymd, slot: z.string().trim().min(1, "Choose a time.").max(40),
  keep: z.boolean().default(false),
});
meRouter.post("/pickups", async (req, res) => {
  const b = pickupBody.parse(req.body), uid = req.user!.id;
  if (b.date <= pkToday()) fail("Choose a date from tomorrow onwards.");
  const p = await prisma.pickup.create({ data: { ...b, date: asDate(b.date), user_id: uid, photo_path: await ownPhoto(uid, b.photo_path) } });
  res.status(201).json(clean(p));
});
meRouter.post("/pickups/:id/cancel", async (req, res) => {
  const n = await prisma.pickup.updateMany({ where: { id: req.params.id, user_id: req.user!.id, status: { in: ["Requested", "Confirmed"] } }, data: { status: "Cancelled" } });
  if (!n.count) fail("This pickup can't be cancelled any more.");
  res.json({ ok: true });
});

// ---------- shop orders: the server works out prices, stock and stamps ----------
const orderBody = z.object({
  items: z.array(z.object({ id: z.string().max(60), qty: z.number().int(), custom: z.string().max(100).default(""), reward: z.boolean().default(false) }))
    .min(1, "Your cart is empty.").max(30, "Too many items in one order."),
  use_stamp: z.boolean().default(false), name, phone,
  address: z.string().trim().min(6, "Enter your address.").max(300),
  pay: z.enum(["Cash on delivery", "JazzCash", "Easypaisa"], { message: "Choose a payment method." }),
});
meRouter.post("/orders", async (req, res) => {
  const b = orderBody.parse(req.body), uid = req.user!.id;
  const order = await prisma.$transaction(async tx => {
    const lines: Prisma.JsonArray = [];
    let sub = 0, rewards = 0;
    for (const it of b.items) {
      if (it.reward) { rewards++; lines.push({ id: "p1", name: "Free bottle-cap keychain", price: 0, qty: 1, custom: "", reward: true }); continue; }
      if (it.qty < 1 || it.qty > 50) fail("Check the quantities in your cart.");
      const prod = await tx.product.findUnique({ where: { id: it.id } });
      if (!prod) fail("An item in your cart is no longer sold. Please remove it.");
      // Take the stock only if there's enough (safe even if two people order at the same moment).
      const took = await tx.product.updateMany({ where: { id: it.id, stock: { gte: it.qty } }, data: { stock: { decrement: it.qty } } });
      if (!took.count) { const now = await tx.product.findUnique({ where: { id: it.id } }); fail(`Sorry, only ${now?.stock ?? 0} left of ${prod!.name}. Please change your cart.`); }
      sub += prod!.price * it.qty;
      lines.push({ id: prod!.id, name: prod!.name, price: prod!.price, qty: it.qty, custom: prod!.custom ? it.custom.trim() : "", reward: false });
    }
    const stampsNeeded = rewards * STAMPS_FOR_REWARD + (b.use_stamp ? 1 : 0);
    if (b.use_stamp && sub === 0) fail("You have no stamps left to use.");
    if (stampsNeeded > 0) {
      const used = await tx.$executeRaw`UPDATE "users" SET "stamps_used" = "stamps_used" + ${stampsNeeded}, "rewards_claimed" = "rewards_claimed" + ${rewards}
        WHERE "id" = ${uid}::uuid AND "stamps_earned" - "stamps_used" >= ${stampsNeeded}`;
      if (!used) fail(rewards ? "You don't have enough stamps for that free keychain." : "You have no stamps left to use.");
    }
    const disc = b.use_stamp ? Math.round(sub * 0.1) : 0;
    const delivery = sub > 0 && sub - disc < 2000 ? 150 : 0;
    await tx.user.update({ where: { id: uid }, data: { name: b.name, phone: b.phone, address: b.address } });
    const made = await tx.order.create({ data: { user_id: uid, items: lines, sub, disc, delivery, total: sub - disc + delivery, name: b.name, phone: b.phone, address: b.address, pay: b.pay } });
    // If one of these is an artwork made from something a person gave, remember which order it's in.
    await tx.artwork.updateMany({ where: { product_id: { in: b.items.filter(i => !i.reward).map(i => i.id) }, status: "For sale", order_id: null }, data: { order_id: made.id } });
    return made;
  });
  res.status(201).json(clean(order));
});

// ---------- workshop bookings (paid ones need payment proof and wait for the team to check) ----------
const bookingBody = z.object({
  event_id: z.string().max(60), seats: z.number().int().min(1, "You can book 1 to 5 seats.").max(5, "You can book 1 to 5 seats."), name, phone,
  method: z.string().nullable().optional(), txn: z.string().nullable().optional(),
  proof_path: z.string().nullable().optional(), proof_hash: z.string().nullable().optional(),
});
meRouter.post("/bookings", async (req, res) => {
  const b = bookingBody.parse(req.body), uid = req.user!.id;
  const ev = await prisma.event.findUnique({ where: { id: b.event_id } });
  if (!ev) fail("This event was removed.");
  if (ev!.seats === 0) fail("This event doesn't need booking.");
  if (ev!.date.toISOString().slice(0, 10) < pkToday()) fail("This event has already happened.");
  const paid = ev!.price > 0;
  let txn: string | null = null, proof: string | null = null, hash: string | null = null, method: string | null = null;
  if (paid) {
    method = b.method ?? "";
    if (!["JazzCash", "Easypaisa", "Bank transfer"].includes(method)) fail("Choose how you paid.");
    txn = (b.txn ?? "").replace(/\s/g, "").toUpperCase();
    if (!/^[A-Z0-9]{6,30}$/.test(txn)) fail("Enter the transaction ID from your payment receipt.");
    hash = b.proof_hash ?? "";
    if (!/^[0-9a-f]{64}$/.test(hash)) fail("Upload a screenshot of your payment receipt.");
    proof = await ownPhoto(uid, b.proof_path);
    if (!proof) fail("Upload a screenshot of your payment receipt.");
    if (await prisma.booking.count({ where: { txn_id: { equals: txn, mode: "insensitive" }, status: { not: "Rejected" } } })) fail("This transaction ID has already been used for a booking.");
    if (await prisma.booking.count({ where: { proof_hash: hash, status: { not: "Rejected" } } })) fail("This screenshot has already been used for a booking. Upload the receipt for this payment.");
  }
  try {
    const booking = await prisma.$transaction(async tx => {
      // Hold the seats only if there are enough left.
      const held = await tx.$executeRaw`UPDATE "events" SET "booked" = "booked" + ${b.seats} WHERE "id" = ${ev!.id} AND "booked" + ${b.seats} <= "seats"`;
      if (!held) { const now = await tx.event.findUnique({ where: { id: ev!.id } }); fail(`Sorry, only ${Math.max((now?.seats ?? 0) - (now?.booked ?? 0), 0)} seat(s) left.`); }
      await tx.user.update({ where: { id: uid }, data: { name: b.name, phone: b.phone } });
      return tx.booking.create({ data: {
        user_id: uid, event_id: ev!.id, title: ev!.title, place: ev!.place, date: ev!.date, seats: b.seats, name: b.name, phone: b.phone,
        status: paid ? "Payment pending" : "Booked", amount: ev!.price * b.seats, pay_method: method, txn_id: txn, proof_path: proof, proof_hash: hash,
      } });
    });
    res.status(201).json(clean(booking));
  } catch (e) {
    // The database's own unique rule caught a payment used twice at the same moment.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") fail("This payment has already been used for a booking.");
    throw e;
  }
});

// ---------- school invitations and volunteers ----------
const inviteBody = z.object({
  school: z.string().trim().min(3, "Enter the school's name.").max(200), contact: z.string().trim().min(2, "Enter a contact name.").max(150), phone,
  students: z.number().int().min(5, "We need 5 to 200 students.").max(200, "We need 5 to 200 students."), date: ymd,
});
meRouter.post("/invites", async (req, res) => {
  const b = inviteBody.parse(req.body);
  if (b.date < addDays(pkToday(), 7)) fail("Choose a date at least a week away.");
  res.status(201).json(clean(await prisma.invite.create({ data: { ...b, date: asDate(b.date), user_id: req.user!.id } })));
});

const volunteerBody = z.object({ roles: shortList, days: shortList, name, phone, area: z.string().trim().min(2, "Enter your area.").max(120), why: z.string().trim().max(1000).default("") });
meRouter.post("/volunteers", async (req, res) => {
  const b = volunteerBody.parse(req.body);
  res.status(201).json(clean(await prisma.volunteer.create({ data: { ...b, user_id: req.user!.id } })));
});
