# Re-Plxst: database, server and going online

Re-Plxst uses the same setup as the cafeteria pre-order project:

| Part | What it is | Where it runs online (free) |
|---|---|---|
| **Database** | PostgreSQL, managed with **Prisma** | **Neon** (neon.tech) |
| **API / backend** | **Express** (Node.js + TypeScript) in the `backend` folder | **Render** (render.com) |
| **Website** | `index.html`, `app.js`, `data.js`, `styles.css`, `assets` | **Netlify** (Netlify Drop) |

The website never talks to the database directly. It talks to the API, and the API checks every request
(who is logged in, prices, stock, stamps, seats, payments) before touching the database.

---

## Live now

| What | Address | Dashboard |
|---|---|---|
| **Website** | https://replxst.netlify.app | https://app.netlify.com/projects/replxst |
| **Backend (API)** | https://replxst-api.onrender.com (check: `/health`) | https://dashboard.render.com |
| **Database** | Neon project `replxst` (Singapore) | https://console.neon.tech |
| **Code** | https://github.com/ilsa-imran/Re-Plxst_WebApp | |

Every change pushed to GitHub updates the website and the backend automatically.
The first team login was made from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in Render → replxst-api → Environment.
The "Powered by Netlify" badge is switched off (Netlify → Settings → General → Powered by Netlify badge).

---

## A. Run it on this computer (for testing)

You need **Node.js** (already installed). Open PowerShell in the `rePlxst-app\backend` folder.

**First time only:**
```
npm install
```
Then start the local database (leave this window open):
```
npm run db:local
```
In a **second** PowerShell window, in `rePlxst-app\backend`:
```
npx prisma migrate deploy
npm run db:seed
npm run create-admin -- test@replxst.com "test-admin-123" "Test team"
```
(The last line makes a **test** team login, for this computer only.)

**Every time you test:**
1. Window 1, in `backend`: `npm run db:local`
2. Window 2, in `backend`: `npm run dev` (the API, at http://localhost:4100)
3. Window 3, in `rePlxst-app`: `python -m http.server 8765`, then open **http://localhost:8765**

Don't double-click `index.html`: open it through the address above.

---

## B. Put it online (same way as the cafeteria app)

The cafeteria app runs on **Neon** (database) + **Render** (backend) + **Vercel** (website).
Re-Plxst uses the same, except the website goes on **Netlify** instead of Vercel. Vercel's free plan
doesn't allow business use, and Re-Plxst sells products. Netlify's free plan does, with no watermark.

### 1. Put the code on GitHub
1. On github.com, make a new **private** repository called `rePlxst-app` (empty, no README).
2. Upload this folder to it. `.gitignore` already keeps out secrets (`backend/.env`) and the local test database.

### 2. Database on Neon
1. Log in to **neon.tech** (the same account as the cafeteria).
2. Either **New project** → `replxst` (region **Singapore**, Postgres 17), or, if the free plan won't allow another project,
   open the cafeteria project → **Databases** → **New database** → name `replxst`. Either way the two apps' data stays separate.
3. Click **Connect**, choose the `replxst` database, and **turn off "Connection pooling"**. Copy the connection string:
   it must **not** have `-pooler` in it (the pooled one was unreliable with Prisma in the cafeteria project).
   **Keep it secret.** Don't put it in `data.js` or send it to anyone.

### 3. Backend on Render
1. **render.com** → **New** → **Web Service** → choose the `rePlxst-app` repository.
2. Settings:
   - **Name:** `replxst-api` (your address becomes `https://replxst-api.onrender.com`)
   - **Root directory:** `backend`
   - **Runtime:** Node · **Instance type:** Free
   - **Build command:** `npm ci && npx prisma generate && npx prisma migrate deploy && npm run db:seed && npm run build`
   - **Start command:** `npm start`
3. **Environment variables:**
   - `DATABASE_URL` = the Neon connection string from step 2
   - `JWT_SECRET` = a long random secret. Make one in PowerShell: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
   - `ALLOWED_ORIGINS` = leave as `https://example.com` for now (you'll fix it in step 5)
4. **Create Web Service**. When it says **Live**, open `https://replxst-api.onrender.com/health`. It should show `{"status":"ok"}`.
5. **Your real team login:** Render → your service → **Shell**, then run (with your own email and a strong password):
   `npm run create-admin -- you@yourmail.com "your-strong-password" "Your name"`

### 4. Website on Netlify
1. In `data.js`, replace the `""` in `apiUrl` with your Render address:
   `apiUrl: ["localhost", "127.0.0.1"].includes(location.hostname) ? "http://localhost:4100" : "https://replxst-api.onrender.com",`
   Also put your real WhatsApp number and JazzCash/Easypaisa details in `data.js`. Push the change to GitHub.
2. **app.netlify.com** → **Add new project** → **Import an existing project** → GitHub → `rePlxst-app`.
   Leave the build settings as they are (`netlify.toml` already says which files to publish) → **Deploy**.
3. **Site configuration** → **Change site name** → e.g. `replxst`. Your address becomes `https://replxst.netlify.app`.

### 5. Connect them
1. On Render → **Environment**: set `ALLOWED_ORIGINS` = `https://replxst.netlify.app` (your exact Netlify address, no `/` at the end) and save. Render restarts.
2. Open your Netlify address, sign up as a customer, then try **Team login** with the login from step 3.5.

From now on, every push to GitHub updates the website and the backend automatically.

---

## Good to know

- **Render's free server sleeps** after 15 minutes without visitors. The first person after that waits about a minute while it wakes up (the app says "Waking up the server…"). To avoid this, Render's paid plan is about $7/month.
- **Neon's free plan** is plenty to start (0.5 GB). Pictures are stored small (about 100–300 KB each).
- **Passwords** are stored scrambled (bcrypt). Nobody, including you, can read them.
- **Forgot password:** the app doesn't send emails. The customer messages you on WhatsApp. You check it's really them (same phone number as their account), then go to **Team dashboard → Overview → Help a customer who forgot their password**, make a temporary password, and send it to them. They change it in **Profile → Change password**.
- **Paying givers their 50%:** after a pickup is collected, go to **Team dashboard → Givers → Record an artwork** and choose who gave the item. Add it to the shop, or mark it sold yourself if it sells elsewhere. When a shop order is marked **Delivered**, the giver's share shows under **To pay**. Send the money yourself (the app doesn't move money), then tap **Mark as paid**. Givers follow it in **Profile → My art and earnings**. If the giver chose **Make it for me to keep**, the artwork can't be sold: mark it **Ready**, then **Handed over**. The share is `giverShare` in `data.js` and `GIVER_SHARE` in `backend/src/lib/artworks.ts`; change both together.
- **Paid workshop bookings:** customers must pay first, then enter the method and transaction ID, and upload the receipt screenshot. The app reads the screenshot and refuses it unless it looks like a receipt showing the same TID and amount. The database refuses a TID or screenshot that's already been used. The booking waits as **Payment pending** (seats held) until the team checks the **Payments** tab and taps **Approve** or **Reject**. **Always check the money really arrived in your account before approving**, because screenshots can be edited.
- **Cancelling an order** in the dashboard puts the items back in stock and gives back any stamps the customer used.
- **Backups:** Neon keeps a short restore history on the free plan. For important data, export from the Neon dashboard now and then.
