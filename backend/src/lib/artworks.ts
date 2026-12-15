// Artworks made from things people gave us, and the share of each sale that goes to the person who gave the item.
import type { Order, Prisma } from "@prisma/client";
import { fail } from "./AppError.js";

export const GIVER_SHARE = 50; // %, must match giverShare in data.js

export const shareOf = (price: number, share: number) => Math.round((price * share) / 100);

// The order was delivered: every artwork in it is sold, and its giver is owed their share of what the buyer paid for it.
export async function sellFromOrder(tx: Prisma.TransactionClient, order: Order) {
  const lines = order.items as { id: string; price: number }[];
  for (const art of await tx.artwork.findMany({ where: { order_id: order.id, status: "For sale" } })) {
    const full = lines.find(l => l.id === art.product_id)?.price ?? art.price ?? 0;
    const sold = order.sub > 0 ? Math.round((full * (order.sub - order.disc)) / order.sub) : full; // after the stamp discount, without delivery
    await tx.artwork.update({ where: { id: art.id }, data: { status: "Sold", sold_price: sold, sold_at: new Date(), giver_amount: shareOf(sold, art.share) } });
  }
}

// The order is no longer delivered (changed back or cancelled): take the sale back, unless the giver was already paid.
export async function releaseOrder(tx: Prisma.TransactionClient, orderId: string, cancelled: boolean) {
  if (await tx.artwork.count({ where: { order_id: orderId, paid_at: { not: null } } }))
    fail("The person who gave this item has already been paid their share. Undo that payment in Givers first.");
  await tx.artwork.updateMany({
    where: { order_id: orderId },
    data: { status: "For sale", sold_price: null, sold_at: null, giver_amount: null, ...(cancelled ? { order_id: null } : {}) },
  });
}
