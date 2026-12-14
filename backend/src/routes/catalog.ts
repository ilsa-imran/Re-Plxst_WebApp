import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { clean } from "../lib/util.js";
import { getShopSettings } from "../lib/settings.js";

// Products, events and the shop's contact/payment details: anyone can see these.
export const catalogRouter = Router();
catalogRouter.get("/", async (_req, res) => {
  const [products, events, settings] = await Promise.all([
    prisma.product.findMany({ orderBy: [{ sort: "asc" }, { name: "asc" }] }),
    prisma.event.findMany({ orderBy: { date: "asc" } }),
    getShopSettings(),
  ]);
  res.json({ products: clean(products), events: clean(events), settings });
});
