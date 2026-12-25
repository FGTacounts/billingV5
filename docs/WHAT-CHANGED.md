# What changed, and what you need to do

## 2026-12-25 — E-commerce tab: Amazon and noon

**Run `scratchpad/RUN-ME-59-ecommerce.sql`** (Supabase → SQL Editor; check the
address bar says isdeheipdfmwzmmnnidr). It adds one table and changes no
existing row. Then deploy the web app and put the new app build on the devices.
Until it is run, the tab only says it is not switched on.

Also: **have a customer for Amazon and one for noon in Customers.** The
month's invoice is made out to them.

- New tab after Sales, managers and admins only. Amazon (Seller, FBA) and noon
  (Seller, FBN), each page in that marketplace's colours.
- Bill products: the stock comes off at once. Nothing is a sale yet.
- Lines are grouped by month. Type what you received per line, or export the
  month, fill in Received Total and import it back.
- Add sales, whenever you like: one invoice from the lines with an amount,
  VAT added on top. It then counts in Sales, Dashboard, Reports and GP.
- Undo an invoice, or put returned pieces back in stock.
- Two sample sheets: daily products, and large orders.

## 2026-12-25 — GRN dates and the Extra section

**Run `scratchpad/RUN-ME-58-WITH-product-details.sql`** (Supabase → SQL Editor;
check the address bar says isdeheipdfmwzmmnnidr). It is RUN-ME-58 plus the
details and brand names from the stock workbook of 09.05.2026, matched on SKU. The result says
how many products got each detail; the last row lists the SKUs marked UAE. It
stays on this Mac — it is not in GitHub (supplier names and costs). The plain
RUN-ME-58-grn-dates-and-product-extras.sql is then not needed.
Then deploy the web app and put the new app build on the devices.

- Each arrival of stock keeps its own GRN date. A product shows every GRN, how
  many pieces are left of it, and the sum behind Stock arrival days. The oldest
  stock is counted as sold first.
- Uploading with "Add to stock" records a GRN: the old stock keeps its date.
- New Extra section on a product, closed until tapped: supplier, COO, RMB cost
  (this was VAC China), ctn qty, CBM, weight, HS code. Managers only.

## 2026-11-30 — Past invoices loaded with their articles (2020 to 2026)

**Run the files in `scratchpad/RUN-ME-52-past-invoices/`, in number
order, part 01 to part 08** (Supabase → SQL Editor; check the address
bar says isdeheipdfmwzmmnnidr). One file at a time: open it, paste, Run.
Each ends with a small result saying what it added. Running a part twice
adds nothing the second time. These files stay on this Mac — they are not
in GitHub (customer names and prices; the repository is public).

- **2,657 old invoices** (Jul 2020 – Jun 2026, AED 6.09m incl. VAT) from
  the `inv file` folder become delivered orders with their articles, each
  with a confirmed payment for the full amount dated the invoice date, so
  **no customer's balance changes**. They show in past months' sales.
- **78 invoices already in the app** (being collected) get their
  articles. Their totals, payments and balances are not touched.
- **162 customers** seen only on old invoices are added **inactive**,
  codes OLD-001 … OLD-162. Several are spellings of a customer you already
  have (e.g. SHAMEENA / SHEMEENA) — merge or rename them as you go.
- **3,579 articles** not in the app are added **inactive, stock 0**:
  2,542 from the master sheet (06.07.2026), 1,037 seen only on invoices
  (cost unknown, so those lines show no GP).
- **Old prices**: each customer gets the last price billed per article
  where the app had none. Prices already in the app are kept.
- `what-is-loaded.csv` in the same folder lists every invoice, the number
  it got, and the file it came from.
- An invoice whose number was already used (copied sheets often kept the
  old number) is stored as `<number>-OLD`; the printed number is in the
  manager note. Not loaded: credit notes, and 173 sheets with no readable
  number or date. 431 of the app's 509 past invoices were not in the
  folder, so they still have no articles.

## 2026-11-30 — Device locations all day, also when the app is closed

**Run `scratchpad/RUN-ME-51-location-all-day.sql`** (Supabase → SQL
Editor; check the address bar says isdeheipdfmwzmmnnidr). Every row of the
last result should say OK. Then deploy the web app and put the new app
build on every device. The background recording lives in the app, so the
old build keeps stopping when it is closed.

- Recording is now **all day** while someone is signed in, no longer 5 am
  to midnight. It stops on sign-out.
- It carries on with the app closed or the phone locked, **if location is
  set to "Always"** on that device: Settings → FGT Billing → Location →
  Always (and Precise Location on). On "While Using" it keeps going in the
  background until the app is swiped away, and uses more battery.
- Planning → Devices now says under each device when its setting stops
  the route ("Location is 'While Using' …") and what to change. A device
  shows this after it has the new build and has reported in once.
- The "App last open" column is now **Last heard from**, because devices
  report in from the background too.
- iOS shows its blue location arrow/indicator while it records in the
  background. That cannot be hidden.

## 2026-11-30 — Remove a device from Planning → Devices

**Run `scratchpad/RUN-ME-50-remove-devices.sql`** (Supabase → SQL Editor;
check the address bar says isdeheipdfmwzmmnnidr). Every row of the last
result should say OK. Then deploy the web app and put the new app build
on devices.

- Web: Planning → Devices has a **bin** at the end of each device. Press
  it, then **Remove**.
- iPhone / iPad: swipe the device left → Remove. Mac: right-click it →
  Remove.
- The device leaves the list and the map. **Its recorded routes are
  kept.** If someone opens the app on that device again, it comes back
  on its own.
- Admins only. Until the SQL is run, Remove says it needs RUN-ME-50 and
  the device stays.

## 2026-11-28 — Reports: Year to date, last month, or your own dates

Nothing to run. Deploy the web app and put the new app build on devices
— the iPhone, iPad and Mac app have the same Period menu.

- Reports → **Sales, Balance Sheet, Purchases and GRV** now have a
  **Period** button above them. Pick **Month to date** (what opens),
  **Last month**, **Year to date**, or type your own From and To dates and
  press Apply.
- The figures on screen and every download follow the period you picked —
  the CSVs and the GRV Excel. The file name carries the dates, e.g.
  "sales-leaderboard 2026-01-01 to 2026-11-28.csv".
- Purchases and GRV used to list the newest 100 / every return; they now
  open on this month too. Pick Year to date or your own dates to see more.

## 2026-11-28 — Receipt number on every payment

**Run `scratchpad/RUN-ME-49-payment-receipt-numbers.sql`** (Supabase → SQL
Editor; check the address bar says isdeheipdfmwzmmnnidr). The last result
should be one row: receipt_number / text / YES. Then deploy the web app and
put the new app build on devices.

- Collecting a payment now has a **Receipt number** field (optional) —
  type the number printed on the paper receipt you gave the customer. It
  works for cash and cheque.
- Each payment in the list shows it ("Receipt A-00412"), you can correct it
  from the payment's edit sheet, and the Payments Excel export has a
  "Receipt No" column.
- Until the SQL is run the field shows but the number is not kept.

## 2026-11-27 — Order PDF and Excel file names: INV-4712-CUSTOMER NAME

Nothing to run. Deploy the web app and put the new app build on devices.

- An order's PDF and Excel now download as
  **"INV-4712-QUEEN GENERAL TRADING LLC.pdf"** / **".xlsx"** (web) /
  **".xls"** (iPhone, iPad, Mac) — invoice number, then the customer name
  in capitals. The month (".NOV26") is no longer in the name.
- The PDFs inside "Download All" are named the same way.

## 2026-11-27 — Devices: one clear map, coloured stays; RUN-ME-48 fixed

**Run `scratchpad/RUN-ME-48-admins-and-device-locations.sql` again** (same
file, now fixed). The first try stopped at the staff-account safety check
and changed nothing. Every line at the end should say OK, including "staff
guard switched back on". Then deploy and put the new app build on devices.

