# Kasi Tickets API

Node.js + Express backend for Kasi Tickets, using Neon (PostgreSQL).

## 1. Set up Neon

1. Create a free project at https://neon.tech.
2. Click **Connect** and copy the **pooled** connection string (the host contains `-pooler`).
3. Copy `.env.example` to `.env` and fill in:
   - `DATABASE_URL`: the Neon string
   - `ADMIN_PASSWORD`: your admin password
   - `JWT_SECRET`: run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

## 2. Run it

```bash
npm install
npm run migrate   # creates or updates the tables in Neon (safe to run again)
npm run dev       # starts the API and the website together
```

Open **http://localhost:4000** for the website. The API lives at the same address under `/api`.

- Buyers: the Events and My tickets pages.
- Staff: add `#staff` to the address (http://localhost:4000/#staff) and log in with your `ADMIN_PASSWORD`. There you add categories, areas and events (with poster images), cancel or delete events and see sales.
- Check the API alone: `curl http://localhost:4000/api/health` should return `{"ok":true}`.

The website files are in the `public` folder (`index.html`, `app.js`, `qrcode.js`). Edit them and refresh the browser.

Ticket QR codes are real and contain the ticket code. Staff can type or scan the code into `POST /api/admin/scan`. Gate staff open **http://localhost:4000/#scan**, log in, choose the event, and scan QR codes with the phone camera or type the code. The screen shows ADMIT or DENIED and a live "checked in X of Y" count. The camera needs a secure (https) address, so on a phone it works once the site is online. Typing codes works everywhere.

**Want sample events so the site is not empty?** Run `npm run seed`. It adds sample categories, areas and six events. Delete them from the admin when you add your own.

## 3. Add your data (admin)

```bash
# log in, copy the token
curl -X POST localhost:4000/api/admin/login -H 'content-type: application/json' -d '{"password":"YOUR_PASSWORD"}'

TOKEN=paste-token-here
curl -X POST localhost:4000/api/admin/categories -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"name":"Tavern night"}'
curl -X POST localhost:4000/api/admin/areas -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"name":"Mamelodi"}'
curl -X POST localhost:4000/api/admin/events -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{
  "title":"Celebrity Night","featuring":"DJ Example","categoryId":1,"areaId":1,
  "venue":"Your Tavern","startsAt":"2026-12-20T20:00:00+02:00","ageLimit":18,
  "tiers":[{"name":"General","priceCents":8000,"capacity":200},{"name":"VIP","priceCents":15000,"capacity":30}]}'
```

Money is always in **cents** (R80 = 8000). Times need the South African offset `+02:00`.

## Endpoints

Public
| Method | Path | What it does |
|---|---|---|
| GET | /api/meta | Category and area lists, plus the service fee |
| GET | /api/events?category=&area=&q= | Upcoming published events with tickets remaining |
| GET | /api/events/:id | One event |
| POST | /api/orders | Reserve tickets for 15 minutes. Body: `eventId`, `items:[{ticketTypeId,qty}]`, `buyerName`, `buyerPhone`, `paymentMethod` |
| POST | /api/orders/:id/pay | Demo only. Marks the order paid |
| GET | /api/orders/:id/tickets | The buyer's tickets and codes |

Admin (send `Authorization: Bearer <token>`)
| Method | Path | What it does |
|---|---|---|
| POST | /api/admin/login | Returns a 12 hour token |
| POST / DELETE | /api/admin/categories, /areas | Add or remove (refused while events use it) |
| GET / POST | /api/admin/events | List all or create with ticket types |
| PATCH | /api/admin/events/:id | `{"status":"draft"|"published"|"cancelled"}` |
| DELETE | /api/admin/events/:id | Only if no tickets were ever reserved |
| POST | /api/admin/scan | `{code, eventId?}` for the gate. Results: ok, already_used, invalid, wrong_event, not_paid, void |

## How it protects you

- **No overselling.** Tickets are reserved with an atomic SQL update, and the database also has a hard `sold <= capacity` rule. Tested with five buyers racing for the last ticket.
- **Tickets work once.** Scanning marks the ticket used in a single step, so a screenshot copy is refused.
- **Unpaid holds expire** after 15 minutes and the tickets go back on sale.
- Rate limits on login and ordering, input validation, CORS locked to `ALLOWED_ORIGINS`.

## Roles: main admin and organisers

- **Main admin (you):** logs in at `/#staff` with just `ADMIN_PASSWORD` (leave the email empty). Sees everything: all events and sales, payments and bank statement import, categories and areas, and the **Organisers** panel.
- **Organiser (a tavern or venue):** logs in at `/#staff` with their email and password. Sees and edits only their own events and sales, and can scan tickets for their own events. They cannot see payments, other organisers, or change categories and areas.

Organiser accounts are **invite-only**. In the Organisers panel, enter a name and email and click **Create organiser**. A temporary password is shown once, so send it to them privately. You can **suspend** an organiser (they are locked out immediately), reactivate them, or issue a **new password** if they forget it. Organisers can change their own password after logging in. Events you created before this feature belong to "Kasi Tickets" (you).

Money from all events still lands in your account, so keep records of what you owe each organiser. Passwords are stored hashed (scrypt), never in plain text. Login is limited to 10 attempts per 15 minutes per address.

## Fees and venue payouts

**Pricing:** organisers pay **5% of ticket sales with a R2 minimum per paid ticket**. Buyers pay only the ticket price (`FEE_CENTS=0`). Free tickets, and cash sales at the door, cost nothing. A venue's **first event is free of our fee** by default.

Each organiser has their own terms (fee %, minimum, free events left, payout details), set in the admin under **Organisers**. The terms are saved on each event when it is created, so changing them later only affects new events. Events created before this feature have no fee.

**Payouts:** the admin's **Venue payouts** panel lists every event with ticket sales, our fee, adjustments, what is already paid and what is owed. An event becomes **due the next business day after its event day** (South African time; public holidays are not considered). Click **Mark paid** after you have transferred the money, or **Pay early** for a trusted venue. Organisers see the same statement, read-only.

- **Refunds and chargebacks:** add an **adjustment** (a negative amount with a reason) and it comes off what the venue is owed. A positive adjustment adds to it.
- **Cancelled events:** no fee and nothing owed. Refund the buyers yourself (in the Yoco Portal or your bank), then no payout is possible for that event.
- Only paid orders count. Unpaid and expired orders are ignored.
- If an adjustment after a payout leaves the venue owing you, the statement shows "Venue owes us".

## Taking payments by bank transfer (EFT, no payment provider)

Set `PAYMENTS_MODE=eft` and fill in the `BANK_*` lines in `.env`. At checkout the buyer gets your bank details and a unique reference like `KT482913`, pays from their banking app, and their order waits as "pending". Tickets are held for `EFT_HOLD_HOURS` (default 12).

Confirm payments in the admin (`/#staff`), in the **Payments** panel:
- **Mark paid** confirms one order. Do this only when the money is visible in your bank account.
- **Import bank statement**: upload the CSV from your bank. It finds each `KT######` reference, compares the amount, and shows what it will confirm before anything changes. Amounts that are too low, unknown references and already-paid orders are flagged, not confirmed.
- If money arrives after the hold expired, the tickets are taken back automatically if still available. If they sold out meanwhile, the order is flagged so you can refund the buyer.

Never confirm from a screenshot or an SMS. Only trust your bank account.

## Card payments with Yoco

Buyers who choose "Pay by card" are sent to Yoco's secure checkout page (we never see card details). When the payment succeeds, Yoco calls `POST /api/payments/yoco/webhook` and the order is confirmed automatically. Bank transfer stays available as a backup. Buyers are offered whichever methods are set up in `.env`.

Setup:
1. Create a Yoco profile, then in the Yoco Portal open **Selling Online > Payment Gateway** and copy the **test** secret key into `YOCO_SECRET_KEY`.
2. Put your site's public https address in `PUBLIC_URL` (no slash at the end). Yoco can only reach a public https address, so use your hosted site, or a tunnel tool while testing.
3. Run `npm run yoco:webhook` once. It registers the webhook with Yoco and prints a secret. Put it in `.env` as `YOCO_WEBHOOK_SECRET` and restart. Yoco shows it only once.
4. Test with a Yoco test card from their developer docs. When happy, swap in your live key and register the webhook again.

Safety built in: webhooks are accepted only with a valid signature and a fresh timestamp, events for checkouts we did not create are ignored, a payment smaller than the order is not confirmed, and repeated deliveries do nothing twice. If a card payment arrives after the tickets sold out, the order shows in the admin as "PAID but sold out: refund needed" so you can refund it in the Yoco Portal.

## Before you go live

1. **Real payments.** Pick a provider (PayFast, Peach Payments, Ozow). Create the payment when the order is made, and when the provider's webhook confirms it (verify the signature), call `markOrderPaid(orderId, providerRef)` from `src/orders.js`. Then set `PAYMENTS_MODE=live` to switch off the demo route.
2. **Late payments.** If money arrives after a hold expired, `markOrderPaid` returns a 409. Decide how to handle it (refund or re-reserve).
3. **Refunds.** Cancelling an event does not refund anyone yet. Do it through your provider and set the order to `refunded`.
4. **Hosting.** Use a server that stays running (Render, Railway, Fly.io), because the hold-expiry timer needs it. On serverless hosting, call `expirePending()` from a scheduled job instead.
5. **Privacy (POPIA).** You store buyer names and phone numbers. Keep them private, only collect what you need, and add a privacy notice.
6. Use a strong `ADMIN_PASSWORD`, serve only over HTTPS, and never commit `.env`.
