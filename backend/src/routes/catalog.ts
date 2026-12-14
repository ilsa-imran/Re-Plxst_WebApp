import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { clean } from "../lib/util.js";

// Products and events: anyone can see these.
export const catalogRouter = Router();
catalogRouter.get("/", async (_req, res) => {
  const [products, events] = await Promise.all([
    prisma.product.findMany({ orderBy: [{ sort: "asc" }, { name: "asc" }] }),
    prisma.event.findMany({ orderBy: { date: "asc" } }),
  ]);
  res.json({ products: clean(products), events: clean(events) });
});
