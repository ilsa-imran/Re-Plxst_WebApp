# Re-Plxst web app

**Recollect · Reimagine · Recreate.** A mobile-first web app for Re-Plxst, Karachi.

## What it does

| Screen | What people can do |
|---|---|
| Home | Greeting, four big buttons (Report a spot, Request pickup, Shop, Workshops), stamp card, next pickup and next event |
| Report a spot | Take or upload a photo, drop a pin on the map (or use their location), add the area and a note |
| Request a pickup | Choose items and amount, add a photo, address, day and time slot; free within 5 km |
| My requests | Track pickups, reports, orders and bookings with a status timeline; cancel a pickup |
| Shop | Browse by category, personalise items, cart, use 1 stamp for 10% off, cash on delivery / JazzCash / Easypaisa, send the order on WhatsApp |
| Workshops and events | See workshops and stalls (Dachi, campus), book seats, invite rePlxst to a school |
| Join the team | Volunteer or student-ambassador sign-up |
| Profile and points | Stamps (1 kg = 1 stamp), claim a free keychain at 5 stamps, save details |
| Team dashboard ("Team login") | Sign in with a team email and password. Overview and map of reports; update reports, pickups (enter kg to award stamps), orders, invitations, volunteers; approve or reject workshop payments; record artworks made from given items, see which givers are owed their share and mark them paid; add and delete events and products; edit prices and stock; make a temporary password for a customer who forgot theirs |

## How it's built

Same setup as the cafeteria pre-order project:

- **Database:** PostgreSQL, managed with **Prisma** (`backend/prisma/schema.prisma`). Online: **Neon**.
- **API:** **Express** + TypeScript in `backend/`. It handles logins (bcrypt passwords, JWT tokens), checks prices, stock, stamps, seats and payments, and stores pictures privately. Online: **Render**.
- **Website:** plain HTML, CSS and JavaScript (`index.html`, `app.js`, `data.js`, `styles.css`). Online: **Netlify**.

## How to run and put it online

See **SETUP.md**: running it on this computer (with a local PostgreSQL database) and putting it online (Neon + Render + Netlify).

## Good to know

- Customers sign up with name, phone, email and password, and can log in on any phone. Each customer only sees their own data; the team sees everyone's.
- The team logs in separately ("Team login" on the login screen). Team logins are made with `npm run create-admin` in the backend.
- Paid workshops need payment proof (method, transaction ID, receipt screenshot). The screenshot is checked automatically, and the team approves or rejects each payment in the **Payments** tab.
- Settings (API address, WhatsApp number, payment details) are in `data.js`.