- Planning → Devices is now **one map**. With nobody picked it shows where
  every device is. Pick someone: the map shows where their device is **now**,
  the route they drove that day (it draws itself in), and **every place they
  stayed 20 minutes or more**, coloured by how long:
  green 20–25 min · blue 30–40 · purple 45–55 · orange 1–2 hr ·
  red 2–3 hr · dark red 3 hr+. Each pin and each row gives the length and
  the times, rounded to the nearest 5 minutes (e.g. "~10:05 – 10:40 ·
  ~35 min"), with the address.
- The route line is thicker, with a white edge, and the map is taller.

## 2026-11-27 — Every device's location, admins only; Ajnaz and Bilal are admins

**Run `scratchpad/RUN-ME-48-admins-and-device-locations.sql` in Supabase**
(billing project — address bar says `isdeheipdfmwzmmnnidr`). To see what was
wrong with Bilal's account first, select only section 1 and Run it, and
send me what it shows; then run the whole file. The last lines should all
say OK. Then deploy the web app and put the new app build on every iPhone,
iPad and Mac.

- **Everyone is recorded now**, every role, on iPhone, iPad and Mac, from
  5 am to midnight while signed in. On each device, allow location
  ("Always" on iPhone/iPad). A Mac records while the app is open.
- **Only admins can see it.** Managers no longer can. Planning → "Devices"
  (web: the card under the filters; app: the ••• menu) shows where every
  device is now and when the app was last open. Pick one to see its route
  for a day and the **places it stayed** 5 minutes or more, with addresses.
- **Ajnaz and Bilal become admins.** The file also repairs Bilal's account
  if its login was unlinked, switched off or blocked. It does not change
  passwords: if Bilal still can't sign in, set a new password in
  Authentication → Users → bilal@fgtbilling.internal → "…".
- **The sign-in door now decides what an admin is.** Signing in by
  Warehouse → warehouse screens; by Salesman → salesman screens; by
  Manager → full admin. To switch, sign out and pick the other door. Device
  locations only show when signed in by the Manager door.

## 2026-11-27 — Routes are recorded until midnight, not noon

**Run `scratchpad/RUN-ME-47-route-log-until-midnight.sql` in Supabase**
(billing project). RUN-ME-46 is already in. Its last line should show 5 and
24. Nothing to deploy; devices pick up the new hours the next time the app
opens. The next app build also assumes midnight before it has asked.

## 2026-11-27 — Salesmen's daily route, recorded by their iPhones and iPads

**Run `scratchpad/RUN-ME-46-salesman-route-log.sql` in Supabase** (billing
project — check the address bar says `isdeheipdfmwzmmnnidr`). The last lines
it prints should all say OK. Then deploy the web app, and give the iPhones
and iPads a new app build. The Mac needs the build too, for viewing.

- While a salesman is signed in, the app records the road the device drives
  between **5 am and midnight**, a point about every 150 m, and uploads it in
  batches. Nobody else is recorded, and nothing outside those hours.
- **On each device, once:** when the app asks for location, choose "Allow
  While Using App". When it asks again, choose **"Change to Always Allow"**,
  or the route stops when the app is in the background. The blue location
  indicator shows while it records.
- **To see a route:** Planning → "Route driven" (web: the card under the filters;
  app: the ••• menu). Pick the salesman and the date.
- **Different hours?** Edit the two numbers in RUN-ME-47
  (`select 5, 24;` — 24 means midnight) and run it again. No app update
  needed.
- Routes are kept forever. A Wi-Fi-only iPad has no GPS and will record very
  little away from Wi-Fi; the Wi-Fi + Cellular models are fine.

## 2026-11-22 — Expense list shows every expense, in a steady order

Nothing to run in Supabase. Deploy the web app; the app needs a new build
(iPhone, iPad and Mac) for the order change.

- The web list stopped at 1,000 expenses, so after the past-expenses load
  the oldest 57 (early 2024) were missing and the Total read AED
  2,050,695.67. It now shows all 1,057 and AED 2,182,041.67. The Excel
  export had the same gap and is fixed too.
- Expenses on the same date no longer come out shuffled: they are grouped by
  category, then description, A–Z. Same on the web, iPhone, iPad and Mac.

## 2026-11-22 — Past expenses, Jan 2024 to Oct 2026

**Run `scratchpad/RUN-ME-45-past-expenses-2024-2026.sql` in Supabase**
(billing project — check the address bar says `isdeheipdfmwzmmnnidr`).
Nothing to deploy and no new app build. The file is only on this Mac: it
lists salaries, and the GitHub repository is public.

- Loads 1,057 expenses from the 2025EXP sheet, one per line per month,
  dated the 1st: AED 679,185.20 for 2024, 673,166.94 for 2025 and
  829,689.53 for Jan–Oct 2026.
- Estimates are left out: bad-debt provision, depreciation, and the
  leave-salary and licence accruals. VAT paid is left out too.
- The last lines it prints should all say OK. Running it again replaces
  what it loaded and leaves anything typed into the app alone.

## 2026-11-21 — Adding a product on the phone no longer copies lines

Nothing to run in Supabase, nothing to deploy on the web. The app needs a new
build (iPhone, iPad and Mac).

- Adding a product to a saved order on the phone and then changing quantities
  could insert that product again on every save, so one SKU showed up as many
  lines. Each added line is now saved once; later changes update that line.
- **The order this already happened to still has the extra lines.** Remove
  them on the order page (web) as a manager. If the order was already
  approved, removing a line puts its stock back.

## 2026-11-19 — A customer's old price goes on only when a manager applies it

Nothing to run in Supabase. The web needs deploying and the app needs a new
build.

- On a new order every line now starts at the **list price**, for everyone.
- A manager or admin presses **Use [customer]'s last prices**. Under each line
  this customer was billed at a different price, a row shows **Old price ·
  List · Difference** with an **Apply** button. Only Apply puts the old price
  on that line; once applied the button reads **Remove**.
- **Apply all** and **Remove all** sit above the table.
- A salesman's order goes in at the list price. Adding an article to an
  order already written also uses the list price.
- The **order page** has the same button, rows, Apply / Remove and Apply all
  / Remove all, so a manager can give a salesman's order the customer's old
  prices when reviewing it. On the web each Apply saves straight away; on
  the iPhone/Mac order screen it is saved with **Save**, like any other
  change there.
- Same on the iPhone, iPad and Mac.

## 2026-11-19 — Edit a GRV after it is made, and export GRVs to Excel

**Run `scratchpad/RUN-ME-44-edit-your-own-pending-return.sql` in Supabase**
(billing project — check the address bar says `isdeheipdfmwzmmnnidr`). The
web needs deploying and the app needs a new build. Until the SQL is run,
managers and admins can edit as before; a salesman or collector editing
their own return is told the file is missing.

- Every GRV row in **Payments → Returns** and **Reports → GRV** has an
  **Edit** button. It opens the return: add or remove products, change
  quantities, the value each, the amount and the note.
- Managers and admins can edit any return, pending or approved (an approved
  one moves stock by the difference). Whoever raised a return can edit it
  until it is approved — products, quantities, amount and note.
- **Export GRVs** (Payments → Returns, Reports → GRV) downloads an Excel file
  of every return: for each customer, their details on top (name, code,
  phone, address, district, TRN, salesman), then their GRVs below with the
  products and what was credited. **Export Excel** inside a return downloads
  just that one.

## 2026-11-19 — Order Excel: customer name on the file, customer header on the sheet

Nothing to run in Supabase. The web needs deploying and the app needs a new
build.

- The downloaded file is named after the customer, then the invoice:
  **M&SAVE SUPERMARKET LLC INV1234.NOV26.xlsx**. Same on the iPhone and Mac
  (.xls). The PDF's name is unchanged.
- The web Excel now starts with Customer Name, Customer Code, Order Date,
  Invoice No. and Salesman Name, then the item lines. Order Date is the
  billing date — the same date the invoice prints. The iPhone/Mac Excel
  already showed all of these in its invoice header.

## 2026-11-15 — One cost for linked SKUs; combos cost what their parts cost

**Run `scratchpad/RUN-ME-43-shelf-and-combo-cost.sql` in Supabase** (billing
project — check the address bar says `isdeheipdfmwzmmnnidr`). The web needs
deploying and the app needs a new build. Until the SQL is run, costs work as
before.

**No cost you have today is changed.** The last two lines the SQL shows only
count how many linked groups and combos already disagree; they follow the new
rules from their next change.

- **Linked SKUs (shared stock)** carry one cost. Change it on any of them and
  all of them change. When you link, the product you have open is the main
  one and its cost goes to every SKU linked; if it has no cost yet, the other
  product's is used. Prices stay separate.
- **Combos** cost their parts' costs × how many go into one set, added up
  (A AED 6 ×2 + B AED 3 → AED 15). It updates by itself when a part's cost,
  a part, or a quantity changes, and the combo's cost box is read-only with
  "Worked out from the combo's products". While any part has no cost, the
  combo's cost can still be typed. The price is never touched.

Works the same on the web, the iPhone and the Mac app.

## 2026-11-12 — Combos with 2 (or more) of one product

**Run `scratchpad/RUN-ME-40-combo-part-quantities.sql` in Supabase** (billing
project — check the address bar says `isdeheipdfmwzmmnnidr`). The web needs
deploying and the app needs a new build. Until the SQL is run the − and +
buttons do not appear and combos work as before.

Open a combo → **Combo**: each product now has **−** and **+** with the number
that goes into one set. Example: TSB220 ×2 and TTS5053 ×1, with 7 and 10 in
stock, make **3** sets (7 ÷ 2 = 3). Approving an order of 2 of the combo takes
4 of TSB220 and 2 of TTS5053; undoing it puts them back. Every combo you have
today stays at 1 of each until you change it. The product's summary reads
"Combo of 2 × TSB220 + TTS5053".

Works the same on the web, the iPhone and the Mac app.

## 2026-11-07 / 08 — Linked stock fixed, and combos

**Run `scratchpad/RUN-ME-39-linked-stock-keeps-the-higher-figure-and-combos.sql`
in Supabase** (billing project — check the address bar says
`isdeheipdfmwzmmnnidr`). The web needs deploying and the app needs a new
build. Until the SQL is run, linking behaves as before and the Combo section
does not appear.

**Linking.** Linking two SKUs used to give both the stock of the product you
had open. Opening a new SKU (0) and adding the original (200) set the
original to 0. Now the shared stock keeps the **higher** figure, whichever one
you open. **Recount TSB220 / TSB-220 and TTS5053 / TTS5053-VC**: they were
linked that way and both pairs are at 0. The old figures can't be recovered.

**Combo.** Open a product → **Combo** (under Shared stock) → search and add
the products it is made of. Its stock shows the lowest of them (A 200,
B 250 → 200) and can't be typed. Approving an order of 5 combos takes 5 of
each product; undoing the approval puts them back.

- **Linking never moves anything off a stock any more, and asks nothing.**
  Add a product that already shares stock with others and they all join:
  e.g. adding TTS5054 (shared with TTS5054-58 and TTS5058) puts all four on
  one stock. The figure kept is the highest, or for a combo the combo's.
- **One combo, several SKUs:** add the other SKUs under **Shared stock** on
  the combo. Every one of them shows the combo's stock, and selling any of
  them takes from the products.
- A product can be part of any number of combos.
- A shared-stock product can be made into a combo; all its SKUs become the
  combo.
- Refused: a combo inside another combo, and a combo sharing stock with a
  product it is made of.

Works the same on the web, the iPhone and the Mac app.

## 2026-10-22 — Export PDF failing on some orders

Nothing to run in Supabase. The web needs deploying. The app is unchanged.

**Export PDF** on invoice #4577 (and any order like it) showed "This page
isn't working — HTTP ERROR 500". The invoice font cannot print some
characters — invisible spaces, tabs, symbols like Ⓡ, emoji, Arabic — and one
of them anywhere on the invoice stopped the whole PDF. Imported orders often
carry them without anything showing on screen.

Now the PDF always prints: invisible characters are dropped, a symbol prints
as its plain letter, and anything else prints as "?". The same fix covers
statements and the PDF lists in Settings. Arabic text prints as "?" — say if
you want invoices to print Arabic properly; that needs an Arabic font added.

## 2026-10-22 — Additional changes on an order

**Run `scratchpad/RUN-ME-38-order-vat-and-vat-numbers.sql` in Supabase**
(billing project — check the address bar says `isdeheipdfmwzmmnnidr`). It
adds three columns; no order changes until you change one. The web needs
deploying and the app needs a new build.

Open an order → **Additional changes** (web: the button beside Edit details;
phone / Mac: the button in the manager's editor, under the customer). Manager
and admin, at any stage. It holds:

- **Payment terms** — moved here from Edit order details (web) and from the
  editor (app). Works as before.
- **VAT on this order** — the customer's rate (as today), **No VAT**, or
  **Another rate** (e.g. 2.5). Subtotal, VAT and total are worked out again
  straight away, so the customer's balance and the VAT figures follow, and
  the invoice prints the new rate. Works on approved orders too.
- **Customer's VAT No on the invoice** — the customer's own (as today),
  **Don't print one**, or **This number** for this invoice only.
- **Print our TRN** — untick to leave our TRN off this order's invoice.
- **Due date** — printed as the invoice's Due Date. Empty: the billing date
  plus the customer's overdue days, as today. It is the same date as
  "Extend due date" on the customer's page.
- **Order discount** — the discount on the whole order, taken off before
  VAT. It can now be set from the phone and Mac too.

Fixed along the way, because these would have printed the new choices wrong:

- The **web invoice PDF and Excel** left out the order discount — the total
  printed was higher than the total billed. They now show it.
- The **phone / Mac invoice** worked VAT out as a fixed 5% of the total, and
  never printed the customer's VAT No. It now uses the order's own figures
  and prints the number.
- The **phone / Mac** moved an order's due date back a day every time the
  order was saved in Dubai. It no longer does.

Until the SQL is run the VAT and VAT number fields say "not available yet"
(web) or explain why (app); the due date, terms and discount work already.

**Overdue is unchanged** (your choice): an order counts as overdue your
overdue days after its due date — a due date of 30 Nov with 90 days makes it
overdue at the end of February, as "Extend due date" has always worked.

## 2026-10-14 — Payment terms on one order

**Run `scratchpad/RUN-ME-37-order-payment-terms.sql` in Supabase** (it adds
one column; nothing else changes). The web needs deploying and the app needs
a new build.

A manager can now write payment terms on a single order, and that order's
invoice PDF prints them under **Payment Terms**.

- **Web:** open the order → Edit order details → **Payment terms**.
- **Phone / Mac:** open the order in the manager's editor → **PAYMENT
  TERMS**, under PO number, then Save.
- Leave it empty and the invoice prints the standard **INVOICE TO 30 DAYS**,
  as every invoice does today. Up to 40 characters; longer terms wrap to two
  lines in the box.
- The **Due Date** on the invoice does not change with it — it still comes
  from the customer's overdue days. Say if you want it to follow the terms.
- The phone's PDF and Excel used to leave the Payment Terms box empty; they
  now print the terms, like the web.

Until the SQL is run the field shows "not available yet" on the web and is
hidden in the app.

## 2026-10-12 — The phone's Request Edit is for approved orders only

Nothing to run in Supabase. The app needs a new build. The web is unchanged.

You said yes to this. A salesman's **Request Edit** button on the phone and
the Mac now appears on an approved order only — the same as the web and the
same as the warehouse's button. It used to appear on orders still waiting or
packed, where granting the request pushed the stock count up and denying it
marked the order approved without billing it.

Two things to know:

- **A request already sitting in the Inbox is not fixed by this.** If a
  salesman asked for an edit on an order that had not been approved yet,
  do not press Grant or Deny on it — open the order on the web and move it
  to the right stage yourself.
- With "order edits need approval" switched off in Settings, the salesman's
  button used to say "Reopen for Edit" and then fail. It now always sends a
  request to a manager, which works.

Built for the Mac. Not watched running signed in.

## 2026-10-12 — Your three answers, done

Nothing to run in Supabase. **The web needs deploying and the app needs a new
build.**

1. **Payment discount — the app now works like the web.** When you log a
   payment on the phone or the Mac, Discount is an AED amount on top of the
   cash, for managers and admins. Amount 1000, discount 100 settles 1100 of
   invoices. Before, the app took a percentage out of the 1000.
2. **Expenses — the app now lists everything, like the web.** No month
   picker. The total above the list is what is listed; the ring is always
   this month. Future dates are allowed.
3. **Salesman edits — the web now allows what the app does.** On the web a
   salesman can change quantities, add and remove lines on their own order
   while it is being picked, and gets a "Request edit" button on their own
   approved order.

**One thing I found and did not change — please decide.** On the phone a
salesman can also press Request Edit on an order that is still *waiting or
packed* (not yet approved). If a manager grants that, the stock count goes
**up** by the order's quantities although nothing had been taken off the
shelf; if they deny it, the order is marked approved without being billed.
This is how the phone has always behaved. I did not copy it to the web (the
web's button is on approved orders only, where it works correctly). I
suggest limiting the phone's button to approved orders too — say the word.

**Also noticed on the web:** the Expenses page and its export stop at the
newest 1,000 expenses. The app does not. Say if you want the web fixed.

**Checked how:** web typecheck and build pass; the app is built for the Mac
and the payment-allocation, money and gross-profit tests pass. Not watched
running signed in.

## 2026-10-12 — The app opens straight to the dashboard

Nothing to run in Supabase. The app needs a new build (iPhone, iPad and Mac
are one build). The web is unchanged.

- **No more sign-in screen flashing by at launch.** If you were signed in
  last time, the app opens on your dashboard at once, with what the phone
  already holds, and starts syncing immediately. It still checks your
  account with the server every time it opens — it just no longer makes you
  wait for the answer.
- **The first launch after installing this build is the old way.** The app
  has nothing remembered yet. From the second launch on it is instant.
- **No signal: 7 days, as you asked.** If the phone has no connection when
  the app opens, the person is let in as long as the server confirmed their
  account within the last 7 days. The check runs as soon as the connection
  is back. After 7 days without a successful check, it is the sign-in screen
  until there is a connection. Until today nobody could open the app at all
  without a signal.
- **Deactivating someone** works as before: the next time their app opens
  with a connection, they are signed out and told the account is
  deactivated. The difference is that their dashboard, with what was already
  on the phone, shows for a moment first. A phone kept offline locks itself
  7 days after the account was last confirmed.

**Please try these three before it goes to everyone** — I could not, because
they need a real account:

1. Sign in, close the app completely, open it again: it should open on the
   dashboard with no sign-in screen.
2. Turn on aeroplane mode, close the app completely, open it: it should
   still open on the dashboard. Turn aeroplane mode off: it should sync.
3. Deactivate a test user on the web, then open the app on that user's
   phone: the dashboard shows briefly, then the sign-in screen with "Account
   is deactivated".

## 2026-10-12 — The Mac app is being brought level with the web

You asked for everything on the web to be in the Mac app and to work the
same. The Mac app is the iPhone app built for the Mac, so every change here
reaches the iPhone and iPad too. **Nothing to run in Supabase. The app needs
a new build.** The web is unchanged.

I read both apps side by side, screen by screen. The full list of what
differs is in `docs/MAC-PARITY.md` — about seventy items. This is the first
batch: the places where the two apps showed **different numbers**.

- **Gross profit** is now the web's: imported invoices (which have no cost)
  no longer drag GP % down, a line with no cost is no longer counted as all
  profit, and an order discount comes off. GP % reads "—" when nothing has a
  cost behind it.
- **Dashboard:** Profit is gross profit less the month's expenses (it showed
  gross profit twice). Pending / Waiting / Packed count every open order,
  not only this month's. Expenses no longer take in the last day of the
  month before.
- **Orders:** each row shows what was actually billed — imported invoices
  read AED 0.00 before. On the Mac's table, Received and Balance are real
  (from confirmed payments); they were placeholders.
- **Order discount — the important one.** A discount you give on the web
  ("Order discount" inside an order) was invisible to the app. Approving
  that order on the Mac billed it at full price, and saving it from the Mac
  put the total back up. The app now reads the discount, shows it, and bills
  with it. You still set it on the web for now.
- **Reports:** Sales is month to date before VAT (it was all-time with VAT).
  The Balance sheet uses sales before VAT. Aging and Statement Summary take
  goods returns off, as the Customers page does.
- **Invoices** lists billed invoices only, by billing date, and can be
  sorted. It used to include orders still in the warehouse.
- **Expenses:** shows the type and category you actually saved, has a Notes
  field, has the summary card from the web, and no longer changes "Fuel" to
  "fuel" when you edit one. An imported expense no longer lands a day early.
- **Signing in:** a deactivated login is refused and told why — it used to
  get in. Return works in the login form. The sidebar stays pinned.

**For you to decide** (matching the web here would take something away from
the app, so I left them):

1. Logging a payment: the app takes a discount as a percentage out of the
   amount typed; the web takes an AED amount on top of it. Which one?
2. Expenses: the app lists one month at a time and blocks future dates; the
   web lists everything and allows them.
3. A salesman can edit an order that is being picked on the app, and not on
   the web.

**Two faults I found on the web while matching it**, not fixed: the Reports
balance sheet counts expenses dated the last day of the previous month in
this month, and it can under-count cost of goods in a busy month. Say if you
want them fixed.

**Checked how:** built for the Mac; the money and gross-profit tests pass
(20 of 20). Not watched running — I cannot sign in to the app — so please
open Dashboard, Orders, Reports and Expenses on the Mac and compare a few
figures with the web before it goes to everyone.

## 2026-10-12 — The iPhone, iPad and Mac app is faster

Nothing to run in Supabase. The app needs a new build (it is one app, so one
build covers all three). The web is unchanged — it had its own speed pass on
6 October, and this brings the app level with it.

No screen looks or works differently. What changed is how the app keeps
itself up to date:

- **Saving an order no longer makes every other device reload again and
  again.** A twenty-line order used to make each open phone, iPad and Mac
  download the whole order book twenty times, one after another, redrawing
  the screen each time. It is now once. This is the stutter you would have
  felt while someone else was entering or picking orders.
- **A sync is about three times quicker.** The app asked the database ten
  questions one after the other; it now asks them together.
- **A sync that finds nothing new no longer redraws anything.** Opening the
  app, or clicking back into the Mac window, used to redraw every screen
  eight or more times even when nothing had changed.
- **Saving the offline copy no longer freezes the screen.** After every
  sync the app stopped for about an eighth of a second to write its offline
  copy. That now happens in the background.

One thing you might notice: a change made on another device can take up to
half a second longer to appear, because the app now waits a moment to
collect a burst of changes into one reload. The web does the same.

**One bug closed along the way.** At launch the app could, by bad timing,
read the product list before it knew you were a manager. Editing a product
straight after that could have blanked that product's VAC, VAC China, stock
arrival and holding days. I did not see it happen — I found it reading the
code — and it can no longer happen. If any product is missing those four
figures and you remember entering them, this is the likely reason.

Not tested on a real device, only in the simulator: I cannot sign in to the
app. Worth a few minutes of normal use on a phone and on the Mac before it
goes to everyone — sign in, take an order, pick it on a second device, and
check both follow each other.

## 2026-10-12 — Two fixes on the phone: the leaderboard's size, and "Picked by"

Nothing to run in Supabase. The phone needs a new build. The web is
unchanged.

- **The Sale leaderboard on the manager's dashboard was too big.** The
  names and amounts were more than twice the size of everything around
  them, so "AED 7006.40" broke onto two lines and "Shamseer" was cut to
  "Shams…". It is now the size of the Payments and Expense cards beside
  it: each salesman is one line, name on the left, amount on the right.
  Nothing else about it changed — same order, same figures, and tapping a
  name still opens that salesman.
- **"Picked by" followed by a long code instead of a name.** This was
  already fixed in the code on 10 October, so a build made since then
  shows the name; the screenshot came from an older build. The code in the
  screenshot belongs to the warehouse login Sandeep, and it will read
  "Picked by Sandeep".
- **One more thing found while checking:** after that fix a picker's own
  lines would have said "Picked by" with their own name, in someone else's
  colour, as if a colleague had picked them. Your own picks now stay
  yours: no label, and the colour you chose in Settings.

## 2026-10-12 — The iPhone widgets were redesigned, and there is now one

Nothing to run in Supabase. The phone needs a new build. The web is
unchanged.

**One thing for people to do on their phones:** a manager's widget carries
over by itself. Anyone who had the old Salesman or Warehouse widget on their
home screen will find it blank after updating — hold it, remove it, and add
"FGT Billing" from the widget list. Lock-screen widgets carry over.

There used to be three home-screen widgets (Salesman, Manager, Warehouse)
and anyone could add any of them; for a manager two showed the same number.
There is now **one, called FGT Billing**, in small, medium and large. It
shows whoever is signed in their own figures:

- **A salesman** — sales this month, how far that is towards the target,
  what they have collected, their draft / waiting / approved orders, and on
  the large one the last six months of sales beside payments and the last
  thirty days. Medium and large have the New order button.
- **A manager** — the team's sales this month, payments collected, expense,
  gross profit, orders pending approval, and on the large one the last six
  months and the top sellers.
- **Warehouse** — orders in the queue, today's progress, and pending /
  picking / packed.

The **lock-screen** widget is still there and shows the one headline figure.

It looks like the widgets that come with the iPhone: one big figure, a line
under it, and one chart, in type you can read at arm's length.

Things on the old widgets that were wrong and are fixed:

- **Top sellers was always empty.** It now lists them.
- **The Expense ring was not real.** It was drawn three-quarters full
  whatever the figure, next to a made-up list of categories. Expense is now
  a plain figure.
- **Payments and expense went stale.** They only updated when someone
  opened the Payments or the Expense screen. For a manager they now update
  every time the dashboard opens. A salesman's "Collected" still updates
  when they open Payments.
- **A new month no longer shows last month's payments or expense.** Until
  the app has this month's figure the widget leaves the space empty.
- **"+102%" next to sales** compared this month so far with all of last
  month. It now simply says "Last month 91K".

After signing out, the widgets ask you to sign in instead of showing the
last person's figures.

## 2026-10-11 — Dead code removed from the phone app

Nothing to run in Supabase. Nothing looks or behaves differently. The phone
needs a new build for it to take effect; the web is unchanged.

Code that no screen could reach was deleted from the iPhone app: five unused
files, 31 functions and 10 types nothing called, 57 unused properties, and 45
strings nothing showed — about 1,500 lines. The list, and what was
deliberately left, is in docs/DECISIONS.md.

The customer sheet on the phone also carried a "Delete customer"
confirmation that no button could open. You asked for it to go, and it has.

The unused Core Data model file (`Billing.xcdatamodeld`, Xcode's template)
is removed too. The app never stored anything in it.

## 2026-10-10 — Dead code removed from the web app

Nothing to run in Supabase. Nothing looks or behaves differently. The web
needs a deploy for it to take effect; the phone is unchanged.

Code that no screen or route could reach was deleted: two unused files, one
unused route (`/api/maps/token` — the map uses a different one), eleven
functions nothing called, some unused imports, and 19 strings nothing showed.
The list, and what was deliberately left, is in docs/DECISIONS.md.

One thing is waiting on you: `/api/drive/upload` looks unused, but it was
written for the phone and an older installed build may still use it, so it
was left in place.

## 2026-10-10 — Expenses and Customers have a summary card

Nothing to run in Supabase. The web needs a deploy. The phone is unchanged.

**Expenses**, at the top of the page:

- **Spent this month** — everything logged this month, with last month's
  total under it. It is the same figure as the centre of the donut.
- **Fixed / Variable / Purchase** — this month's total of each type and how
  many were logged.
- **Biggest this month** — the five largest single expenses.

It counts every expense, whatever tab, type or search is chosen underneath.
Today it reads zero: the only expenses in the system are three from August.

**Customers**, at the top of the page, for managers and admins:

- **Customers** — how many are on the list, and how many were added this month.
- **Outstanding** — everything customers owe, and how many owe it. It is the
  Dashboard's Remaining and Overdue added together (AED 1,279,814.65 today,
  from 151 customers).
- **Overdue** — the part of that which is past the customer's terms. It is the
  Dashboard's Overdue (AED 819,814.44 today, 108 customers).
- **Bought this month** — how many customers were invoiced this month, and
  how many invoices.
- **Owes the most** — the five customers with the largest balance, and how
  old their oldest unpaid invoice is.

Salesmen and the warehouse do not see the Customers card.

One thing you may notice: the card says 108 customers are overdue, and the
list's Overdue filter shows 113. The list goes by a customer's oldest
invoice even when that invoice has been paid; the card (like the Dashboard)
only counts invoices still owed. The list was left as it is — say if you
want it changed.

---

## 2026-10-10 — Products has a summary card

Nothing to run in Supabase. The web needs a deploy, and the phone needs a
new build. **Deploy the web first**: the phone's card reads its figures from
the web app, and until the web is live it says it couldn't load.

At the top of Products, for managers and admins, on the web and the phone:

- **Stock value** — what is on the shelves, at cost. If some articles in
  stock have no cost, it says how many, because they add nothing to it.
- **At selling price** — the same stock at list price, before VAT.
- **In stock** — how many of the active articles have stock, how many pieces
  that is, and how many are out of stock.
- **Sold this month** — the sale value, pieces and number of different
  articles on this month's invoices. It is the same total Sales shows.
- **Most sold this month** — the five articles that sold the most pieces,
  with the value of each.

Salesmen and the warehouse do not see the card. Inactive articles are not
counted in it. On the phone it sits above the category folders (above the
table on an iPad), not inside a category or a search.

---

## 2026-10-07 — An order's stock is taken once, however many times Approve is pressed

**Run in Supabase:** `scratchpad/RUN-ME-35-approve-takes-stock-once.sql`.
The web needs a deploy, and the phone needs a new build. Until the SQL has
been run, both apps keep approving exactly as they did, so nothing stops
working in between.

- **Checked: a 12-piece order takes 12 pieces off the shelf** — the picked
  quantity, or what was ordered if it was never picked — on the web and on
  the phone. That was already right.
- **An order can no longer be approved twice.** A phone whose list had not
  refreshed could approve an order the web had already approved, and take
  its stock a second time (24 instead of 12); "approve again to issue a
  number" on the phone did the same, and two clicks on the web within the
  same second could too. The database now checks the order, takes the stock
  and marks it approved in one step, so the second press finds it approved
  and takes nothing.
- **Taking an approval back gives the stock back once**, the same way.
- **Taking an approval back on the web no longer puts stock on a product
  that keeps no count.** Approval never takes from one, so giving back
  turned "not counted" into a number. The phone already did this right.

---

## 2026-10-06 — GRV and credit note numbers, and ticking a GRV when collecting

**Run in Supabase:** `scratchpad/RUN-ME-34-grv-and-credit-note-numbers.sql`.
The web needs a deploy, and the phone needs a new build: both collection
screens on the phone (Payments → Add payment, and Collect from a customer)
list and tick open GRVs the same way. Until every phone has the new build,
an older phone will not show an open GRV when collecting.

- **Every return approved from now on gets a number** — GRV100, GRV101 … —
  shown in Payments → Returns and on statements. Returns approved before
  today keep no number and keep coming off the oldest invoice as before.
- **A numbered GRV stays open until it is used.** It appears on the
  statement as its own line — date, GRV number, minus the amount — and the
  total comes down by it.
- **A discount given while collecting is now a credit note** — CN100,
  CN101 … — and appears on the statement as its own minus line, instead of
  being added into "Received". Only managers and admins can give one.
- **Collecting a payment:** open GRVs are listed under the invoices with a
  tick box. If one is left unticked, pressing Collect asks whether to use it
  or continue without it.

---

## 2026-10-06 — Pages open faster

Nothing to run in Supabase. The web needs a deploy; the phone is unchanged.

- **A loading screen appears the moment you click** a page, instead of the
  old page sitting there until the new one is ready.
- **One sign-in check per page instead of three.** Each page used to confirm
  who you are with Supabase three times, one after another, before showing
  anything.
- **Six pages download 110 kB less** — Dashboard, Orders, Products,
  Customers, Expense and Settings. The Excel reader behind the Import button
  now loads only when you actually import a file.
- **The Dashboard loads once, not twice**, when it opens, and a burst of live
  changes (approving an order writes several rows) now causes one refresh
  instead of one per row.
- **The web server now runs in Mumbai**, next to the database
  (`vercel.json`). If Vercel was already using Mumbai this changes nothing;
  if it was using its default (Washington, USA), every database call was
  crossing the world and back.

Also fixed: on **Payments**, after switching "only what I collected" on or
off, the next live payment could put the list back the way it was. It now
keeps the setting you chose.

---

## 2026-10-01 — Orders waiting for approval show their amount

Nothing to run in Supabase. The web needs a deploy; the phone is unchanged.

Orders that a manager has not approved yet (pending, waiting, picking,
packed) listed as **AED 0.00** on the web, because the amount is only saved
on approval. The web now adds the lines up for these, the way the phone
already did, so you see what the order comes to (VAT included). Approved
orders show the saved invoice figure as before.

---

## 2026-10-01 — Pick a month on Sales and the Dashboard; GP fixed

Nothing to run in Supabase. The web needs a deploy; the phone is unchanged.

**Month chooser.** Sales and the Dashboard have a month menu at the top.
Pick a month and the page shows that month: sale, GP, profit, orders,
expenses, money collected, the leaderboard and the charts. It opens on the
current month each time. Things that are about *today* stay as they are:
pending/waiting/packed counts, and Remaining and Overdue.

**GP was wrong.** GP % was GP divided by *all* sales, including imported
invoices that have no product lines and so no cost. For September that showed
32%; the real margin on orders with costs is **53.2%** (GP AED 26,553.79). The
GP card on Sales now also says how much sale was left out for having no cost
(AED 32,553.30 in September). A line with no cost used to count as pure
profit, and an order discount was not taken off GP; both are fixed.

Also fixed: the daily sale chart showed each day's sale one day late and drew
an extra empty day at the end; "Month to date" started a day early; and
expenses on the last day of a month also showed in the next month.

---

## 2026-10-01 — Notes for the warehouse and the salesman on an order

Nothing to run in Supabase. The web needs a deploy; the phone is unchanged.

Open any order as a manager on the web and you now have **+ Add note for
warehouse** and **+ Add note for salesman** (they read "Edit note for …" once
written). The warehouse sees its note on the order, and the salesman sees
theirs, as with notes written when the order was created. The phone's order
editor already had both.

---

## 2026-09-30 — One team target, set by you

**Run in Supabase:** `scratchpad/RUN-ME-32-team-target.sql`. The web needs a
deploy and the phone a new build.

"% to target" on the Sales page now measures the team against a team target
you set. On the web, a Team target field sits under "% to target" (managers
only). On the phone it is the team target on the Reports screen, as before.
Leave it blank and the team is measured against the salesmen's goals added
up, which is what the web showed until now (3 × 100,000 = 300,000, hence 24%).
The dashboard's team goal and the Reports team target use the same figure.

Why the two apps disagreed: the phone saved its team target into the same
place the web keeps each salesman's default goal. Setting the team to
100,000 on the phone gave every salesman a 100,000 goal on the web. They are
now stored apart.

**After running the SQL, set the team target once** on the Sales page or the
phone. The old figure is not copied over, because there's no telling whether
it was meant as the team's total or each salesman's default. Check the
salesmen's own goals too: the three showing 100,000 may be the phone's old
team figure.

Until the SQL is run, the web shows no Team target field and both apps
measure against the salesmen's goals added up.

---

## 2026-09-29 — An uploaded price is not shown as a discount

Nothing new to run in Supabase (it needs RUN-ME-31 from the entry below). The
web needs a deploy and the phone a new build.

An order uploaded or scanned with a price on it lower than the catalogue
price now shows that price with no Disc %. 4.00 on the paper reads Price 4.00,
Disc % —, not 4.50 and 11.11%. The same goes for a customer's old price and
for an article added to an order afterwards. A discount shows only where a
manager gives one. Orders uploaded before today are left as they were.

---

## 2026-09-29 — An order line's price and discount are kept apart

**Run in Supabase:** `scratchpad/RUN-ME-31-price-and-discount-apart.sql`.
It should end with three rows saying OK. The web needs a deploy and the phone a
new build. Until the SQL is run, both apps work exactly as before.

On an order, a manager's Price column now shows the price before the line's
discount, and Disc % sits beside it. Take 10% off a 10.00 article: Price
still reads 10.00, Disc % reads 10%, and the line charges 9.00. Change the
price to 12.00 and the 10% stays: the line charges 10.80. Totals, invoices
and statements still add up what each line charges, so no figure on an
existing order moves.

The web invoice PDF and Excel print the same Price and Discount. The phone's
order editor works the same way; its PDF and Excel print what each line
charges, as they always have.

---

## 2026-09-27 — Approving keeps the packed quantities

Nothing to run in Supabase. The web needs a deploy and the phone a new build.

Approving no longer cuts an order down to what is on the shelf. The invoice
keeps what was packed. If the shelf count is lower, you are shown which
lines are short and asked "Approve anyway?"; yes approves the full order and
those shelves go to zero. Only a manager's own edit changes a quantity after
packing.

Invoice 4480, which the old rule had cut, has been put back to its packed
quantities; its total is now AED 8,311.28.

Each line of an order now has a Picked tick while it is being picked, on the
web as well as the phone.

---

## 2026-09-27 — Approving works again, and there is no delivery step

Nothing to run in Supabase. The web needs a deploy and the phone a new build.

**Approving.** On the web, no manager or admin could approve an order. They
got "You don't have permission to do that." The approve step asked the
database for the order lines' cost price, which staff logins are not allowed
to see, so the database refused the whole request. It no longer asks. The
failed attempts changed nothing: no stock moved and no invoice number was
used. The phone was not affected.

**No more delivery.** Approved is now the last stage of an order. Gone, on
the web and the phone: the Delivery tab and screen, "Send for delivery",
"Confirm delivered", delivery proof photos, and the Settings switch that
turned delivery on and off.

What that changes:
- Every sales figure (dashboard, sales, aging, statements, product history)
  counts an order from the moment it is approved. The Settings choice
  "Reports count an order from…" is gone, because approved is the only
  stage left. If it was set to "When delivered", approved orders that were
  never marked delivered now count too.
- Invoices, the bulk invoice download and customer statements list approved
  orders. Before, they listed only delivered ones.
- Orders: the warehouse stages are Waiting / Picking / Packed. Approved
  orders move out of the working list into the "Approved" list (it used to
  be called "Delivered").
- Old orders marked delivering or delivered are left as they are in the
  database, and are shown and counted as Approved.
- Delivery photos already in Google Drive stay there. The app no longer
  shows them.

---

## 2026-09-26 — Order discounts, and how order lines are sorted

Nothing to run in Supabase. The web needs a deploy and the phone a new build.

**Order discount.** On a new order, the manager's order % now applies to
every product, including ones added after it was set, and it comes off on
top of a price the manager typed. On an order already written, "Discount
every line" takes a % off every line's current price in one go. It is an
action, so applying 10% twice takes 10% off twice. The AED "Order discount"
is still there as before.

**Line order.** Lines are sorted by article number by default, and unpicked
lines are always at the end: on the order page, while picking, and on the
invoice PDF and Excel. The web order page has a sort control (Article no. /
Rack / As arranged); the move up/down arrows now show only under "As
arranged". The phone's picking screen now starts on article number instead
of rack.

The "Sheet View" tab in the web's Settings and the phone's "Separate picked /
unpicked items" switch are gone, as you asked: unpicked lines are always at
the end now, which is what they did.

---

## 2026-09-26 — Run RUN-ME-29: managers could not change orders

Run `scratchpad/RUN-ME-29-admin-check-that-parses.sql` in Supabase →
SQL Editor. It should end with one row showing **0**.

Until you run it, a manager cannot remove a line, change a quantity or
price, add an article, pick/unpick, rearrange or discount an order: on the
web or the phone. The database refused all of these with an error about
"admin", which the screen showed as "Couldn't remove that line". Setting an
order's billing date by hand, and an admin changing which actions need
approval, were broken the same way and are fixed by the same file. No app
update is needed.

---

Two jobs, in order: the iOS app was made to agree with the web app, then the
web app was compared against the Sheets version you are still running and
the gaps were filled.

**Before anything else:** run
`scratchpad/RUN-ME-7-ios-parity.sql` in Supabase → SQL Editor. Several of
the fixes below only come fully to life once it has been run, and one
thing (cost prices on the phone) stays hidden until it is.

---

## 1. Why the iOS app was not working

The product list was empty on every phone, for every role. Confirmed
against your live database with a real signed-in manager session:

| Request | Result |
|---|---|
| The query the app was making (it named `cost`) | **403, permission denied** |
| The same query without `cost` | 200, products returned |

Staff are no longer granted the `cost` column — that was the deliberate
cost-price lockdown. But PostgREST refuses the *entire* request when one
column is off limits, so the phone got nothing back at all. An empty
catalogue then emptied the article picker, the photo browser, stock figures
and every screen built on them.

The app now reads through a `products_safe` view (a manager sees cost,
nobody else does) and falls back to reading products without cost if the
view is missing. That is why it works today and gets cost back after the SQL.

### Other faults found and fixed on the phone

- **Notes went to the wrong people.** The database routes notes by
  recipient; the phone treated them as belonging to their author. A
  manager's reply came back to the salesman as their own text, and the
  warehouse's note to the manager was filed as a note *to* the warehouse.
- **Invoice numbers were issued when an order was created**, so a cancelled
  or rejected order burned a number and left a hole in the series. Numbers
  are now issued at approval, by the database, gaplessly.
- **"Accept" wrote the wrong status**, so an order a manager accepted on
  their phone never appeared in the warehouse's Waiting queue on the web.
- **Granting an edit request did not put the stock back**, so re-approving
  deducted the whole order a second time.
- **Order lines were deleted and re-inserted on every save**, throwing away
  the cost snapshot (gross profit for that order became unrecoverable) and
  breaking a concurrent picker's ticks.
- **Payments never recorded which invoice they paid.** Only the per-invoice
  allocation counts, so money collected on a phone left every invoice fully
  outstanding on the web. It now allocates oldest-first, like the web.
- **Receivables were computed differently** — unbilled orders counted as
  debt, returns were ignored, age ran from the wrong date. It now uses the
  same rules as the web, in one shared file.
- **Customer change requests went to a table that does not exist**, so a
  salesman's request silently went nowhere. They now go to the same table
  the web app's inbox reads.
- **Creating a staff login required public sign-up to be on** (anyone with
  the app's public key could make an account) and signed the manager out.
  It now calls the web app's admin route with the manager's own token.
- **Silent failures**: a refused payment, a refused stock correction and a
  refused goods return all reported success. They now say what happened.
- Delivery-stage on/off is now one setting for the business, not a
  per-phone switch. Accent colours match the web's palette. Proof photos
  are named the way the web app searches for them.

---

## 2. Brought over from the Sheets app

| Feature | Where it is now |
|---|---|
| **Read a written order with the camera** | New order → camera button beside the barcode and photo pickers |
| **Read a supplier invoice into products** | Products → **Scan invoice** (manager) |
| **Import a day's orders from a spreadsheet** | Orders → **Import orders** (manager), with a sample file |
| **Find orders sent twice** | Settings → Data → *Orders sent twice* |
| **Sort the order list** | Orders → the dropdown beside search (7 orderings) |
| **Price from a target GP%** | Order detail → click the GP figure on a line |
| **Set the order subtotal** | Order detail → click the subtotal |
| **Correct a shelf count while picking** | Order detail → **SOH** column |
| **Team news** | The bell → **Post news** (manager) |
| **Order notifications** | Automatic on every handover — accepted, rejected, picking, packed, approved, out for delivery, delivered |
| **One screen failing no longer blanks the app** | Everywhere |

### Deliberately not brought over

- **Merging one invoice split across rows.** That was a spreadsheet
  write-race. Orders here are rows with their own key and invoice numbers
  carry a uniqueness rule, so it cannot happen.
- **`/api/diag`.** It reported credential diagnostics to anyone, signed in
  or not. Its own comment called it temporary.
- **Draft trash with 30-day restore.** Drafts here live in the database
  rather than in one browser, so clearing a browser no longer loses them.

### Not done, and worth a decision

- Dragging order lines into a custom order. The outcomes it was used for —
  picked items first, sorting by rack or article — are already settings.
- Editing an order's date, and a per-order VAT number that differs from the
  customer's.
- A "best day this month" figure on the reports page.

---

## 3. Two things to look at that I did not change

- **A Google service-account private key is committed inside the iOS app**
  (`familist-497101-12cb1f36bc3a.json`) and ships inside the installed app,
  where it can be extracted. It grants Drive access. A live Gemini API key
  is in `Config.xcconfig` too. Both should be rotated, and the Drive work
  moved behind the server. Rotating keys is your call, so I left them.
- **`WEB_APP_URL` in `Config.xcconfig` is empty.** Creating staff logins and
  changing someone else's password from a phone need it. Everything else on
  the phone works without it; those two actions explain themselves until it
  is set.

---

## 4. Checks that were run

- iOS app compiles clean (`BUILD SUCCEEDED`).
- Web app: types clean, production build clean, 53 pages generated.
- Verified in a browser against your live database: the order sort, the
  Import orders button, the Scan invoice button, and the duplicate check
  (which ran and correctly reported none).
- The product-permission finding above was measured, not assumed.

---

# Round two — 4 September

**Run `scratchpad/RUN-ME-8-stock-floor-and-salesman-expenses.sql`** in
Supabase → SQL Editor. It does two things nothing else can: it puts the four
already-negative stock figures back to zero and stops them ever going
negative again, and it adds the column that lets an expense name a salesman.
Until it is run, the app tells you so instead of failing oddly.

## 1. Stock never goes below zero

Four articles were already negative when I looked: HBG274 at −1, HBG275 at
−12, BG112 at −9, BG108 at −5. Each one came from approving an order for more
than the system believed was on the shelf.

Now: the web app, the phone, imports and manual corrections all stop at zero,
and a database trigger enforces it underneath them, so no future screen can
get it wrong. The SQL sets the four existing ones to zero.

One honest consequence: if an order for five is approved against a count of
two, two come off. If you then grant an edit on that order, five go back on —
nothing records how much actually came off. The count was already wrong in
that case; the warehouse can correct it from the picking screen.

## 2. Expenses can name a salesman

The Salesman tab was filtering on who *typed the expense in*. Logging is
manager-only, so that was always the manager, and the tab was always empty.

An expense now carries the salesman it belongs to, chosen when you log or
edit it — on the web and on the phone. Left blank for anything that belongs
to the business, like rent. The Salesman tab shows what is attributed, with a
picker for one person or all of them, and the spreadsheet import takes a
SALESMAN column matched against staff names.

## 3. The salesman panel on Sales follows its date picker

Picking "Year to date" redrew the graph and left every figure beside it on
this month. Ajnaz read AED 3,601.07 over 2 orders whichever range you chose.

Now the sale total, the orders list, the count, % to goal and amount left all
follow the range. Year to date for Ajnaz reads AED 309,706.01 over 60 orders
— checked against the database directly, it is exactly right. Over a window
longer than a month the goal scales with it and is labelled "Goal (period)";
a month or less keeps the monthly goal, as before.

Two smaller things fixed in passing: every window used to stop four hours
short of the end of the last day (a UTC/local mix-up), so today's orders were
missing from the orders list and the GP%; and one query moved the date range
underneath the others running beside it.

## 4. Whoever bills is linked to a person

Three orders on your database are billed by the manager, not a salesman.
They counted towards the company's total sale but appeared under nobody's
name on the Sales page, so the page did not add up.

- The leaderboard now names everyone who billed. A salesman still always
  appears, at zero if that is the truth; anyone else appears once they have
  billed, with their role beside their name. The team's goal is still the
  salesmen's goals added up, so it has not moved.
- An order can no longer be saved without a salesman — the server refuses it,
  and the picker keeps the order's current salesman on the list even if they
  have left the roster, so saving cannot quietly reassign the sale.
- **On the phone, no order was showing a salesman at all.** The users query
  asked for four columns while the app needs five, so the whole list failed to
  decode and every order lost the name behind it — which is also what emptied
  the phone's leaderboard. Measured against your live database, then fixed.

## Checks run

- Web: types clean, production build clean.
- iOS: `** BUILD SUCCEEDED **`.
- Verified in the browser on your live data: the Sales page, the drill-down
  at 30 days and at Year to date, and the Expense page's new picker.
- The year-to-date figure was recomputed independently from the database and
  matches to the fill (AED 309,706.01, 60 orders).
- Not verified in the browser: the message shown when you save an expense
  against a salesman *before* running RUN-ME-8 — the preview browser stopped
  responding at that point. The behaviour is one line of code and the
  underlying error was measured directly; nothing is written either way.

---

# Round three — 4 September

**Run `scratchpad/RUN-ME-9-overdue-at-90-days.sql`.** Read section 2 of it
before you do — it clears something on 527 orders, and I have explained why
below.

## 1. Why the app was quitting

It is not the current app. All four crash reports on this Mac are the same
fault, and it is in `GoogleSheetsManager` — the old Google Sheets code. That
file does not exist in this project any more; it was left behind in versions
1 to 4. The app installed on your simulator was **built on 5 July**, before
the move to Supabase, and it dies when a spreadsheet row comes back with
fewer columns than it expects.

The current app is now installed over it and running — I launched it and it
sat there quite happily. If it quits again, it will be a different fault and
worth a new report.

I also went through the current source for the same class of mistake: nothing
that can trap. No `try!`, no `fatalError` that anything reaches, and every
force-unwrap left is a fixed URL or a date calculation that cannot fail.

## 2. The login page asks who you are

"I AM A — Salesman · Manager · Warehouse", as the Sheets app had it, on the
web and on the phone. It is a gate, not a label: sign in with a warehouse
account after picking Manager and it says *That account is registered as
Warehouse* and does not let you in. Admin can use any of the three. The
device remembers which one you last used, so the warehouse iPad opens on
Warehouse every morning.

## 3. What Remaining and Overdue actually count

They were wrong, in three separate ways.

**They were measured at 30 days, not 90.** The company setting and every
single customer still said 30 — the old default — so everything older than a
month was called overdue. That is the AED 1,096,342.57 you were looking at.

**The Payments page had its own copy of the sum**, which ignored due-date
extensions completely, while the Customers page and the statements read them.
Three screens, three answers. Payments now uses the same aging as everything
else: confirmed payments off, approved returns off, extensions respected.

**Approving an extension request did nothing.** It set the request to
"approved" and stopped there — it never moved the order's due date, so the
invoice stayed overdue and the salesman was still chased for it. Now it moves
the date, on the web and on the phone.

So, from now on:

- **Collected** — confirmed payments this month.
- **Remaining** — what is still owed and still inside its terms: younger than
  90 days, plus anything genuinely extended.
- **Overdue** — what is owed past 90 days and has not been extended.

A customer can still be given their own terms; 90 is the default behind them.

### The one thing you need to decide

527 of your 535 billed orders carry an "extended due date", and they carry the
*same* one — 526 say 2026-09-03, one says 2026-08-19 — with no approved
extension request behind any of them. That is a mass write, not 527
decisions.

It matters because aging counts from the extension. With those in place, an
invoice from November last year reads as one day old, and almost nothing is
overdue anywhere. Section 2 of RUN-ME-9 clears exactly those two dates and
nothing else. Anything you extend from today on is untouched.

Measured on your live data, here is what the Payments page reads:

| | Remaining | Overdue |
|---|---|---|
| Before (30 days) | 131,669.55 | 1,096,342.57 |
| After (90 days, blanket extensions cleared) | **493,600.70** | **734,411.42** |
| If the blanket extensions are left in place | 1,228,012.12 | 0.00 |

## Checks run

- iOS: `** BUILD SUCCEEDED **`, installed on the simulator, launched, and
  still running — no new crash report. The role picker was tapped through.
- Web: types clean, production build clean.
- The Payments figures above were computed directly against your database, not
  read off a screen.
- Not verified in the browser: the web login's role gate and the new Payments
  header. The preview browser stopped responding in this session; the logic is
  the same on both apps and the phone's half was exercised.

---

# Round four — the iOS screens

Every query the phone makes was checked against your live database, one at a
time, the same way the empty product list was found. **One was broken:** the
Settings → backup export asked `expenses` for a `created_at` column that does
not exist, so the whole request failed and every backup came out with no
expenses in it at all. It reads `updated_at` now.

Everything else — 60-odd queries across every screen — is valid.

Also fixed while going through them:

- **A monthly goal that the database refused looked saved.** Setting a
  salesman's goal or the team goal wrote to Supabase and threw the result
  away. If the write was refused the new figure sat on screen looking
  accepted and came back to the old one on the next device. It now says so,
  on both the Reports screen and the dashboard's goal editor.
- The phone's Collected / Remaining / Overdue already read from the same
  shared aging as the web, so once RUN-ME-10 is in, the two agree without
  further change.

Checked and found sound: no `try!`, no reachable `fatalError`, every
force-unwrap is a fixed URL or date arithmetic that cannot fail, every screen
in all three roles routes to a real view (no "coming soon" left except a
Planning fallback for iOS 16 and older), and nothing decodes a column that
can be null into a field that cannot be.

**What I could not check.** I do not type passwords, so I cannot sign in and
walk the screens myself — everything above is the app examined from the
outside plus the login screen, which I did drive. The simulator panel is open
in front of you: sign in on it and say so, and I will go through every screen
in that role, one by one, and report what is wrong with each.

---

# Round five — the dates again, and a data audit

## 1. RUN-ME-10 did not take

Your orders still carry the exact two timestamps it was meant to clear, so a
statement in it errored and the whole transaction rolled back. The likeliest
culprit is the line that stands the trigger aside.

**Run `scratchpad/RUN-ME-11-restore-order-dates-take-2.sql`.** It does the
same work as one statement, prints how many rows it fixed, and if it still
cannot move the trigger it stops with a message beginning "STOP —". Send me
that line and I will write a version that does not need it. Paste the whole
file and run it without selecting anything.

## 2. The dashboard is not showing year-to-date

It is showing month to date — the tile says so and the query behind it is
month to date. Every order simply *is* dated this month at the moment: all
535 of them carry this morning's timestamp, which is the same fault as
above. That is also why every order looks like it came from one date and why
the total is the whole 1.2 million. Once RUN-ME-11 is in, September will show
September.

The one widget that is deliberately a year view is "Sale · year comparison",
and it is meant to be. Remove it from Arrange if you would rather not see it.

## 3. Is the data correct? — what I found

Checked across all 535 orders, 356 customers, 1,000 products and 22 payments.

**Sound:** no duplicate invoice numbers, no billed order missing one, no
duplicate customer codes or SKUs, no invoice paid more than it is worth, no
payment allocated to more than it is worth, no negative stock, and every
order line that exists adds up to its stored subtotal.

**Wrong, and fixed by RUN-ME-11:**

- Nine invoices (4031, 3748, 3749, 3810, 3811, 3865, 3866, 4100, 4101) carry
  a VAT amount of zero while their total is the subtotal plus five percent.
  The VAT was charged and never written down, so the tax line on those
  documents reads nil. It is corrected inside the same block, so the fix does
  not re-date them.

**Wrong, and yours to decide:**

- **532 of the 535 billed orders have no line items at all.** The imported
  history carries totals only. That is why Total GP reads AED 0.00, why the
  salesman panel says "0 items", and why an invoice PDF for an old order has
  nothing on it. Nothing can recover those lines but the original
  spreadsheets.
- **A confirmed payment of AED 2,200 from 21 August is not applied to any
  invoice.** That customer's balance is 2,200 higher than it should be.
  Open the payment and allocate it.
- **Two products have no price**: HS-14, and GLT4143 (BRACELET). They will
  bill at zero.
- **Fourteen products are priced below cost** — TPD101 to TPD112 at 2.50
  against a cost of 2.55, HT375 at 2.50 against 2.98, and HT209 at 2.50
  against 3.16.
- Twenty-four orders have no VAT at all and a total equal to the subtotal.
  That looks deliberate (zero-rated), so they were left alone — worth a
  glance.

## 4. Goals are set from the Sales page now

On the web, each row of the Goal leaderboard carries a "Monthly goal" field
for a manager. Blank means the company default. It asks the database for the
changed row back, so a refused save says so instead of pretending.

On the phone the editor already existed — tap a salesman on the Sales tab —
but it was shown to everyone, including a salesman opening their own card,
where the database refused the write and the figure moved on screen and
nowhere else. It is manager-only now, and a refusal is shown.

---

# Round six — deleting an order

**Run `scratchpad/RUN-ME-12-order-trash.sql`** first. It only adds three
columns; it does not touch a single existing row, so nothing gets re-dated.

An order can now be deleted, on the web and on the phone, and deleting it
does the three things that have to happen together:

- **The stock goes back on the shelf** — every line it took off at approval.
- **Any payment applied to it is released** — the money stays recorded
  against the customer as unapplied credit, instead of vanishing with the
  invoice. Without this a customer ends up owing money against an invoice
  that no longer exists.
- **It leaves every total** — sales, gross profit, statements, receivables,
  aging. Nothing counts it any more.

It is not thrown away. It goes to **Trash, in Orders** — the web has a Trash
section at the bottom of the orders list, the phone a trash icon in the
Orders toolbar. From there a manager can:

- **Restore** it to the stage it was deleted from. The stock comes off again
  if that stage had deducted it. Payments are deliberately *not* re-applied:
  they were released when it was deleted and may sit against another invoice
  by now.
- **Delete for good** — lines, history and row. That is the deliberate second
  step for something that should never have been an invoice; a tax series
  should not have holes, which is why the first step keeps the number.

Who can do it: a manager, any order. A salesman, their own — but only while
it is still a draft or pending, because after that it has been through
somebody else's hands. The warehouse does not see the bin.

If RUN-ME-12 has not been run, nothing changes: the lists behave exactly as
before, the Trash is empty, and pressing Delete says which file to run.

## Checks run

- Web: types clean, production build clean.
- iOS: `** BUILD SUCCEEDED **`, installed, launched, no new crash report.

---

# Round seven — the full test pass

I tested both apps against your live Supabase, not against a copy.

## How it was tested

- **Every query the web app makes was actually run.** `lib/queries/*` was
  loaded into Node against the live database and each exported function
  called: 43 of 43 returned. The two that go through server routes
  (`/api/products`, `/api/expenses`) were exercised separately.
- **Every column named in either codebase was checked** against the
  database's own description of itself. Web: nothing unknown. iOS: nothing
  unknown.
- **Every API route was checked for an auth guard.** 44 routes; the only two
  without one are the pre-login username lookup and logout, both correctly so.
- **The web login page was opened**, and an unauthenticated visit to /orders
  was correctly bounced to it.
- **The phone was built, installed, launched** and left running: no crash,
  and it remembered the role picked last time.

## What is working

| | |
|---|---|
| Report stage | approved · delivering · delivered (from `app_settings`) |
| Overdue threshold | 90 days (from `app_settings`) |
| VAT rate | 5% (from `app_settings` / zones) |
| Monthly goal | 100,000 default (from `app_settings`) |
| Orders | 535, none deleted, paging and counts fine |
| Leaderboard | Sajjad 3,869 · Ajnaz 3,601 · Saleem 329 · others nil |
| Sales month to date | AED 7,799.07 |
| Payments | **collected 31,791.61 · remaining 493,600.70 · overdue 734,411.42** |
| Receivables | 533 open invoices across 144 customers |
| Customers / products | 356 / 1,000 — a manager sees cost on all 1,000, nobody else sees any |

The dates are back where they belong and the VAT lines are fixed: no invoice
now disagrees with its own total (nine did this morning).

## What is wrong — and it is serious

**Anyone holding the app's public key can read parts of your database
without logging in at all.** That key is embedded in the web app and the
phone app, so it is public by definition. Tested with nothing but the key:

| Table | What comes back |
|---|---|
| `purchases` | **china_cost, landing_cost, total_cost** |
| `products_safe` | the whole catalogue |
| `order_items_safe` | every order line and its price |
| `payment_orders` | who paid what against which invoice |
| `grv_returns`, `grv_items` | customer returns and their value |
| `order_status_log` | order activity |
| `zones` | VAT configuration |

An anonymous **INSERT into `zones` also succeeded** — a stranger could add
rows. (I made one during the test and deleted it again; `zones` is back to
just "Default".)

Everything else — orders, customers, products, payments, users, expenses,
app_settings — correctly returned nothing.

Two causes. The anonymous role still holds grants on the data API even though
nothing in either app uses it before signing in; and `products_safe` and
`order_items_safe` are views, which run as their owner and so hand out rows
the tables underneath them would refuse. The second one is my own doing —
RUN-ME-7 created `products_safe` without `security_invoker`.

**Run `scratchpad/RUN-ME-13-close-the-public-door.sql`.** It takes the
anonymous role's access away entirely, makes both views obey the reader's own
permissions, and puts row security on the seven tables that had none —
including making `purchases` manager-only like every other cost figure.

It grants nothing new, so it cannot open anything. It can only close things,
which means the one thing to watch for is a screen that goes empty: after
running it, open Products, Orders, Payments and Reports once while signed in.
If anything is blank that should not be, tell me which screen and the one-line
undo is in the file.

## Still open from earlier, unchanged

- 532 of 535 billed orders have no line items — the imported history is
  totals only, so GP reads nil and old invoice PDFs are empty.
- A confirmed payment of AED 2,200 from 21 August is applied to no invoice.
- Two products have no price (HS-14, GLT4143); fourteen are priced below cost.
- The Google service-account key and the Gemini key committed in the iOS
  project still want rotating.

---

# Round eight — one list, and how to deploy

## The public door is shut

Re-tested with nothing but the app's public key: every table now answers
401, and the anonymous insert is refused. Nothing readable, nothing
writable, without signing in.

## Customer detail shows the statement only

The Orders list beside it was the same money in different words. It is gone
on both apps. The statement rows carry the selection now — tap the invoices,
then Collect, and the payment opens with exactly those invoices on it. Select
all and the sort toggle moved across with it.

What went with it: the per-order GP% column, on both apps — and, on the
phone only, the collapsible "paid orders" drawer, which on the web sits
outside that block and is still there. Say the word if you want the drawer
back on the phone, or gone from the web, and the two will match again.

Removing the column also removed a heavy query nobody could see the result
of: opening a customer used to pull up to 200 orders and every line of every
one of them, to work out percentages for a list that no longer exists. It now
reads one order, to name the salesman in the header.

## Pushing to GitHub and deploying

Everything is committed on `main` as "Statement is the one list, and the
door is closed". Open GitHub Desktop, press **Push origin**, and Vercel will
build it.

**Before the first deploy**, set these in Vercel → Settings → Environment
Variables, copying each value from your local `.env.local`:

| Name | Needed for |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | everything |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | everything |
| `SUPABASE_SERVICE_ROLE_KEY` | user management, imports, exports |
| `GOOGLE_CREDENTIALS_BASE64` | photo and PDF uploads to Drive |
| `APPLE_MAPS_TEAM_ID`, `APPLE_MAPS_KEY_ID`, `APPLE_MAPS_PRIVATE_KEY_BASE64` | the Planning map |
| `GEMINI_API_KEY` | camera scanning (optional) |

`.env.local` itself is not in the repository and must not be — the service
key in it can impersonate anyone.

Once it is live, put the address into `WEB_APP_URL` in the iOS
`Config.xcconfig`, which is what lets a manager create staff logins from a
phone.

## Making an admin account

`scratchpad/RUN-ME-14-make-an-admin.sql` has it in two steps: create the
login in the Supabase dashboard (Authentication → Users → Add user, with
**Auto Confirm User** on, address `username@fgtbilling.internal`), then run
the file to give it a name and the admin role. The address is not a real
mailbox — the app builds it from the username, which is what people actually
type to sign in.

---

# Round: the pre-ship check (5 Sep 2026)

Everything below was measured against your live Supabase, signed in as a
real manager, a real salesman and a real warehouse account in turn.

## What was checked, and what it said

| Check | Result |
|---|---|
| `products_safe` / `order_items_safe` (the views RUN-ME-13 broke) | **Fixed.** 200 for all three roles |
| Cost prices | Manager and admin see them; salesman and warehouse get null, on products *and* order lines |
| Every query the app makes, run for real, per role | **41 of 41 pass**, manager, salesman and warehouse alike |
| Every page, fetched signed-in, per role | All render; role gates hold (salesman has no Reports or Expense, warehouse has no Sales, Reports, Expense or Planning, and gets Picking) |
| Production build | Clean. No errors, no warnings |
| TypeScript across the whole project | Clean |
| iOS build | Succeeds |
| Invoice numbers | 535 orders, 535 numbers, **no duplicates**; the gapless numbering function is installed and refuses a bad order id without burning a number |
| VAT arithmetic | `subtotal + vat = total` on all 535 orders. No nulls |
| Payments split | Remaining **488,976.50** (≤90 days), Overdue **739,035.62** (>90 days) — exactly the rule you set |

## Speed

Every screen now paints from data in well under a second:

| Screen | Time to first paint |
|---|---|
| Dashboard | 409 ms |
| Sales | 162 ms |
| Orders (first 50) | 187 ms |
| Payments (first 50) | 172 ms |
| Customers (the list) | 121 ms |

The two genuinely heavy figures — the Collected/Remaining/Overdue tile and
the customer ledger walk — arrive a moment later on their own, so nothing
waits on them.

## Two bugs found and fixed

**"Orders this month" said 0 next to AED 7,799.07 of sales.** The count was
made by asking how many orders were *first written* this month, across every
status. The money beside it was made by adding up *delivered* orders by their
*billing* date. Six orders were billed in September and none were drafted in
it, so the two numbers had nothing to do with each other. They are now
literally the same rows counted and added, on the Dashboard, on Sales, and on
the Orders header. The count also became free, since those rows are already
in hand.

**An order could be created already delivered.** `/api/orders/create` runs
with full database rights and only declared in a type annotation that a new
order is a draft or pending — nothing enforced it when the request actually
arrived. A caller posting `status: "delivered"` got an order that had skipped
picking, packing and delivery, held no invoice number, and had moved no
stock: a sale in every total and nowhere in the pipeline. Now refused.

**The iPhone home-screen widget disagreed with the app.** It had its own idea
of what counts — every order that wasn't a draft, rejection or cancellation,
dated by when it was written, valued with VAT included — so it always showed
a bigger number than the app it sat next to. It now follows the same rule as
the dashboard. Its draft counter, which had been reading from a list that by
definition contains no drafts and so had always shown zero, was fixed too.

---

# 18 September 2026 — payments, returns, routes, imports, statement, discounts

**One thing for you to run:** `scratchpad/RUN-ME-25-payment-discounts-and-grv-requests.sql`
in Supabase → SQL Editor. Both apps work without it, but until it is run a
return typed while collecting cannot be raised as a request (the app tells
you so), the discount figure is not stored as its own column (it still comes
off the invoices), and a manager cannot edit or remove a return's lines.

Still waiting from before, and the reason `npm run test:tenancy` fails today:
`scratchpad/RUN-ME-24-safe-views-take-two.sql`.

## 1. Collecting a payment

| Before | Now |
|---|---|
| A discount was a sentence in the payment's notes. No invoice came down. On the phone the payment was recorded *smaller* by the discount, so the customer ended up owing more. | Cash **and** discount come off the invoices you ticked, oldest first, then the customer's other invoices. |
| A goods return typed while collecting was also just a sentence. No manager ever saw it. | It is raised as a **GRV request** for that amount, already carrying the customer. It is in Payments → Returns (GRV) and the manager's Inbox. |
| — | The manager opens the request, enters the products that came back, and taps **Save & approve**. Only then does the amount come off the customer's balance. A request can't be approved with no products on it. |
| Editing a payment's amount changed nothing anyone is aged against. | Saving an edit re-applies the amount and discount to the same invoices. Managers and admins can also change the discount and put a confirmed payment back to pending. Admins could not edit payments on the phone at all; they can now. |
| A return could never be corrected. | Managers and admins can change a return's amount, note and products — even after approval (stock moves by the difference) — and remove a pending request. |
| The GRV report listed returns by customer only. | It also lists **Returned products** (approved returns), with a CSV. |

## 2. Route planning

The phone **did** have the page — More → Planning — but it stayed blank until
a city was typed, so it looked missing. It now opens on a recommended route.
On both apps the route puts **payment collection first**: overdue customers,
then anyone who owes anything, then the idle-customer visits — worked out
from what customers really owe after payments, discounts and returns. You can
drag stops, remove one for the day, and the arrangement is remembered on that
device until tomorrow; **Back to recommended** undoes it. A manager picks a
salesman to see that salesman's route.

## 3. Import sample sheets

Every sample now lists every column its import reads, with an example in each
cell; only the starred columns are required. Three real faults were fixed on
the way:

- Re-importing a sheet that left a column out **wiped that column** on
  existing products and customers (a stock sheet reset every price to 0). A
  blank now means "keep what is there".
- The downloaded sample itself would not upload, because of the `*` in its
  headers.
- The customers sample starred District, Address and VAT No as required; they
  never were.

New optional columns: customers — Country, Salesman, Active; products —
Active; orders — PO Number, Note.

## 4. Statement PDF

Same letterhead, title bar, boxes, table and brand strip as the invoice, and
it now runs to as many pages as the account needs. The old one silently
stopped at the bottom of page one while still printing the full closing
balance.

## 5. Per-product discount on an order

Managers and admins get a **Disc %** column on an order's lines (while the
order is a draft or pending, the same window in which prices can be edited).
Typing 10 charges the list price less 10%; the invoice's Discount column
shows it. Salesmen and the warehouse do not see the column, and the server
refuses the request from anyone else.

## 6. The customer's old price — tested

`npm run test:money` now proves the rule with 12 cases (the old price beats
the list price whether the list price has gone up or down, beats the standing
discount, loses to a price written on a scanned or imported document, and a
remembered price of zero is ignored). One fault found and fixed: adding an
article to an order already written ignored the customer's standing discount.

`npm run test:prices` checks the live book, read-only. **What it found
matters:** there are 530 billed orders and not one of them has line items, so
no customer has an old price yet. The history was loaded as invoice totals
only. Old prices will build up from orders approved in the app from now on;
to have them for past invoices, the old invoice *lines* would need importing.

## 7. Second round the same day

**Statements.** The statement you download is now only what the customer still
owes. Beside the **Paid orders** row there is a **Paid statement** button for
the settled invoices. The customer's name is the biggest thing in the Bill To
box, is repeated on later pages, and is in the file name and the Excel tab —
"Statement M&SAVE SUPERMARKET LLC (20417) 18.09.2026".

**Bank.** FAB, exactly as on your sheet. **Please check one thing:** your sheet
says ACCOUNT NO …433**000** but the IBAN on the same sheet contains
…433**001**. The IBAN is valid as written. I printed both as you gave them —
if the account line is a typo, tell me the right number.

**Photos.** Every tile was costing the server five separate network trips, one
after another; the thumbnail change on 12 September added the fifth, which is
why it got slower. The server now keeps thumbnails it has already fetched, so
a photo anyone has seen recently comes back without going to Google at all.
The first person to open a category after a restart still waits for Google
once per photo; everyone after that does not. This helps the phone too — it
uses the same route. I could not time it from here (the app is behind your
login), so please tell me how it feels.

**On the phone.** The real cause of slow photos there was different and
bigger: the app never asked for a small picture. Every tile downloaded the
full-size original and shrank it on the handset. Tiles now ask for a thumbnail
sized to the tile, only six load at once with whatever is on screen going
first, tiles that scroll away stop loading, and a photo already shown in the
grid is not fetched again when you open the article. The phone's customer
sheet also gained the **Paid orders** row (it did not have one) with the
**Paid statement** button on it.

## 8. Salesman-wise statement

Reports → **Salesman Statement**. Pick a salesman and you get every invoice
from orders they took that is not yet paid in full — customer, total,
received, balance, days, and which are overdue — with **PDF** and **Excel**
downloads in the same design as the customer statement. The balances are the
same ones the customer's own statement shows, so the two always agree. On the
phone a salesman can open their own; nobody can open a colleague's except a
manager or admin.

## 9. Approving from the Inbox, and choosing what needs approval

**Run `scratchpad/RUN-ME-26-which-actions-need-approval.sql`** in Supabase →
SQL Editor. Until it is run the new Settings section says it is not available
and everything keeps needing a manager, as now.

**Approve from the Inbox.** Every request under *Needs your attention* — an
order edit request, a goods return, a customer change — has an **Approve**
button on its own row, on the web and on the phone. Tapping the rest of the
row still opens the order or Payments, where Deny and the details are. A
return raised at collection can now be approved before its products are
entered; they can still be entered afterwards from Payments.

**The manager is told.** Raising any of the three now puts a notification in
every manager's and admin's bell. Until today none of them did, except the
order edit request on the web.

**What needs approval (admin only).** Settings → General → *What needs
approval* has three ticks: customer changes, editing an approved order, goods
returns. Unticked, that action happens straight away instead of going to a
manager: a salesman edits customers directly, the warehouse reopens an
approved order itself, a return comes off the balance the moment it is raised.
Only an admin can change these — the database refuses a manager — and the
database, not the screen, is what lets the salesman or warehouse through.

## What I could not check

- Nothing here has been clicked through while signed in: the app is behind a
  login I do not have. Everything was verified by type-check, production
  build, the arithmetic tests, rendered sample PDFs, and by confirming every
  changed route refuses a stranger.
- `npm run test:tenancy` **fails**, on `order_items_safe` only — the same
  failure as before today, fixed by running RUN-ME-24.
- On the phone, the work compiles and its unit tests pass; none of it has been
  tapped through on a device.

---

# 2026-09-21 — Picking on the phone

**The warehouse could not tick lines on the phone — the tick came straight
back off.** The phone's write was being refused by the database, for the same
reason the product list was once empty: after an update the library asks for
every column back, staff are not allowed to read `unit_cost`, and the database
refuses the whole request over that one column. The phone hid the refusal, and
the picking screen's 2-second refresh then showed what the server had — an
un-ticked line. The same fault silently broke removing a line from the picking
screen, saving a stock-capped quantity when approving on the phone, and
emptying an order from the Trash on the phone.

All four now ask for nothing back. If the database ever does refuse a tick,
the picking screen now says "Could not save the pick" with the reason instead
of quietly undoing it.

**What you need to do:** nothing in Supabase. Rebuild the phone app and
install it on the warehouse handsets. The web app was not affected — it picks
through its own server route.

**What I could not check:** I cannot sign in as a warehouse user, so this was
confirmed from the code and the library's source, not by ticking a line on a
handset.

# 2026-09-21 — Recently deleted

Orders → **Trash** is now called **Recently deleted**, on the web and the
phone. For a manager or admin it lists rejected orders as well as deleted
ones. **Restore** on a deleted order works as before; on a rejected order it
puts the order back in Pending, exactly as Resubmit does. The Rejected section
the salesman uses is unchanged. Nothing to run in Supabase.

# 2026-09-21 — Removing a product after the order is accepted

A manager or the warehouse can now remove a line from an order that is
Waiting, Picking or Packed — the bin icon on the order's lines on the web,
"Remove from order" (press and hold a line) on the phone's picking screen.
The totals are recalculated and the order shows Edited. Once an order is
approved the stock has moved, so it still goes through Request edit.

On the phone that menu item used to appear at every stage but never worked;
it now works, and only appears at those three stages. Nothing to run in
Supabase.

# 2026-09-21 — Adding a product after the order is accepted

The same people at the same stages as removing one: a manager or the
warehouse, while the order is Waiting, Picking or Packed. On the web it is
"Add article" under the order's lines; on the phone it is the Add article
button on the picking screen, which now appears only at those stages. If the
article is already on the order its quantity goes up instead, and on the web
a line that was already ticked is un-ticked so the new quantity gets picked.
Nothing to run in Supabase.

# 2026-09-21 — No discount unless a manager gives one

**Where the unwanted discounts came from.** Two places. When a manager gave a
whole-order discount, the app saved it against the customer and took it off
every later order for them, whoever wrote it. And on the web a salesman could
type a lower price on their own draft or pending order; anything under list
price prints on the invoice as a Discount.

**Now:** a new line charges the customer's old price if they have one, else
the list price. A discount exists only where a manager or admin gives one —
Disc % on a product, or the order discount on that order, which is no longer
remembered for the customer's next order. Only a manager or admin can change
a price; a salesman sees it as text, and the server ignores any price a
salesman's browser sends and works it out itself.

Nothing to run in Supabase. No customer had a saved discount, so no existing
price changed. Orders already written keep the prices they have.

# 2026-09-21 — The billing date, and a fault found in the live data

**Run `scratchpad/RUN-ME-27-billing-date.sql`** in Supabase → SQL Editor, with
the role selector on `postgres`. It is safe to run more than once.

**Why it matters today, not just for the new feature.** On 19 September at
19:56 UAE time something updated 537 of your 558 orders in one go. The
database stamps "today" on any order that is touched, and the app reads that
stamp as the billing date — so right now every order you have is dated
September 2026. **Sales this month is showing every sale on record, and aging
is treating every invoice as a few days old, so nothing shows as overdue.** I
could not find what did it; nothing in the app or its SQL files updates orders
in bulk. RUN-ME-27 puts those 537 orders back to their real invoice dates
first, and tells you how many it fixed (expect 537).

**What it adds.** A proper billing date on each order. It moves when an
order's status changes and no longer when somebody edits a note, a PO number
or a line — which is what keeps causing this. A manager or admin can change
it: open the order → Edit details → **Billing date**. A date set by hand stays
put. Sales, the dashboard, reports, aging, statements, the Invoices page and
the invoice itself all follow it. Until you run the file the field is shown
greyed out and everything works as before.

**Not changed:** the Date column on the Orders list still shows when the order
was written. Say if you want it to show the billing date instead.

# 2026-09-21 — Selecting several orders

Manager and admin: Orders → **Select** (beside the sort menu). Tap orders to
tick them, then **Delete** — they go to Recently deleted, each exactly as if
deleted on its own (stock back, payments released), and can be restored from
there. **Done** leaves select mode. Delete is the only bulk action.

# 2026-09-21 — The same things on the phone

- **Billing date:** manager and admin, in the order editor's customer card,
  once RUN-ME-27 has been run (hidden until then). Reports, aging and the
  statement follow it.
- **Selecting several orders:** Orders → All Orders → **Select**, tick, then
  **Delete**. Same rules as the web.
- **Invoices from the phone** now print the billing date as the invoice date,
  and a due date of that plus the customer's overdue days. Before, both
  lines showed the day the order was written — so the due date was always the
  invoice date. The web's invoice already worked this way.
- Adding more of an article whose line is already ticked now takes the tick
  off, as on the web.

**What I could not check on the phone:** none of it has been tapped through —
the app is behind a login. It builds, and the export, analytics and price
tests pass.

# 2026-09-22 — Orders list shows the billing date

The Date column on Orders (web and phone, All Orders) now shows the billing
date, and Newest/Oldest sort by it. Until RUN-ME-27 has taken effect that date
is the same wrong September date sales and aging show; running the file fixes
all of them together.

**RUN-ME-27 did not take.** Checked against the database on 22 September:
there is no billing-date column and the 537 re-dated orders are unchanged.
RUN-ME-26 has not taken either. Paste each file again, with the role selector
set to `postgres`, and send me whatever the editor prints in red.

# 2026-09-23 — Sales showing AED 1.2m this month

The 537 imported invoices were re-dated to today again (17:47 UTC), so
"this month" on Sales and the Dashboard is every sale ever made. Nothing in
the app did it. `scratchpad/RUN-ME-27-billing-date.sql` has been updated to
repair this re-stamp (and any future one) — **run it now**, role selector
set to `postgres`, and send back what it prints. After it runs, re-stamps
can no longer move a sale.

# 2026-09-26 — Excel order import dropping items

- **Orders → Import** now sees every product. It was only reading the first
  1,000 of your 1,624, so roughly 600 item codes came back as "unknown" and
  were left off the imported orders. Re-import any sheet that lost lines
  (the duplicate check will skip orders that already came in whole).
- **Product search** now finds codes with brackets, e.g. `GBA (white glove)`,
  `T10 (2PCS)`, `XB-8131(2PC) -- T20`. Typing the full code used to find nothing.

Nothing to run in Supabase. Web only; the phone was not affected.

# 2026-09-26 — Where the Supabase files stand

Checked against the live database on 26 September, not from memory.

**Applied and working:**

- **RUN-ME-25** — payment discounts and goods returns at collection.
  `payments.discount_amount` and the three columns on `grv_returns` are
  there. Until this ran, a discount taken at collection was quietly recorded
  as zero, because the app asks without the column when it is missing rather
  than failing.
- **RUN-ME-26** — which actions wait for a manager.
- **RUN-ME-27** — the billing date, and the repair of the re-stamps.
- **RUN-ME-28** — a manager changing an order at any stage, and
  `orders.line_order` for the order the lines are listed in.

**RUN-ME-24 — applied, and my check was wrong about it.**

`npm run test:tenancy` now passes: 25 tables refuse an anonymous read, and
nothing is writable.

The check had been reporting `order_items_safe` as a problem, and that was a
fault in the check, not in the database. It read the Postgres code 55000,
"cannot insert into view", as proof that the write privilege was still there.
It is not: Postgres raises that while rewriting the statement, which happens
before it looks at anybody's privileges. Settled by asking with the
service-role key, which holds every privilege there is — it got the same 55000.
A view with no INSTEAD OF trigger takes no write from anyone, and that is a
pass, not a failure. The check now says so.

Nothing was ever exposed by this. The privilege is gone, confirmed by the
`has_table_privilege` rows RUN-ME-24 prints at the end, and the view could
not have been written through in any case.

# 2026-10-03 — New articles need a cost price

- **Managers** can no longer add an article without a cost price — from Add
  product, an Excel import, or Scan invoice. An import still brings in
  everything else and tells you which new SKUs were left out.
- **Admins** get a warning instead, and can still go ahead.
- **A cost can't be cleared.** If an article has a cost, a manager can't set
  it back to empty or 0 — in the editor, the Settings → Data grid, or by
  importing a 0 (the old cost is kept and the message says so). Admins are
  warned instead. Articles that have no cost yet can still be edited.
- **Settings → Data → Articles → Add row** now asks for the cost first.

**Run `scratchpad/RUN-ME-33-articles-need-a-cost.sql`** in Supabase → SQL
Editor (role selector: `postgres`). It holds the same two lines for the
phone, which saves articles straight to the database. If you already ran it
earlier today, run it again — it was updated.

# 2026-10-13 — Gross profit on an order, and salesmen's phone orders get their cost

- **Orders → an order:** the Gross profit row under Total shows the amount
  and the GP %, the same way the Orders list and the Dashboard work it out.
  A ` *` means some lines had no cost on record; `—` means none did.
- **Why so many orders showed `—`:** an order a salesman makes on the phone
  was saved with no cost on its lines, because a salesman is not allowed to
  read cost prices and the phone could only copy a cost it could read. Orders
  made on the web were fine. 206 lines since 25 Sep were affected, and all of
  their articles do have a cost.

**Run `scratchpad/RUN-ME-36-order-lines-carry-the-cost.sql`** in Supabase →
SQL Editor (role selector: `postgres`). From then on the database itself
writes the article's cost onto every new line, from either app and for any
user, and it fills the cost in on the 206 lines saved without one. After it
runs, open an order again: the GP row and the per-line GP column come back,
and the month's GP on the Dashboard and Sales will rise, because that sale
now counts.
