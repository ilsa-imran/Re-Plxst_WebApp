import { z } from "zod";
import { prisma } from "./prisma.js";

// Shop details the team can change in the dashboard. Customers see them in the app.
const phone = z.string().trim().max(20).regex(/^[0-9 +-]*$/, "Use only numbers in phone numbers.");
const name = z.string().trim().max(60);

export const shopSettingsSchema = z.object({
  // WhatsApp number in international form without +, e.g. 923001234567. 03001234567 is also accepted.
  whatsapp: z.string().trim().transform(v => {
    const d = v.replace(/\D/g, "");
    return d.startsWith("0") ? "92" + d.slice(1) : d;
  }).refine(v => /^\d{10,15}$/.test(v), "Enter a valid WhatsApp number, e.g. 03001234567."),
  payments: z.object({
    jazzcash: z.object({ number: phone, name }),
    easypaisa: z.object({ number: phone, name }),
    bank: z.object({
      bank: z.string().trim().max(60), title: z.string().trim().max(80),
      iban: z.string().trim().toUpperCase().transform(v => v.replace(/\s/g, ""))
        .refine(v => v === "" || /^PK\d{2}[A-Z0-9]{20}$/.test(v), "Enter a valid Pakistani IBAN (PK + 22 characters), or leave it empty."),
    }),
  }),
});
export type ShopSettings = z.infer<typeof shopSettingsSchema>;

export const DEFAULT_SETTINGS: ShopSettings = {
  whatsapp: "923000000000",
  payments: {
    jazzcash: { number: "", name: "" },
    easypaisa: { number: "", name: "" },
    bank: { bank: "", title: "", iban: "" },
  },
};

export async function getShopSettings(): Promise<ShopSettings> {
  const row = await prisma.setting.findUnique({ where: { key: "shop" } });
  const parsed = row ? shopSettingsSchema.safeParse(row.value) : null;
  return parsed?.success ? parsed.data : DEFAULT_SETTINGS;
}

export async function saveShopSettings(input: unknown) {
  const value = shopSettingsSchema.parse(input);
  await prisma.setting.upsert({ where: { key: "shop" }, update: { value }, create: { key: "shop", value } });
  return value;
}
