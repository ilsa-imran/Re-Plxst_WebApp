// Starting products and events. Safe to run again: existing ones are left as they are.
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

const products = [
  ["p1", "Bottle-cap keychain", "Keychains", 250, "#9CC3A6", "key", "Hand-painted keychain made from a pre-loved bottle cap. Add your name or initials for free.", true, 40],
  ["p2", "Keychain bundle (3)", "Keychains", 750, "#BFE0EC", "key", "Three hand-painted keychains in your choice of colours. Perfect for friends and Eid gifts.", true, 20],
  ["p3", "Flower drop earrings", "Jewellery", 650, "#F2C7B2", "ring", "Light, colourful earrings pressed from pre-loved materials, on hypoallergenic hooks.", false, 15],
  ["p4", "Stud earrings", "Jewellery", 450, "#F8D9C2", "ring", "Small marbled studs. No two pairs are exactly the same.", false, 25],
  ["p5", "Marbled pen", "Pens", 250, "#F7D98B", "pen", "A marbled pen with a replaceable refill. A small, everyday reminder to reimagine.", false, 30],
  ["p6", "Coaster set (4)", "Home décor", 900, "#C4E6CB", "plant", "Four heat-safe coasters in mixed colours, made by hand in Karachi.", false, 12],
  ["p7", "Mini planter", "Home décor", 800, "#D2F1E4", "plant", "A small planter for succulents or pens, reimagined from pre-loved containers.", false, 10],
  ["p8", "Bottle-cap wall art", "Home décor", 2500, "#E9D2AC", "art", "A made-to-order mosaic for your wall. Tell us your colours and size.", true, 5],
] as const;

const events = [
  ["e1", "Workshop", "Bottle-cap art workshop", "Bahria University, Karachi Campus", "2026-12-14", "11:00 am – 1:00 pm", 500, 30, "Learn to turn pre-loved bottle caps into keychains and mosaics. All materials included."],
  ["e2", "Stall", "Re-Plxst stall at the Dachi exhibition", "Expo Centre, Karachi", "2026-12-20", "3 days · 12 pm – 10 pm", 0, 0, "Shop our pieces in person, drop off your pre-loved items and collect a stamp."],
  ["e3", "Workshop", "Upcycled jewellery workshop", "Clifton Community Hall", "2027-01-10", "4:00 pm – 6:00 pm", 800, 20, "Design and make your own earrings from pre-loved materials. Ages 14+."],
  ["e4", "Stall", "Campus stall: give and get", "Bahria University, Karachi Campus", "2027-01-24", "10:00 am – 3:00 pm", 0, 0, "Bring 1 kg of clean pre-loved items and get 10% off anything at the stall."],
] as const;

// Only add the starting items to an empty shop, so products the team deleted don't come back.
if ((await prisma.product.count()) === 0)
  for (const [i, [id, name, cat, price, color, icon, description, custom, stock]] of products.entries())
    await prisma.product.create({ data: { id, name, cat, price, color, icon, description, custom, stock, sort: i + 1 } });
if ((await prisma.event.count()) === 0)
  for (const [id, type, title, place, date, time, price, seats, description] of events)
    await prisma.event.create({ data: { id, type, title, place, date: new Date(date + "T00:00:00Z"), time, price, seats, description } });

console.log("Starting products and events are in place.");

// First team login, from the ADMIN_EMAIL and ADMIN_PASSWORD settings (on Render). Made once; never overwritten.
const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase(), adminPassword = process.env.ADMIN_PASSWORD;
if (adminEmail && adminPassword) {
  if (adminPassword.length < 10) console.log("ADMIN_PASSWORD is too short (use 10+ characters); team login not made.");
  else if (await prisma.user.findUnique({ where: { email: adminEmail } })) console.log("Team login already exists.");
  else {
    await prisma.user.create({ data: { email: adminEmail, role: "ADMIN", name: "Re-Plxst team", password_hash: await bcrypt.hash(adminPassword, 10) } });
    console.log(`Team login made: ${adminEmail}`);
  }
}
await prisma.$disconnect();
