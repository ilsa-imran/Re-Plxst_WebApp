// Makes a team (admin) login.   npm run create-admin -- team@example.com "a-strong-password" "Name"
// If the email already has a customer account, it is given team access (its password is changed to the one given).
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

const [email, password, name = "Re-Plxst team"] = process.argv.slice(2);
if (!email || !password || password.length < 10) {
  console.error('Usage: npm run create-admin -- team@example.com "password (10+ characters)" "Name"');
  process.exit(1);
}
const data = { role: "ADMIN" as const, password_hash: await bcrypt.hash(password, 10), name };
await prisma.user.upsert({ where: { email: email.trim().toLowerCase() }, update: data, create: { email: email.trim().toLowerCase(), ...data } });
console.log(`Team login ready: ${email}`);
await prisma.$disconnect();
