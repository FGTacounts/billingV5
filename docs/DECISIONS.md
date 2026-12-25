# Decisions

`YYYY-MM-DD — Decision — Reason — Alternatives rejected`

Everything here was a judgement call rather than an obvious reading of the
spec. Read this before changing any of it.

---

## 2026-09-03/04 — Bringing the iOS app in line with the web app

The two apps share one Supabase project, so a disagreement between them is
not a cosmetic difference: it is two answers to the same question about the
same money. These entries are the ones where the phone was made to follow
the web app rather than the other way round.

2026-09-03 — The phone reads products through a new `products_safe` view,
falling back to the raw table without `cost` — Its product query named
`cost`, and staff sessions are no longer granted that column (the cost-price
lockdown took the table grant away and gave the columns back one by one).
PostgREST refuses the whole request over one forbidden column, so the
catalogue came back empty for every role, which also emptied the article
picker and every screen built on it — Rejected: dropping cost from the query
entirely (a manager legitimately sees cost and gross profit on the phone);
rejected reading cost through the server (the phone has no admin key, and it
must not).

2026-09-03 — Order notes are routed by RECIPIENT on the phone, as the
database and the web app already treat them — `salesman_note` means "for the
salesman", but the phone was writing the salesman's own note into it and
reading the manager's reply out of `manager_note`. Every note was therefore
delivered to the wrong person, and a manager's reply appeared to the
salesman as their own text — Rejected: changing the web app to match the
phone, which would have inverted the meaning of three columns that already
hold live data.

2026-09-03 — Invoice numbers are issued only at approval, by
`assign_invoice_number()` — The phone assigned one at order creation, so a
cancelled or rejected order burned a number and left a hole in the series,
and two phones creating orders at once could collide. A tax-document series
must be gapless — Rejected: a Postgres sequence (does not roll back, so a
failed transaction still leaves a hole).

2026-09-03 — A manager's "Accept" writes `waiting`, not `accepted` — The
warehouse's Waiting queue reads `waiting`; the phone wrote `accepted`, so an
order a manager had accepted on their phone did not appear for the warehouse
on the web until someone touched it again — Rejected: widening the web's
queue to include `accepted` (it already treats the two as one stage for
display; the writing side should still agree with the web's `acceptOrder`).

2026-09-03 — Granting an edit request reverses the stock deduction — The
phone only changed the status. Re-approving afterwards deducted every line a
second time, so stock drifted down by the size of the order each time an
edit was granted — Rejected: leaving stock alone and correcting by hand.

2026-09-03 — Order lines are edited in place instead of deleted and
re-inserted — The phone replaced every un-picked line on each save, which
issued new row ids and threw away the `unit_cost` snapshot taken at order
time. Gross profit for that order became unrecoverable, and a concurrent
picker's tick could land on a row that no longer existed — Rejected: keeping
the replace and re-snapshotting cost (a salesman's session cannot read cost,
so it would have written nulls).

2026-09-03 — A payment written from a phone now also writes its
`payment_orders` slices — Only the allocations decide what an invoice still
owes; `payments.amount` is never read for that. A payment collected on a
phone left every invoice fully outstanding on the web — Rejected: summing
`payments.amount` per customer instead, which cannot say which invoice was
settled and breaks the statement.

2026-09-03 — Receivables on the phone are computed by `Aging.swift`, a
direct port of the web's `lib/queries/aging.ts` — The phone summed
`order.total` for every non-draft order and subtracted every confirmed
payment for that customer, so orders that had never been billed counted as
debt, returns were ignored, and age ran from the order date rather than the
billing date — Rejected: keeping the phone's simpler sum (it disagreed with
the web on nearly every customer).

2026-09-03 — The Delivery stage is read from `app_settings.delivery_enabled`
rather than a per-device switch — It was an `@AppStorage` flag, so one
warehouse phone could show the stage and another hide it while the web
followed the database. Whether the business tracks delivery is one fact
about the business — Rejected: leaving it local and syncing it separately.

2026-09-03 — Customer change requests go to `customer_change_requests`, not
a magic string inside a news post — The phone encoded them as
`[CUSTOMER_EDIT_REQUEST]{json}` in `news_posts.body`, a table that does not
exist in this database, so a salesman's request went nowhere and the manager
saw nothing. The web already has a table with row rules for exactly this —
Rejected: creating `news_posts` and teaching the web to parse the marker.

2026-09-03 — Staff logins are created through the web app's
`/api/admin/users` with the manager's own token — The phone called
`auth.signUp`, which requires public sign-up to be on (anyone holding the
app's public key could then make an account) and which also swapped the
manager's session for the new user's — Rejected: putting the service key in
the app, which is the one thing that must never happen.

2026-09-03 — `WEB_APP_URL` is a build setting, left empty by default — Until
the web app is deployed there is nothing to point at, and the actions that
need it explain themselves rather than failing oddly. Everything else in the
app talks to Supabase directly and works without it.

2026-09-03 — `products_safe` is defined against a small `viewer_sees_cost()`
of its own rather than the existing `current_role_is()` — If that helper is
still the version that referenced a dropped column, every product read
through the view would fail, which is the fault being fixed — Rejected:
depending on the helper and requiring the earlier migration to be run first.

2026-09-03 — Approving a goods return always restores stock, from one
function — There were two approval paths on the phone and only one of them
put the stock back, so approving the same return from Reports lost it —
Rejected: fixing the second path in place and leaving two copies of the rule.

---

## 2026-09-04 — Features carried over from the Google Sheets version

Compared the app in `famlist-billing-web 3` (the Sheets version still in
use) against this rebuild, feature by feature, and closed the gaps.

2026-09-04 — Reading paperwork with AI came back, as two named buttons
rather than a floating camera button — The old app had a camera button
floating over every screen; this app's design rules that out by name
("no floating scan/camera button anywhere — explicitly removed"). The
capability is what mattered, not the button, so it sits where the work is:
on a new order beside the barcode and photo pickers, and on Products as
"Scan invoice" — Rejected: reinstating the floating button, which would
have contradicted a written design decision.

2026-09-04 — The supplier-invoice scan keeps its two-phase shape: read once,
review, then save with no second AI call — Re-reading the document to save
it would cost a second request and could come back subtly different from
what the manager approved.

2026-09-04 — A price written on a scanned or imported document overrides the
customer's remembered price — What is on the paper is what was agreed with
the customer. Lines the document gives no price for still pick up sticky
pricing and the customer's discount, exactly as a hand-added line does.

2026-09-04 — The default AI model is `gemini-2.5-flash`, not the old app's
`gemini-3.5-flash-lite` — That name is not a model this API serves, and the
old app's own notes admitted it might be rejected. `GEMINI_MODEL` still
overrides it, and a 404 now says which name failed.

2026-09-04 — Every handover in the order pipeline now writes a notification
— This app only ever raised two (an edit request and an edited payment), so
a salesman could not learn their order had been accepted, rejected, picked,
packed, approved, sent out or delivered without opening it. The old app
derived all of those. Notification writes are best-effort and never roll
back the status change that earned them.

2026-09-04 — The duplicate-order tool was carried over; the split-invoice
merge tool was not — Duplicates are still real: an order can be sent twice.
Invoices "split across rows" was an artefact of writing to a spreadsheet,
and cannot happen against a table whose rows have their own key and whose
invoice numbers carry a unique index. Porting it would have meant shipping a
repair for a fault this app cannot have.

2026-09-04 — Duplicate removal is restricted to `pending` orders server-side,
not only in the UI — The old tool deleted whatever the client sent. An order
that has moved on has stock or an invoice number behind it, so the server
refuses regardless of what is asked of it.

2026-09-04 — Imported orders arrive as `pending` and get no invoice number —
Same rule as every other order: a manager reviews it, and numbers are issued
at approval so the series stays gapless.

2026-09-04 — A target GP% sets the price, and a target subtotal scales the
line prices — Both are how a manager actually negotiates. Cost is never
touched: it is what was paid, and the invoice's discount column is derived
from the gap between the list price and what is charged. The old app spread
a subtotal change into a per-line discount column, which this schema does
not have; scaling unit price produces the same invoice.

2026-09-04 — The warehouse can correct a shelf count from the picking screen
— The moment a count is found to be wrong is while someone is standing at
the shelf. It is its own route limited to that one column, like rack
location, so the warehouse never gets near price or cost.

2026-09-04 — Team news is stored in `news_posts`, the table the phone app
already uses — Both apps now read and write the same notices. Where the
table is absent the bell still works and the Post news button hides itself.

2026-09-04 — A render error now replaces one screen instead of the whole app
— Without a boundary a single component throwing leaves a blank white page
with no way back. The nav and chrome sit outside it, and changing route
clears the error.

2026-09-04 — Not carried over: the `/api/diag` route — It reported
credential diagnostics with no authentication check at all. Its own comment
called it temporary.

2026-09-04 — Not carried over: draft trash with 30-day restore — Drafts here
are real orders in the database rather than browser-local objects, so they
are not lost by clearing a browser and there is nothing to rescue them from.

---

## 2026-09-04 — Stock floor, salesman-wise expenses, and who a sale belongs to

2026-09-04 — Stock on hand stops at zero rather than going negative, and the
rule is a database trigger as well as app code — Four articles were already
negative on the live database (HBG274 −1, HBG275 −12, BG112 −9, BG108 −5),
each the result of approving an order for more than the system believed was
on the shelf. A shelf holds nothing or something. The trigger clamps rather
than refusing, so an approval is never blocked by a count that was already
wrong, and it covers the phone and every import as well as the routes that
were changed — Rejected: a `check (stock_on_hand >= 0)` constraint, which
would have failed the approval instead of the figure; rejected clamping only
in the web app, which would have left the phone able to write negatives.

2026-09-04 — Consequence accepted: granting an edit on an order whose
deduction was clamped puts back more than came off — If an order for five is
approved against a shelf count of two, two come off; granting an edit
afterwards returns five. The information needed to do better (how much was
actually deducted) is not recorded anywhere. Clamping is the rule that was
asked for, and the warehouse can correct a count from the picking screen —
Rejected: storing a per-line "actually deducted" figure, which is a schema
change nobody asked for.

2026-09-04 — An expense carries a `salesman_id` of its own, separate from
`logged_by` — `logged_by` records who typed it in, which is always a manager
because logging is manager-gated. The Expense page's Salesman tab was
filtering on it, so it was really asking "which expenses were typed in by a
salesman" — the answer was always none, and the tab was empty. The column is
nullable on purpose: rent and utilities belong to the business, not to a
person — Rejected: inferring the salesman from the description text.

2026-09-04 — Rows entered before the column existed still fall back to
`logged_by`, but only when that person is a salesman — A manager appears in
the same picker (a manager can carry an expense too), and without the role
test every manager-logged expense would have been attributed to the manager
personally.

2026-09-04 — The salesman drill-down's figures follow its date picker, not
just the chart — Sale, orders, % to goal and amount left all read from
`entry`, which is the leaderboard's month-to-date total. Choosing Year to
date redrew the graph and left every figure beside it on this month, which is
what made the panel disagree with itself — Rejected: removing the picker.

2026-09-04 — Over a window longer than a month the goal is prorated by days,
and anything a month or shorter keeps the whole monthly goal — A monthly
target measured against a year of sales is meaningless. `max(1, days /
30.4375)` is monotone, needs no special cases, and leaves the familiar
month-to-date reading untouched. The card says "Goal (period)" when it has
been scaled — Rejected: counting calendar months touched, which makes "last
30 days" worth two months whenever it crosses a month end.

2026-09-04 — The drill-down's window is local midnight to local end-of-day —
`new Date("2026-09-04")` is UTC midnight, so every window stopped four hours
short of the end of the last day here and quietly dropped today's orders and
GP%. `fetchSaleTrend` also called `setHours` on the caller's own Date, moving
a window that other queries in the same batch were still using; it copies now.

2026-09-04 — The leaderboard names everyone who billed, not only the roster
of active salesmen — Three orders on the live database are billed by the
manager. They counted towards the company's total sale but appeared under
nobody's name, so the page did not add up. A rostered salesman still always
appears, at zero if that is the truth; anyone else appears once they have
actually billed, labelled with their role. An id with no user row behind it
is shown as "Unknown user" rather than dropped — Rejected: hiding
non-salesman sales, which is how the totals came apart in the first place.

2026-09-04 — The team's goal stays the sum of the salesmen's goals — The
leaderboard now carries people who are not on the roster; giving each of them
a target of their own would have inflated the team's target and moved a
number nobody asked to move.

2026-09-04 — An order cannot be saved without a salesman, and the id has to
be a real staff member — The edit-fields sheet offered "— none —" and the
route wrote null. An order with no salesman is a sale that belongs to nobody.
The sheet also keeps the order's current salesman in the list even when they
are off the roster, so saving cannot silently reassign the sale.

2026-09-04 — iOS: the users fetch behind order display now selects
`is_active` — It selected four columns while `SBUser` decodes `is_active` as
a plain `Bool`, so the decode threw, the whole list came back empty through
`try?`, and every order lost the name of whoever billed it — which is also
what emptied the phone's salesman leaderboard. Measured against the live
database: the narrow select returns no `is_active` key at all.

2026-09-04 — iOS: `salesman_id` is left out of an expense payload entirely
when it is not set, but written explicitly as null when it is cleared —
Omitting it keeps logging working on a database that has not had RUN-ME-8
run; writing null is the only way to take a salesman back off an expense.

---

## 2026-09-04 — Crashes, the login door, and what "overdue" means

2026-09-04 — The app that was quitting by itself is a build from 5 July, not
the current source — Every one of the four crash reports on this Mac is the
same trap: an array index out of range inside
`GoogleSheetsManager.pullArticles`, on the URL session's delegate queue, when
a sheet row came back with fewer columns than the code indexed. That file
does not exist in this project at all any more (it is in V1–V4); the app
installed in the simulator was built on 5 July, before the move to Supabase.
The current build was installed over it and runs. Nothing was changed in
`GoogleSheetsManager` — it is not part of this app.

2026-09-04 — The current source was audited for the same class of fault
rather than assumed clean — No `try!`, no `fatalError` outside the untouched
Core Data template (which nothing in the app ever loads — `PersistenceController`
has no callers), and every force-unwrap is a literal URL or calendar
arithmetic that cannot fail. The one `lines.first!` is already guarded by
`guard !lines.isEmpty`.

2026-09-04 — The login screen asks which role you are, and refuses an account
that is not it — Restored from the Sheets app's "I AM A" row, on both the web
and the phone. It is a gate, not a costume: an account registered as
Warehouse cannot sign in as Manager, so a shared device cannot quietly become
someone else's session. Admin is exempt, being a superset of every role. The
check runs after sign-in, because `users` is deliberately not readable to a
stranger — Rejected: letting the picker change what an admin sees, which is a
role-switching feature nobody asked for.

2026-09-04 — The device remembers the role last chosen — A warehouse iPad is
a warehouse iPad every morning. Stored per device (localStorage / AppStorage),
never on the account.

2026-09-04 — Remaining and Overdue are now computed from the same aging the
rest of the app uses — The Payments page had its own copy of the calculation
that ignored `orders.extended_due_date` entirely and defaulted to a 30-day
threshold where every other screen used 90. So the Payments page, the
Customers page and the statements each answered the same question
differently. It now calls `fetchOutstandingInvoices`, which already handles
confirmed payments, approved returns and extensions — Rejected: fixing the
threshold in place and leaving two copies of the rule.

2026-09-04 — Overdue starts at 90 days, and the stored settings were moved to
match — The company setting and every customer row still said 30, so
everything older than a month was being called overdue: AED 1,096,342.57 of
it. The per-customer threshold stays; only the default and the rows still
sitting on the old default were moved.

2026-09-04 — Approving an extension request now writes the order's
`extended_due_date` — It only set the request's status, so an approved
extension changed nothing anyone ages against: the invoice stayed overdue and
the salesman was still chased for it. Fixed on both the web and the phone.

2026-09-04 — The 527 blanket extended due dates are cleared by RUN-ME-9,
explicitly and by date — 526 orders carry 2026-09-03 and one carries
2026-08-19, with no approved extension request behind any of them; invoices
from November 2025 were reading as one day old, which is why the Customers
page and the Payments page disagreed so wildly. It is the user's data, so the
statement is scoped to exactly those two dates, commented, and left for them
to run rather than done quietly — Rejected: clearing every extension that has
no request row, which would also wipe an extension a manager sets by hand
from the order screen.

2026-09-04 — RUN-ME-9 re-dated 527 orders, and RUN-ME-10 puts them back —
`orders` carries a trigger that sets `updated_at = now()` on every update,
and this app reads `updated_at` as the date an order was billed. Clearing the
blanket `extended_due_date` therefore stamped today's date on all 527 orders
it touched, which made nothing overdue and moved a year of sales into this
morning. My mistake: I checked what the statement would change and not what
the table would do about it. The repair restores each order from its last
recorded status change, falling back to `created_at` — verified against the
live data to reproduce the aging figure exactly (AED 493,600.70 remaining /
AED 734,411.42 overdue). Both files now disable the table's triggers around
any bulk update — Rejected: restoring from a backup (the project is on the
free tier, which keeps none).

2026-09-04 — Worth knowing, not changed: the billing date is `updated_at` —
Every sales figure, the aging and the statements read it, so any bulk update
to `orders` moves money between months. A dedicated `billed_at` column set
once at approval would end that whole class of accident. It is a schema and
app change nobody has asked for, so it is written down here rather than done.

2026-09-04 — The Settings backup asked `expenses` for `created_at`, which
does not exist — PostgREST refuses the whole request over one unknown column,
so every backup came out with no expenses in it. It reads `updated_at`
instead. `salesman_id` was deliberately left out of that select: it only
exists once RUN-ME-8 has been run, and naming it would break the backup again
on any database that has not.

2026-09-04 — A refused goal write is shown rather than swallowed — `setGoal`
and `setTeamGoal` wrote to Supabase with `try?`. The figure updated locally
and looked saved whatever the database said, then reverted on the next
device. GoalsStore now carries a `saveError` the Reports screen raises as an
alert and the dashboard's goal editor shows in place of "Goal updated".

2026-09-04 — RUN-ME-10 did not take, so the repair was rewritten as a single
`DO` block that reports what it did — Every order still carried the two
timestamps it was meant to clear, so a statement in it errored and the
transaction rolled back; the likeliest candidate is `alter table ... disable
trigger user`. The replacement raises a named exception saying exactly what
failed, counts the rows it fixed, and folds in the VAT correction below so
that fix does not re-date the rows it touches.

2026-09-04 — Nine invoices carry a VAT amount of zero while their total is
the subtotal plus five percent — The VAT was charged and never written down,
so the tax line on those documents reads nil. Corrected to `total - subtotal`
inside the same trigger-free block. Twenty-four other orders have no VAT at
all and a total equal to the subtotal; those look deliberate (zero-rated) and
were left alone.

2026-09-04 — The manager sets a salesman's monthly goal from the Sales page —
It was only in Settings → Users, which is not where anyone looks at goals.
The field sits outside the row's button rather than inside it (a text field
inside a button cannot be typed into), and asks for the changed row back, so
a refusal is reported instead of a false "saved". On the phone the editor
already existed in the salesman sheet but was shown to everyone, including a
salesman opening their own card, where the database refused the write — it is
now manager-only.

---

## 2026-09-04 — Deleting an order

2026-09-04 — Deleting an order moves it to a Trash in Orders rather than
removing the row — A tax series should not have holes, and a mis-tap should
not cost an invoice. The order keeps its number and its history, goes to
`cancelled` so no report counts it, and can be restored to the stage it left
— Rejected: a hard delete from the list, which is one slip away from losing
an invoice nobody can reconstruct.

2026-09-04 — Deleting is one action with three consequences, all of them
carried out — Stock deducted at approval goes back on the shelf; every
payment applied to the invoice is released so the money returns to the
customer's unapplied balance rather than disappearing with the invoice; and
the order leaves every sales figure, statement and receivable because
`cancelled` is not a counted status. Doing only the first of those is how a
customer ends up owing money against an invoice that no longer exists.

2026-09-04 — Restoring re-deducts the stock but does not re-apply the
payments — The stock movement is symmetric and safe. The payments are not:
they were released when the order went to the trash and may have been put
against another invoice since, so re-claiming them would double-count. The
screen says so.

2026-09-04 — Deleting for good is a separate step, from inside the trash,
manager only — It removes the lines, the status history and the row, and the
invoice number goes with it. That is the deliberate second action for
something that should never have been an invoice at all.

2026-09-04 — A salesman may delete their own order only while it is a draft
or pending — After that it has been through somebody else's hands. A manager
may delete any order.

2026-09-04 — Every order list filters `deleted_at is null` through one
helper that falls back to no filter — On a database without RUN-ME-12 the
lists behave exactly as they did before and the Trash is empty, rather than
every order query failing over a column that is not there yet. The phone does
the same thing by holding deleted orders in a separate array rather than
filtering at the query.

---

## 2026-09-04 — Full test pass

2026-09-04 — Every query the web app makes was run against the live database
by executing the real modules, not a copy — `lib/queries/*` was loaded into
Node with a service-role client and each exported function called. 43 of 43
returned. Two more (`/api/products`, `/api/expenses`) go through server
routes and were exercised separately. This is how the products/expenses
column faults were found earlier, and it is now repeatable.

2026-09-04 — Every column named anywhere in either codebase is checked
against the live schema, read straight from PostgREST's own description of
the database — Web: nothing unknown. iOS: nothing unknown (the two dozen
apparent hits are error-message text like "permission" and payload keys the
scanner attributed to the wrong nearby table; each was read and dismissed).

2026-09-04 — The anonymous role loses all access to the data API — Tested
with nothing but the app's public key and no login: `purchases` (china and
landing cost), `products_safe`, `order_items_safe`, `payment_orders`,
`grv_returns`, `grv_items`, `order_status_log` and `zones` all returned real
rows, and an anonymous INSERT into `zones` succeeded. Nothing in either app
talks to the data API before signing in — login goes through Supabase Auth —
so `anon` needs no access at all — Rejected: fixing each table's policies and
leaving the grants, which would have left the next new table open by default.

2026-09-04 — `products_safe` and `order_items_safe` become
`security_invoker` views — A view runs as its owner unless told otherwise,
which is why they handed out rows the tables underneath them would have
refused. My own RUN-ME-7 created products_safe without it.

2026-09-04 — `purchases` becomes manager-only — It carries china_cost,
landing_cost and total_cost. Every other cost figure in the app is
manager-only; this one was readable by anyone at all.

2026-09-05 — Order counts are drawn from the same rows as order money —
"Orders this month" counted every order by `created_at`, while "Sales this
month" beside it summed counted-status orders by `updated_at`, the billing
date. In September the tile read 0 orders next to AED 7,799.07 of sales,
because six orders were billed that month and none were first drafted in it.
`countOrdersThisMonth` and `countOrdersInRange` now return the length of the
same `revenueIn` set the money comes from, so a count and its total can never
disagree again — and, being served from the cached copy, they cost nothing —
Rejected: switching only the date column, which would have left the status
filter still differing.

2026-09-05 — An order can only be created as a draft or as pending, enforced
at run time — `/api/orders/create` runs as service_role and typed `status` as
`"draft" | "pending"`, but TypeScript checks nothing at run time. A caller
posting `status: "delivered"` got an order that had skipped picking, packing
and delivery, held no invoice number, and had moved no stock — a sale
present in every total and absent from the pipeline.

2026-09-05 — Removed the Warehouse "Picking" tab from web and iOS — It was a
strictly worse duplicate of Orders. `/picking` rendered `OrdersView` with
`scope="picking"`, which showed one flat list of `waiting` + `picking` orders;
`/orders` shows the same queue split into Waiting/Picking/Packed/Delivering
stages (`showsWarehouseStages`) and includes `delivering`. The stage switcher
was built specifically to replace the flat list — see the comment at
OrdersView.tsx:295. iOS had the same pair: a Picking tab beside an Orders tab
whose sub-tabs are already Waiting/Picking/Packed/All. The `picking` order
STATUS is untouched — only the navigation entry is gone. Alternatives
rejected: keeping both (two doors to one list); deleting the route outright
(kept as a redirect to /orders so saved bottom-bar preferences and bookmarks
don't 404).

2026-09-05 — Added RLS policies giving `admin` full access to orders and
payments (RUN-ME-17) — Measured with a real session per role: admin saw 0
orders and 0 payments while manager saw 535 and 22. The original policies on
those two tables enumerate manager/salesman/warehouse and never mention
admin, so an Admin login matched no policy and read an empty table. Every
other table was already correct. Added as separate permissive policies
(which OR together) rather than editing the existing ones, so no other
role's visibility changes. Alternatives rejected: rewriting the existing
policies to include admin (larger blast radius, and the originals are not in
version control); making admin a Postgres superuser-ish bypass (defeats RLS).

2026-09-05 — iOS: report figures now date orders by `revenueDate`, not the raw
`order.date` — 8 sites across ManagerDashboardView, SalesmanDashboardView and
SalesView filtered/grouped on `order.date` while the other 23 report sites and
`Analytics.ordersThisMonth` use `order.revenueDate` (`updatedAt ?? date`, the
app-wide billing date, matching the web). Symptom: on the manager dashboard the
top "Sale" chart rendered flat/empty while the Sale widget directly below it —
same period, same orders — showed real data. Also affected the Sales page
leaderboard and its year-to-date figures. Alternatives rejected: changing
`revenueDate` itself (23 correct callers).

2026-09-05 — iOS: the dashboard "Orders" tile counts month-to-date orders, not
all orders — It read `sheetsManager.orders.count` (535, all time) while the
"Sale" tile beside it read `dashTeamMtd` (AED 8K, September). Two ranges in one
card. Now both derive from `Analytics.ordersThisMonth`, since `mtdSales` is
literally that set reduced over `saleValue`. Mirrors web commit 6efb7a6.

2026-09-05 — NOT changed, needs a business decision: the avg-sale chart sums
`order.total` (VAT-inclusive) while every headline figure uses `saleValue`
(ex-VAT subtotal). Left as-is because VAT-inclusive may be intended for an
average-order-value metric; flagged rather than silently changed.

2026-09-05 — Removed the GoogleSignIn and GoogleAPIClientForREST/Sheets pods
from the iOS app — Neither was referenced by a single line of app source.
Sign-in is Supabase Auth (LoginView.swift); Drive access is plain HTTPS in
DriveClient.swift with a service-account token minted in AppDataManager, and
imports only Foundation/Combine/UIKit. Sheets was a leftover from before the
Supabase migration. `pod install` removed AppAuth, GTMAppAuth,
GTMSessionFetcher, GoogleAPIClientForREST and GoogleSignIn. Also removed the
dead config they needed: GIDClientID, GIDServerClientID and GOOGLE_CLIENT_ID
from Info.plist (0 code references each), the com.googleusercontent.apps.*
CFBundleURLScheme (the app could no longer service that OAuth callback), and
GOOGLE_CLIENT_ID from Config.xcconfig. Workspace builds clean.
NOTE: this does NOT remove the bundled service-account key
(familist-497101-12cb1f36bc3a.json) — DriveClient still needs it, and it
remains a shipping blocker. Backups of Podfile/Info.plist/project.pbxproj are
in the session scratchpad under ios-backup/.

2026-09-05 — iOS reporting reads stored money, not line-item money — The
`Order.total` computed property is `subtotal + vat` where `subtotal` sums
`items`. 532 of 535 orders have no line items, so `total` returns 0 for
almost the whole book. Found by instrumenting the dashboard chart: the day
bucket was correct (day 4) but its value was 0. The model already had the
right accessors — `saleValue` (storedSubtotal ?? fulfilledSubtotal, ex-VAT)
and `receivableTotal` (storedTotal ?? fulfilledTotal, VAT-inclusive), both of
which fall back to live line items for an unsaved draft. Moved 8 reporting
call sites onto them: AppNavigation order rows (2), ManagerCustomersView
order row, FinancialReportsView salesman totals, OrderExcelExporter (4 — the
invoice grand total and amount-in-words were printing 0.00), plus the
dashboard avg-sale chart and its average line. NOT changed: three
FinancialReportsView sites operating on `OrderAgingDB`, whose `total` is the
database column read directly and was always correct; and `Order.total`
itself, because the New Order sheet needs it to track live line items while
editing. This also answers the earlier open question about VAT-inclusive vs
ex-VAT on the avg-sale chart: `total` was not a VAT choice, it was simply
zero. The chart now uses `saleValue`, matching mtdSales and the leaderboard.

2026-09-05 — iOS no longer ships any secret — Two credentials were in the
bundle. (1) The Drive service-account key: DriveClient signed a Google JWT on
the phone, so familist-497101-*.json shipped inside the .ipa. Added
/api/drive/{list,search,file,upload} to the web app (getAppUser already
accepts Bearer tokens, and lib/google-drive.ts already had every primitive)
and rewrote DriveClient's six network methods to call them with the user's
own Supabase token. Removed 120 lines of JWT/RS256/token-exchange code from
AppDataManager and took the .json out of the target. (2) The Gemini key was a
literal in GeminiAIClient.swift — "key is baked into the binary", per its own
comment. Now read from UserDefaults and entered in Settings -> AI scanning.
Verified against the built .app: no JSON credential, no private-key marker,
no key in the binary or Info.plist. Alternatives rejected: having the server
hand the phone a Drive access token (still a full-Drive credential on the
client, just shorter-lived).

2026-09-05 — CocoaPods removed entirely — Deleting the two unused Google pods
left zero dependencies, and the leftover CocoaPods integration then fought
the base-configuration change below ("sandbox is not in sync with the
Podfile.lock"). `pod deintegrate` plus removing Podfile/Podfile.lock/Pods.
The project now builds from Billing.xcodeproj directly.

2026-09-05 — Config.xcconfig is now actually applied — It was in the project
as a file but was never a baseConfigurationReference, so every $(...)
substitution in Info.plist resolved to empty. WEB_APP_URL has therefore never
worked, which is why iOS user-management said "set WEB_APP_URL" no matter
what was in the file. Both Debug and Release now use it. Because that makes
the file's values reach the shipped Info.plist, GEMINI_API_KEY was removed
from it first.

2026-09-05 — Extension versions aligned with the app — 28 target
configurations were at CURRENT_PROJECT_VERSION 3 / MARKETING_VERSION 3.1
while the app was at 5. "The CFBundleVersion of an app extension ('3') must
match that of its containing parent app ('5')" is an App Store upload
rejection, not a warning. All six extensions now report 5.

2026-09-05 — Web: Tailwind classes converted to logical properties — 66 sites
across 21 files (pl-/pr-/ml-/mr-/left-/right- to ps-/pe-/ms-/me-/start-/end-),
satisfying CLAUDE.md rule 7. In a left-to-right page these compile to
identical CSS, so nothing moved.

2026-09-05 — iOS accepts an email at the login, like the web — The field said
"USERNAME" and appended @fgtbilling.internal to whatever was typed, so a real
address became name@gmail.com@fgtbilling.internal and failed with a generic
"invalid credentials". Bilal's admin account is registered under a real email,
so the phone could not sign it in at all. LoginView now calls the web app's
existing /api/auth/resolve-login (the same route LoginForm uses) to turn an
email into its username first. Nil result — server address unset, or address
unknown — falls through to the normal sign-in so the failure message is
unchanged. Requires WEB_APP_URL.

2026-09-05 — Drive was never broken; the phone had nowhere to call — Verified
the service account directly: token exchange OK, it sees the PICTURES folder
(1X890e-...) and lists 13 subfolders. The four new /api/drive routes were then
tested against a real manager session: 401 with no token and with a bad token,
search returns BTT270.jpg, /api/drive/file returns a valid 46 KB JPEG, and a
salesman POSTing to /api/drive/upload gets 403. Finally confirmed on the phone
with WEB_APP_URL pointed at the dev server — the product photo renders in the
detail sheet, fetched through the proxy with the user's own Supabase token.
Most SKUs (BG112, BG113, GHB424-110) simply have no photo in Drive; BTT270 and
BTT275 do. So "photos missing" is usually "no photo for that SKU", and was
otherwise WEB_APP_URL being empty.
Added NSAllowsLocalNetworking so WEB_APP_URL can point at a local `npm run dev`
over http while testing; every non-local host still requires https.
Also fixed the xcconfig URL escape: "//" starts a comment, so the empty
interpolation has to sit BETWEEN the slashes (http:/$()/host), not before
them (http:$()//host) — the old form silently truncated the value to "http:".
PhotoBrowserView now says "Photos need the server address" instead of showing
an empty grid, which is the exact confusion this round started with.

2026-09-05 — iOS uses the web's skeleton loading, not spinners — New
SkeletonView.swift ports the web's `.skeleton` (app/globals.css): a sheen
sweeping across a rounded block, 7%→14%→7% of the secondary colour, 1.4s
ease-in-out, rows staggered 90ms so the highlight travels down a list, and a
flat tint under Reduce Motion. Provides Skeleton / SkeletonList / SkeletonCard
/ SkeletonGrid. Replaced the loading spinners in ManagerDashboardView,
WarehouseDashboardView, SalesmanOrdersTab, PaymentsView (outstanding
invoices), ManagerCustomersView (balances), PhotoBrowserView (grid + per-tile)
and DriveProofSheet. Left as spinners, deliberately: isSaving, isSearching,
cheque-scan progress, report export progress, and applying a customer edit —
those are actions in flight, not content loading, which is the distinction
rule 9 draws.

2026-09-05 — /api/product-photo never worked for the phone (or any Bearer
caller) — It answered 502 "app_settings.product_photos_drive_folder_id is not
set" while the row was plainly readable. `getSetting()` used
`supabaseServer()`, which reads the session from COOKIES only; a Bearer-token
caller therefore queried as `anon`, and RUN-ME-13 correctly revoked anon's
read on app_settings, so the folder id came back null. Added
`supabaseCaller()` (lib/supabase/server.ts): forwards the caller's own
Authorization header when present, falls back to cookies. Still never
service-role — RLS runs as that user, exactly as for the browser. This also
repairs the cheque, delivery-proof and product-photo upload routes for iOS,
which all read folder ids the same way. The browser path was unaffected
because it has a cookie.

2026-09-05 — iOS product grid shows Drive photos instead of initials — The
tiles rendered `String(desc.prefix(2))` ("TU", "GL") and never asked Drive;
only the detail sheet did. Tiles now use SKUPhotoView, with the initials kept
as the fallback when Drive has no photo for that SKU (most of the catalogue).
Added `DriveClient.photo(forSKU:)`: ONE request to /api/product-photo, which
the server answers from a warm SKU→file map, rather than the old two-trip
search-then-fetch — a grid of hundreds of tiles cannot afford per-tile Drive
searches. It carries a negative cache of SKUs with no photo so a scroll does
not re-ask for them, on top of the existing memory and disk caches.
NOT a bug, recorded so it is not chased again: the SKU text visible in a tile
("BTT-270") is printed into the source photo itself — the files are 1000x1000
squares with the code in the corner. The tile is not clipping it wrongly.

2026-09-07 — Statement of account for a whole shop group (Manager/Admin) —
145 of 356 customers carry a `group_name`, across 58 groups; "Day To Day" is
23 shops. A chain trades under several branch codes but settles ONE account,
and there was no way to statement that account: a manager pulled a statement
per branch and added them up. `buildStatement` now takes one id or several;
GET /api/customers/statement accepts `?group=<name>` alongside `?customerId=`.
Verified against the database: the group statement for "Day To Day" produces
7 rows totalling AED 5,521.43, exactly the sum of the 23 shops' delivered
invoices — and note the group's FIRST branch has zero invoices, so any
"statement the first member" shortcut would have returned an empty document.
Manager/Admin only, enforced server-side (403 for a salesman): a group
statement discloses every branch's trading to whoever holds the file. The
header says "COMBINED ACCOUNT — N SHOPS" so it cannot be mistaken for one
branch's. iOS matches, via CustomerStatementExporter.rows(codes:) and a
"Group PDF/Excel — N shops" pair in the export menu.
Deliberately NOT done: reviving the combined-shops row in the customer list.
That view was removed on purpose (§Next Updates "remove the combine shops
button"); the group statement lives in the customer sheet instead.

2026-09-07 — 17 API routes queried as `anon` for any Bearer caller — They
authenticated correctly with getAppUser() (which handles Bearer) and then did
the actual work through supabaseServer(), which reads the session from
COOKIES ONLY. From the phone every one of them saw nothing: statements,
Excel/PDF exports, invoice PDFs, order approve/delete/restore/purge/edit,
delivery finalisation, cheque upload. Found because the group statement
returned "No shops in that group" for an admin while the same query as
service-role returned 23. All 17 now use supabaseCaller(). /api/logout keeps
supabaseServer() — clearing the cookie session is its whole job.

2026-09-08 — Famlist Assistant button beside the account avatar (web + iOS) —
Added at explicit request; it is NOT in the spec, so noting it here against
rule 2 rather than pretending otherwise. Links to
https://famlist-assistant.vercel.app/ and opens in a new tab (web) or the
system browser (iOS). Deliberately not embedded: the assistant authenticates
with "Continue with Vercel", and an OAuth flow inside an iframe or WKWebView
is fragile and is the pattern Apple asks apps not to use for third-party
sign-in. Safari also keeps the session between visits, so staff sign in once.
iOS uses one shared `AssistantButton` in all three role toolbars (manager,
salesman, warehouse) so it cannot drift between them.
KNOWN LIMITATION: the assistant is behind a Vercel login. Staff without a
Vercel account reach a sign-in wall, not the assistant.

## 2026-09-12 — Shared stock between products

2026-09-12 — Two or more products can share one stock figure — Added at
explicit request ("linking product stocks: an option to add another product
under the same shared stock"); it is NOT in the spec, so noting it here
against rule 2 rather than pretending otherwise. A product gets a nullable
`stock_group_id`; every product with the same id is one physical shelf sold
under several SKUs. Migration is `scratchpad/RUN-ME-18-shared-stock.sql`.

2026-09-12 — The shared figure is mirrored by a database trigger, not
resolved in code — Stock is read-then-written in ten places (approve, grant
edit, restore, delete, purchases, goods returns, the stock route, import,
scan, the phone). Each reads its own product's `stock_on_hand` and writes it
back; an AFTER trigger copies the new figure to the rest of the group. Not
one of those writers changed, and the phone, which reads `products_safe`,
sees the right number without knowing groups exist — Rejected: a pointer
column ("my stock is product X's"), which would have meant a join in every
reader and a resolution step in every writer, on both apps.

2026-09-12 — Joining takes the existing figure; the newcomer's own count is
discarded — "Add another product under the same shared stock": the stock
that is already there is the truth, the product being added is a second
name for it. A BEFORE trigger adopts the group's figure on join so the very
first read agrees. Leaving keeps whatever the figure was at that moment —
Rejected: adding the two counts together, which would double stock that was
already counted once on the shelf.

2026-09-12 — Consequence accepted: the Reports stock snapshot values each
linked SKU at the full shared figure — `fetchStockSnapshot` sums
stock × price per product, so a shelf shared by two SKUs appears twice. Which
price a shared shelf should be valued at is a product question nobody has
answered, and the report is a specified feature (rule 1), so it is left as
it is and noted here.

2026-09-12 — Consequence accepted: two orders for two linked SKUs approved
at the same moment can lose one deduction — Each approval reads the figure,
subtracts, and writes; the last write wins and is mirrored. This is the race
that already exists today for two simultaneous orders of the same SKU, so
sharing makes nothing worse than it was.

2026-09-12 — Linking writes immediately, not on Save — It touches two rows
and the database adopts the figure at that moment; folding it into the form
would have meant Save sending a partner id and the route guessing which of
the two figures to keep. The list behind the sheet reloads on every link
change so Cancel cannot leave it stale. Salesman and warehouse sessions
receive `stock_group_id`: it is not a cost figure, and whoever may see the
stock may see whose else it is.

## 2026-09-12 — Nothing is sold from an empty shelf

2026-09-12 — At approval every line is cut to what the shelf holds, the cut
is saved as the line's picked quantity, and the approver is told — Chosen by
the owner over refusing the approval and over also blocking the item at
order time. The 4 September floor stays: stock still never goes below zero
and an approval is still never blocked. What changes is that the excess is
no longer delivered and invoiced as if it existed — the invoice says what
came off the shelf, because the cut is written to the line before the order
is approved. Linked products (RUN-ME-18) draw from one pool during the same
approval, so two SKUs on one shelf cannot together take more than the one
figure — Rejected: refusing, which the owner did not want; capping only in
the stock figure and leaving the invoice full, which is what happened before
and is what this replaces.

2026-09-12 — A product with no count kept is neither cut nor written —
`stock_on_hand` null means nobody has counted that shelf. Cutting against
it would mean treating "unknown" as "none" and zeroing every such line;
writing it would turn "unknown" into "zero" after the first sale, which is
what the old code did. Neither is a fact anyone entered, so the figure is
left alone until someone counts. The 4 September clamp trigger is
unaffected: it only touches figures below zero.

## 2026-09-12 — The phone gets the same stock rules as the web

2026-09-12 — The iOS app lives at "Downloads/Applications/Billing App/Famlist
Billing_V5/Billing" (V5, the only version with 2026 work in it; V1–V4 are
older copies and were left alone) — Identified from the workspace the owner
supplied: its Package.resolved originHash matches V5's exactly.

2026-09-12 — Approval on the phone now caps each line to the shelf, the same
rule as the web — `AppDataManager.finalizeOrder` used to call `deductStock`,
which clamped the figure at zero and billed the full quantity anyway. It now
calls `capAndDeductStock`, which cuts the line, writes the cut to
`picked_qty`, bills from the cut quantity and reports what it cut. Without
this the two apps would disagree about the same order, which is worse than
either rule on its own.

2026-09-12 — The phone caps against the database, not its local `articles`
array — The array goes stale the moment another device sells from the same
shelf, and a shared shelf is mirrored onto its siblings by a trigger the
phone never hears about. `capAndDeductStock` reads `stock_on_hand` fresh for
the SKUs on the order, then corrects the local list afterwards — Rejected:
capping against the cached figure, which would cut lines against a number
that may be hours old.

2026-09-12 — If the shelf cannot be read at all, the phone falls back to the
old deduction rather than approving an order that moves no stock — A network
failure between reading and writing should not silently make an approval
stock-neutral. Nothing is capped in that case, and the failure is logged.

2026-09-12 — Linking is written straight to `products.stock_group_id` from
the phone, not through the web's /api/products/link-stock route — The phone
already writes `products` directly (stock, rack, article edits), and the two
database triggers do the real work: joining adopts the group's figure and any
later change is mirrored. Putting the route in the middle would have added a
second authorisation path for no behaviour the triggers do not already
enforce — Rejected: a WebAPIClient call, which would have made the phone
depend on the web app being deployed to link two products.

2026-09-12 — Consequence accepted: the phone shows "Stock shared with …"
only where it already shows the stock figure — On the web every role sees
both; on iOS `ArticleDetailSheet` hides the Stock card behind `showsCost`,
which is manager-only. Widening that is a change to who sees what, which
rule 1 says to ask about first. Flagged to the owner rather than changed.

2026-09-12 — Shared stock reached the phone as well: link and unlink in the
product editor, "Stock shared with …" in the detail sheet, and pooling at
approval — Both apps now read and write the same `stock_group_id`, so a shelf
linked on one is linked on the other.

2026-09-12 — Restoring stock on the phone also reads the database now, not
the cached list — `adjustStock` computed `local figure + quantity` and wrote
it. That read-then-write from a possibly stale cache was survivable while
each SKU stood alone; with shared shelves the database copies whatever is
written onto every other SKU in the group, so one stale entry would have set
the whole shelf wrong. Both stock paths now go through one `stockPools`
helper that reads the figures fresh and pools linked SKUs — Rejected: leaving
the restore path alone, which would have made shared stock a way to spread a
wrong number.

2026-09-12 — Only a failed database read falls back to the local list, and it
says so in the log — `deductFromLocalList` is the pre-2026-09-12 behaviour
kept for that one case: it is a guess built on a cache, so it is named for
what it is rather than sitting on the normal path.

## 2026-09-12 — Closing the gap between the web app and the phone

2026-09-12 — The two apps already agreed on which invoice document to issue;
what was wrong was two call sites that never asked — The rule is "a manager
may print a tax invoice at any stage, everyone else only once the order is
delivered". The web has it in /api/invoice-pdf and the phone had it spelled
out in AppNavigation, but the warehouse and salesman exports passed no
document kind at all and took the `.performa` default. A salesman sharing a
delivered order's invoice from the phone therefore sent a performa where the
web sent a tax invoice. There is now one `OrderInvoiceDocumentKind.forExport`
that every call site uses. `.performa` stays the default for a caller that
does not ask, because issuing a performa when a tax invoice was due is an
inconvenience, while issuing a tax invoice that was not due is a claim about
a sale that has not happened — Rejected: changing the default to `.tax`,
which would make every future forgotten call site the dangerous way round.

2026-09-12 — The database is now the truth for goals, bonuses and incentive
notes, on both apps — `GoalsStore` treated UserDefaults as the source: a
target typed before the staff list had synced was kept locally and never
written, with nothing said, and the bonus and the offer note were never
written to the database at all. Both apps now read and write
`users.monthly_target`, `users.monthly_bonus` and `users.incentive_note`, a
sync overwrites the local copy, and a change that cannot be written says so
instead of looking saved — Rejected: keeping the local copy authoritative
with a longer sync, which is what let two devices disagree indefinitely.

2026-09-12 — `users.monthly_bonus` and `users.incentive_note` are guarded
against self-award — RUN-ME-20 extends `guard_user_privileged_columns()` from
RUN-ME-3 to cover the two new columns. Without it the existing "a user may
edit their own row" permission would have let a salesman set their own bonus.
ORDERING HAZARD: run RUN-ME-20 after RUN-ME-3, and re-running RUN-ME-3 later
drops the two new names from the guard — the file says so at the top.

2026-09-12 — The phone holds picking work that cannot reach the server
instead of losing it — `updateOrder` wrote to the local cache and then to the
database; a failure was reported to nobody and the order looked picked on
that handset and untouched everywhere else. `OfflineOrderQueue` keeps the
write, replays it when the connection returns, and the picking screen says
how many are waiting. Only a failure that reads as a lost connection is
queued: a rejection by the database is reported, because retrying it would
not help — Rejected: the web's per-line queue shape, which does not fit an
app that writes whole orders.

2026-09-12 — The phone's AI scanning now goes through the web app first and
falls back to a key on the handset — The per-device Google AI key is the same
class of problem as the Drive key that was moved to the server on 2026-09-08:
a secret handed to every phone. Scans now post to /api/scan-order and
/api/scan-articles with the user's own Supabase token, so the key can live
only on the server. The on-device key still works and nothing anybody set up
stopped working (rule 1), so it is the fallback for a phone with no
WEB_APP_URL or a server with no key.

2026-09-12 — Consequence accepted: the phone's scan-order results now come
back matched against the catalogue — The web route matches each scanned line
to a product before replying, which the phone's own scan does not do. That is
a better answer, not a worse one, but it means the same photo can produce
slightly different line text depending on which path served it.

2026-09-12 — Delivery proof accepts more than one photo on the phone —
It wrote `INV<number>_<date>.jpg` every time, so a second photo of the same
delivery overwrote the first. Numbering now matches the web's
`deliveryProofName` exactly: the first keeps the plain name, later ones get
`_2`, `_3`, so the Invoices screen's prefix search still finds all of them.

2026-09-12 — `ArticleDetailSheet.swift` is dead code and was left in place —
It has no callers; the live product sheet is `ProductDetailSheet` in
ManagerProductsView. This matters because a parity audit read it as the real
one and concluded the phone hid stock from salesmen, which it does not.
Removing it is a deletion nobody asked for (rule 1), so it stays, noted.

2026-09-12 — `route_visits` carries no `org_id`, against rule 3 — Nothing in
this database has one: there is no `org_id` column, no `orgs` table and no
tenant helper in any migration. A column referencing nothing would imply an
isolation that is not enforced anywhere. The table follows this database's
actual pattern instead — RLS enabled and FORCEd, scoped with
`current_app_user_id()` and `current_role_is('manager')`. Flagged rather than
invented.

2026-09-12 — Adding an article the order already has adds to that line on
both apps — The phone merged; the new web route opened a second line. Two
lines for one article are not wrong, but they read as a mistake on an invoice
and the same action should not produce differently shaped orders. The price
already on the line is kept: it may have been negotiated, and another box is
not a reason to reprice what was agreed.

2026-09-12 — Reopening a packed order stamps it as edited on both apps —
The phone's `reopenForRepack` stamped it and the new web route did not.
Pulling a packed order back apart is exactly what the next person to look at
it should see.

2026-09-12 — The web's data grid leaves Orders and Users read-only — The
phone's grid edits only Customers and Articles too. Editing orders from a
spreadsheet would need a generic "update any table" route, which is a
security hole, and users belong to the Users tab which already has its own
rules.

2026-09-12 — The backup download reads through the caller's own session, not
the service key — So the file contains what that person is allowed to see and
nothing more. `scripts/backup.mjs`, the nightly service-role backup to Drive,
is a different thing and was not touched.

2026-09-12 — SUPERSEDED the same day by "The remaining four differences are
now aligned", below. Left in place because it records what was true for part
of the day and why, which is the point of this log.
2026-09-12 — Not aligned, deliberately: where things live on screen — The
phone keeps a separate arrangeable reports board, one merged notifications
screen and a Delivery section of its own; the web folds those into its
dashboard, splits notifications into a bell and an inbox, and treats delivery
as a stage of Orders. Each is a working screen people already use, and
changing it is a change to an existing specified feature (rule 1). The
underlying data and rules now match; the layouts do not, and that is the
remaining difference.

## 2026-09-12 — The tenancy check, and what rule 3 actually means here

2026-09-12 — `npm run test:tenancy` now exists, and it tests the half of rule 3
that is real — The script every task was supposed to be verified against had
never been written, so three rounds of work were reported as "could not run
it". It now exists as scripts/test-tenancy.mjs. What it proves is the thing
that actually went wrong once: on 4 September the public key alone returned
real rows from eight tables and could insert into `zones`. The check discovers
every table and proves each refuses an anonymous read and an anonymous write —
Rejected: introspecting pg_class for relrowsecurity, which needs a helper
function and tests the mechanism rather than the outcome. What matters is
whether data comes out, not which switch is set.

2026-09-12 — The write probe sends a wrongly-typed value, so nothing can ever
be written by the check itself — Postgres tests the privilege before it judges
the value, so "permission denied" means the door is shut and a complaint about
the value means it was not. An empty-object probe would have created real rows
in any table that wrongly allowed it, which is how you turn a security test
into a data incident.

2026-09-12 — A probe that cannot reach the permission check reports "not
probed", never "pass" — The first version sent `{"id": ...}` and counted four
tables as failures because they have no `id` column, so PostgREST refused the
request before Postgres ever saw it. A security check that cries wolf is worse
than none. It now picks a column from the schema whose type cannot hold the
probe value, and says so plainly when no such column exists.

2026-09-12 — Rule 3's `org_id` half is reported, not enforced, until this
database has a tenant key — No table has `org_id`; there is no orgs table and
no tenant helper anywhere. A check that failed on all 25 tables every run would
be switched off within a week. Instead the script names the tenancy model it
finds, and the moment `org_id` appears on any table the rule becomes live
automatically: from then on a table without it is a failure.

2026-09-12 — Found by the new check: `order_items_safe` granted INSERT to
anon, `products_safe` did not — Nothing can be written through it today (it is
a view with no INSTEAD OF trigger), which is why it has been harmless. It goes
anyway: both views deliberately run as their owner rather than as the reader
(RUN-ME-15), so a write through one would carry the owner's rights. Fixed by
scratchpad/RUN-ME-22-safe-views-are-read-only.sql. Neither app writes through
either view — every reference on both sides is a SELECT.

2026-09-12 — The remaining four differences are now aligned — Reports: the web
gains the phone's arrangeable board above its financial tables, which are
untouched. Notifications: the web's Inbox becomes the one page showing both
what needs attention and the feed, and the bell stays as the quick glance;
the phone gains the delete-a-news-post the web already had. Delivery: the
phone now builds and files the tax invoice at delivery, as the web's
finalize-delivery route does, and the web gains a Delivery destination for the
warehouse. Photos: the web gains a Drive folder browser beside its catalogue
gallery. In every case the existing screen was added to, never replaced.

2026-09-12 — Drive search is now scoped to the photo library, and was not
before — `searchDrive` queried everything the service account could see. Both
callers are photo browsers, but the account also holds the private uploads
folder: cheque photos, delivery proof, invoice PDFs. A salesman typing a
customer's name into the product photo search would have been handed pictures
of that customer's cheques. Nobody had to do anything wrong for that; it was
one unscoped query. Drive cannot search a subtree, so the scope is named
explicitly — the library root plus the category folders inside it — and cached
for a minute because a search box asks on every keystroke. Found while adding
the web's Drive browser; it has been reachable from the phone all along.

2026-09-12 — The Delivery nav entry is hidden when delivery is switched off —
`app_settings.delivery_enabled` already decides whether the warehouse has a
delivery stage at all. Without the check, a business that hands goods over at
approval would get a navigation item that lands on an empty stage. Mirrors how
the Planning item is spliced in.

2026-09-12 — Reading team news in the Inbox does not clear the bell's news
badge — The bell keeps its own "last seen" marker in the browser and does not
re-read it while mounted, so writing it from the Inbox would not update the
badge anyway. Left as it is rather than half-wired; the badge clears when the
bell is opened, as it always has.

2026-09-12 — The orders page now reads a `?stage=` parameter, but does not
write one — It is what the Delivery nav entry lands on. Making every stage pill
push a URL is a change to how that screen has always worked and nobody asked
for it.

## 2026-09-12 — This is one business, and the rules now say so

2026-09-12 — The owner settled it: this application is not being sold to
anyone else — Asked directly whether multi-tenancy was a real plan, the answer
was no. That closes a question the working rules had left open since they were
written, and it is a decision about the business, not about the code, so it
does not expire the next time somebody reads rule 3 and wonders.

2026-09-12 — CLAUDE.md rule 3 now describes what is actually enforced —
It asked for `NOT NULL org_id` on every business table. No table has ever had
one, so for the life of this project the rule has been half-followed and
half-ignored, and every session that read it either invented a column nothing
else used or quietly skipped the rule — and, having skipped it once, skipped
the RLS half with it. It now reads: RLS enabled and FORCEd on every table, and
nothing reachable without signing in, proved by `npm run test:tenancy`. The
org_id sentence is replaced by an instruction not to add one — Rejected:
leaving the rule as an aspiration, which is how it came to be ignored.

2026-09-12 — The check now treats an `org_id` appearing as a failure, not as
a mode switch — Its earlier behaviour was to start enforcing the column the
moment one appeared anywhere. With the decision settled the other way, a
column turning up means either the decision changed or something was added by
mistake. Both are worth stopping for, so it says so instead of silently
changing what it enforces.

2026-09-12 — The opening line of CLAUDE.md called this a multi-tenant SaaS
application, and the document list named four specifications that were never
written — Both were read first by every session and both were false. The
framing now says what this is: one business, two clients, one database. The
list now names the four documents that exist and says plainly that the other
four do not, so nobody stops work over a spec section they cannot cite.

2026-09-12 — Rules that are still contradicted by the codebase, left alone
and flagged rather than quietly rewritten — Rule 6 says money is integer minor
units; every price, target and total in both apps is a decimal. Rule 7 says
user-facing strings live in an i18n catalog; there is no catalog and every
string is inline. Rule 8 says long-running work goes on a queue; the bulk
invoice export and the AI scans run in request handlers. The architecture
section says images go to Cloudflare R2; they go to Google Drive. Each is a
real engineering decision with consequences, and unlike tenancy none has been
put to the owner — so they stay as written until it is.

## 2026-09-12 — Fixing the four rules the code contradicted

2026-09-12 — RUN-ME-22 was wrong and RUN-ME-24 replaces it — It revoked the
write privileges on the two safe views from `anon` and `authenticated`. It ran
cleanly and did exactly what it said, and the privilege was still there: it is
held by PUBLIC, the pseudo-role every role inherits from, so revoking from a
role that is only inheriting it takes nothing away. RUN-ME-24 revokes from
PUBLIC, grants SELECT back to `authenticated` alone, and narrows the schema's
default privileges so the next view is not born writable. My mistake, not a
mistake in how it was run — and the reason the tenancy check kept failing
after it had been applied.

2026-09-12 — Rule 6 was already true of the database and false of the app —
Every money column is Postgres `numeric`, which is exact decimal: there has
never been a float in the schema. But every figure the apps COMPUTE is a
float, and they were written to those exact columns unrounded, so an order
could be billed and VAT-returned as 1234.5600000000002. Both apps now count in
fils and round once: `lib/money.ts` and `Money.swift` do the same arithmetic in
the same order, because they bill the same orders. `npm run test:money` proves
no figure with more than two decimals can reach the database and that the
lines plus the VAT equal the total — Rejected: converting the money columns to
integer minor units, which is what the rule literally asks for. It would
rewrite every historical invoice and VAT record on a live system to buy
exactness the `numeric` columns already have. The rule exists to keep float
error out of money; that is now achieved. Raised with the owner rather than
done silently.

2026-09-12 — VAT is rounded once and the total is the sum of rounded figures —
Not subtotal × 1.05, which can disagree with subtotal + VAT by a fil. A
customer adding the invoice up by hand gets the number printed on it.

2026-09-12 — The product photo endpoint was handing every grid tile the
full-resolution file — `/api/product-photo` fetched the original bytes from
Drive for every caller, including the 144px tiles in the product list and the
order sheet. It now takes a `w=` and serves Drive's own rendered thumbnail at
that width, falling back to the original only when Drive has not made one yet.
Only the zoomed detail sheet asks for the original. The phone already did this
correctly, so this was a web-only fault.

2026-09-12 — The architecture line named Cloudflare R2, which has never been
used — Storage is Google Drive and has been throughout. Moving would need a
new account, which the cost-discipline rule says to ask about first, and would
mean relocating every existing photo, cheque, delivery proof and invoice PDF.
The line now describes Drive and says to ask before proposing R2. The
substantive half of that rule — never serve a full-resolution image to a grid
— is now real and enforced in code. Serving WebP/AVIF is still not done: it
needs an image library, which is a dependency, which the same rule says to ask
about.

2026-09-12 — The iPhone app's test suite has never been runnable, and still
is not — `xcodebuild test` on the Billing scheme fails before it compiles a
single test: the "Famlist Billing Watch AppTests" target's TEST_HOST points at
`Billing.app`, the iOS app, copied from the iOS test target when the Watch
target was added from an Xcode template. Pointing it at the Watch app instead
produces a dependency cycle, because the iOS app embeds the Watch app; marking
it skipped in the scheme does not help, because the scheme still builds it.
The target contains nothing but the two empty template methods.
   The proper fix is to take that target out of the Billing scheme's test
action in Xcode, or delete it — both are project-structure changes on a target
somebody deliberately created, so they are the owner's call (rule 1). The
project file and the scheme were restored exactly as found.
   Consequence worth knowing: there are eight test files in BillingTests that
have never run. One of them, StatementExportTests, had been calling a
`CustomerStatementExporter.rows` signature that stopped existing some time ago
— it now calls the real one, which is how that rot was found.

2026-09-12 — `Money.swift` is verified against the web app's figures rather
than through the broken test target — `BillingTests/MoneyTests.swift` was
written and stays for when the suite runs, but it cannot run today. The
arithmetic was instead checked by compiling the real Money.swift on its own
and running the same cases as `npm run test:money`: every figure matches the
web's to the fil, including the 37-line and 120-line orders. The two apps bill
the same orders and now reach the same numbers.

2026-09-12 — Every user-facing string on the web is now in a catalogue —
`lib/i18n/en.ts` holds 1,551 keys and `t()` is called in 2,147 places across
118 files. There is one language, so there is no provider, no locale
switching and no async loading: `t()` is a plain typed lookup usable from a
server or a client component, and a key that is not in the catalogue is a
TypeScript error rather than an empty string. Building the machinery for
languages nobody has asked for would be adding a feature (rule 2); making the
strings addressable is what rule 7 actually asks for.

2026-09-12 — RESOLVED the same day, see "The twenty duplicate sentences are
gone" below.
2026-09-12 — Known debt: 20 sentences have two keys each — Each area was
migrated separately and told not to add to `common.*`, so the goal/bonus
editor, which exists twice in the source, produced pairs like
`sales.goalInvalid` and `settings.goalOutOfRange` with identical English.
They render identically; the cost is that changing one and forgetting the
other is possible. Collapsing them means re-touching twelve already-verified
files for no user-visible gain, so it is recorded here rather than done at
the end of a long session. (A further 113 duplicates are single words used as
column headings in different screens — those are fine as they are, because
the same English word is not always the same label.)

2026-09-12 — Postgres is the queue, and the worker is a request — Rule 8 says
long-running work goes on a queue, and the app had four things running inside
request handlers: the bulk invoice export (up to 200 PDFs), the spreadsheet
import, and the two AI scans. There is no worker host and cost discipline
rules out renting one, so `jobs` is a table and `/api/jobs/run` is the worker.
Claiming is a conditional `update ... where status = 'queued' returning`, so
two tabs racing both send the same statement and exactly one gets the row.

2026-09-12 — The bulk export is sliced and zipped in the browser, not polled —
Its result is a file, not a row, and there is nowhere to park 200 PDFs for a
poller to collect later (images go to Drive; there is no object store). The
worker builds twenty invoices per call and returns them; the browser
accumulates and zips. That removes the timeout and makes the progress bar
honest — it counts invoices actually built, rather than guessing.

2026-09-12 — All four jobs keep their original inline route as a fallback —
Until RUN-ME-23 is run there is no `jobs` table, so enqueueing answers "not
queued" and the caller falls through to the old endpoint. Both paths call the
same functions in `lib/job-runners.ts`, so they cannot drift.

## 2026-09-12 — The phone's test suite runs, and what it found

2026-09-12 — The Watch test target was removed from the Billing scheme's test
action, and nothing was deleted — It is Xcode template scaffolding containing
two empty methods, and it was listed as a testable of the iPhone app's scheme.
That is what stopped the suite building: its host app is the watch app, and
wiring it up produces a dependency cycle because the phone app embeds the
watch app. Taking it off the phone app's scheme is the smallest change that
works. The target still exists and can be run from the watch app's own scheme
if anyone ever writes a watch test — Rejected: deleting the target, which
removes something somebody created; rejected marking it skipped, which does
not stop it being built.

2026-09-12 — 37 tests now run and pass. Seven were failing the moment the
suite could build, every one of them because the test was stale rather than
the code being wrong:
   * Three AnalyticsTests expected sales figures to include VAT. Both apps
     report sales EXCLUDING it on purpose — `monthTotal` says "pre-VAT" and the
     web's `saleValue` reads `subtotal`. VAT is collected for the government
     and is not revenue. The expectations dated from before that decision.
   * Two ExcelExportTests expected "AED" and "EA" in the spreadsheet. It
     writes bare numbers so a spreadsheet can sum them, and spells the unit
     "Each". The PDF is where the currency appears.
   * StatementExportTests still built its fixture with status "Completed",
     which stopped being the delivered status, and still expected to be handed
     a payments figure that now comes from the database. Rewritten to assert
     what is true with no database behind it.
   * DraftStoreTests passed alone and failed in the full run: the suites run
     in parallel and share UserDefaults, so a fixed half-second wait for a
     background flush was a coin toss. It now waits for the value instead of
     guessing how long it takes.

2026-09-12 — Found by the newly-running suite: the Excel export hard-wired 5%
VAT — Same fault as the PDF exporter earlier today. A customer in a zone with
a different rate got a spreadsheet that disagreed with the invoice they were
billed. It now uses the order's rate and counts in fils like everything else.

2026-09-12 — The twenty duplicate sentences are gone; the hundred and
thirteen duplicate words stay — Eighteen of the twenty were the goal, bonus
and incentive editor, which exists as a 1:1 copy on the Sales page and in
Settings. The `sales.*` keys were kept and the `settings.*` twins deleted:
the subject is sales goals, and four of the Settings names actively lied
(`settings.monthlyGoalTitle` held hint text, not a title). They did NOT move
to `common.*` — they are one feature's strings on two screens, not app-wide
vocabulary. The other two were an import message that belongs to the shared
import button, and a scanning error that belongs to neither area and did go
to `common.*`.
   The 113 single words — "Customer", "Date", "Amount", "SKU" — stay as they
are. The same English word is not always the same label, and merging them
removes the ability to reword one screen without rewording another.
   Left knowingly inconsistent: "The scan failed" still has two keys while
its sibling "Couldn't reach the server while scanning." was collapsed, in the
same two components. It is a three-word fragment rather than a sentence, so
it falls on the "leave it" side of the rule — noted because the result looks
odd side by side.

2026-09-12 — Eight catalogue keys are referenced by nothing, and were left —
Seven are `common.*` (`retry`, `next`, `yes`, `no`, `add`, `export`,
`refresh`) and read as a deliberately seeded shared vocabulary; one,
`products.noProductRowsFound`, is genuine dead weight left behind when that
string moved into the job runner. Deleting untouched keys is not part of a
de-duplication job (rule 2), so they stay until somebody decides.

2026-09-12 — The iPhone app's strings are in a catalogue too, in the shape
Swift wants — `Billing/Strings.swift` defines `enum S` with a `common` area,
and each screen area adds its own `extension S` in its own file
(`Strings+Orders.swift` and so on) so several areas can be migrated without
fighting over one file. Nested enums of `static let` rather than a dictionary
lookup: a name that does not exist is a build error, and there is no runtime
lookup to return an empty label to somebody. Strings that vary are `static
func`, so a call site cannot forget an argument. Area names match the web's
key prefixes, so a string that exists in both apps is findable in both.

2026-09-12 — Three kinds of Swift string were deliberately left inline, and
getting this wrong would have been silent — SF Symbol names, `UserDefaults`
and `@AppStorage` keys, and any enum `rawValue` that is persisted or compared.
Several product and report enums use their display label AS their `rawValue`
and write it to storage: those kept the `rawValue` byte for byte and gained a
separate `label` property, so a person's saved column layout survives. Status
values, Supabase column names, CSV headers, Drive file-name patterns and date
formats stayed put for the same reason: they are read by a machine, not a
person.

2026-09-12 — Some visible text is stored data first, and was deliberately
left inline — Three of these turned up, and each would have broken something
quietly if it had been moved behind a symbol somebody could later reword:
   * `"Packed by <username>"` is written into `orders.manager_note` and then
     matched with `localizedCaseInsensitiveContains` against notes already in
     the database, so that re-packing does not stack the tag twice. Reword it
     and it stops matching every row written before the change.
   * The tab-bar section titles are joined and saved under
     `tabs.order.<role>`, and read back by comparing the saved title against
     the enum's. Change one and a person's arranged tab bar silently empties.
     A comment now records what a future change would have to migrate.
   * Payment notes ("GRV credit applied: …", "Discount applied by …") and the
     body of the manager's change-request notification are written to the
     database and are deliberately word-for-word the same as the web app's.
   Moving any of them is a decision about existing rows, not a refactor.

2026-09-12 — Enums whose display label is also their stored value keep the
value and gain a label — Products columns and sort keys, report tabs, expense
categories, payment and cheque statuses, the login role, and the sales widget
identities all did this. In every case the `rawValue` is byte-for-byte what it
was, because it is what sits in `UserDefaults` or in a database column, and a
separate `label` property is what the screen now reads. Nobody's saved column
layout, sort order or tab arrangement moves.

2026-09-12 — Known debt: a second pass should pull shared words into
`S.common` — Each area was migrated in isolation and told not to edit the
shared file, so a handful of words exist twice: "AED", "Grid"/"List",
"Manage Team", "Change Password", "Customers"/"Payments"/"Invoices"/"Orders",
"Ready", "Info", "Saved", "Error", and a few formatting helpers such as
"\(n)d" and "Page x of y". They render identically today. Collapsing them is
the same contained follow-up the web catalogue had, and is best done in one
pass now that every area has landed.

2026-09-12 — Three different characters mean "no value" and that was left
alone — `S.common.notSet` is an em dash, the Sales page has always drawn a
plain hyphen, and the aging table an en dash. They are genuinely different
glyphs in the original, so they stayed different rather than being quietly
normalised into one. Worth reconciling deliberately if anybody cares.

## 2026-09-13 — Shared stock: many SKUs on one shelf, and moving one is asked about

2026-09-13 — Confirmed and documented: a shelf carries any number of SKUs,
not two — The owner's reason is online selling, where one physical stock is
listed under several model, size or colour SKUs and the specific SKU has to
appear on the invoice. The design already supported it: the link is a shared
group id rather than a pair, the picker excludes the product itself and
everyone already on the shelf so adding can be repeated, and approval pools
by group so three linked SKUs on one order cannot between them take more
than the one figure. `scratchpad/CHECK-shared-stock-with-many-skus.sql`
proves it against the live database inside a transaction that rolls back, so
it can be run without touching real stock.

2026-09-13 — Adding a product that already shares another shelf now names
what it is leaving and asks — A SKU belongs to one shelf, so adding it to a
second takes it off the first, and whoever it was sharing with is left
holding the figure they had at that moment. Nobody would guess that from a
button called "add". Both apps now stop, name the SKUs being left behind,
and do nothing until the person says to move it — Rejected: refusing the
move outright, which removes something that was possible before (rule 1);
rejected merging the two shelves, which would link products nobody asked to
link.

2026-09-13 — The rule lives in the web route AND in AppDataManager, on
purpose — The phone writes to `products` directly rather than through the web
app, so a guard in the route alone would not cover it. Both implementations
ask the same question and skip it in the same case: a group of one is not a
shelf anybody shares, so leaving it costs nothing and is not worth a dialog.

2026-09-13 — Not built, worth knowing: the product LIST does not show which
rows share a shelf — Only the detail sheet and the editor do. With an online
catalogue where many SKUs are variants of a few physical products, a marker
in the list might matter. Nobody asked for it, so it is recorded rather than
added (rule 2).

## 2026-09-15 — The Watch app became a real companion, not just a notification viewer

2026-09-15 — Scope, agreed with the owner before building: warehouse users
can tick order lines picked directly on the watch; manager and salesman
users get their phone's primary tabs as swipeable pages instead of a tab
bar. This was not in a spec — there was none for the watch beyond the
existing notification viewer — so it was confirmed with the owner
(Watch picking scope / Tab paging scope / Sequencing) before any code was
written, per rule 2.

2026-09-15 — The watch has no Supabase session of its own and still
doesn't — `WKRunsIndependentlyOfCompanionApp` was already `NO` and stays
that way. `AppDataManager` (phone) pushes a role-scoped snapshot of
orders/customers/articles to the watch over `WCSession.updateApplicationContext`
(`WatchOrderSync.swift`), and the watch sends pick toggles back over
`sendMessage`/`transferUserInfo` (`WatchAppData.swift`), applied by
`AppDataManager.togglePickFromWatch` — the same rule
`WarehouseOrderPickView.togglePick` uses in-app, with the picker of record
being whoever is signed in on the paired phone. Rejected: giving the watch
target its own Supabase client/entitlements and querying directly — nothing
technically blocks it, but it would mean a second place holding
auth/session state for one login, and the cost-discipline rule says ask
before adding new account/API-key surface. Not asked, not built.

2026-09-15 — The existing Watch notification viewer (`ContentView.swift`,
`WatchNotificationsStore`) was left untouched and kept as the last page —
rule 1 says never remove a shipped feature without asking, and it wasn't
asked. `Famlist_BillingApp.swift` now opens on the new `RootPagedView`
instead of `ContentView` directly, but `ContentView` itself is unmodified
and still reachable by swiping to the last page.

2026-09-15 — Watch pages mirror each role's phone `phonePrimary` order
exactly (`AppNavigation.swift`): Manager = Dashboard/Orders/Customers/
Products, Salesman = Dashboard/Orders/Sales/Products, Warehouse =
Dashboard/Orders/Products/Customers — so nobody has to relearn an order
that already exists on the phone.

2026-09-15 — The watch payload never carries `cost`, `lineCost` or
`grossProfit` — the DTOs (`WatchArticlePayload`, `WatchOrderItemPayload`)
simply don't have the fields, so there is no per-role gate to get wrong or
forget (docs/why-cost-prices-are-hidden.md).

2026-09-15 — The application-context push is capped at 25 orders / 50
customers / 50 articles (`WatchOrderSync.swift`), newest/alphabetical
first — the watch is for glancing at active work, not the full history,
and a large `updateApplicationContext` dictionary is slow to deliver over
Bluetooth. Silent truncation is noted here because nothing in the UI says
"and N more" — Rejected: paging the sync itself, which is not worth the
complexity for a first cut of a feature nobody had asked for before today.

2026-09-15 — A pick made on the watch is optimistic locally
(`WatchAppDataStore.localPickOverrides`) until the next snapshot from the
phone confirms it, mirroring how the phone's own picking screen updates the
UI before the network write lands — Rejected: waiting for a reply before
showing the tick, which would make the watch feel slower than the phone for
the exact same action.

2026-09-15 — Signing out on the phone now also clears the watch's copy
(`AppDataManager.onSignedOut` calls `WatchOrderSync.shared.clear()`) — a
shared warehouse handset already lets the next person choose a different
role (2026-09-04, "the device remembers the role last chosen"), and a
former user's orders/customers must not linger on the watch after that
switch.

## 2026-09-18 — Discounts and returns at collection become real, and six owner requests

Everything in this section was asked for by the owner in one message; that
message is the specification (there is no other). Both apps were changed.

### Collecting a payment

2026-09-18 — A discount given while collecting now comes off the selected
invoices together with the cash, oldest first — Both apps wrote "Discount
applied by …" into `payments.notes` and nothing else. Only the per-invoice
slices in `payment_orders` decide what an invoice owes, so the discount
settled nothing and the customer went on owing it. The phone was worse: it
wrote the NET amount as the payment and allocated only that, so a 10%
discount on 1,000 left the customer owing 100 more than before they paid.
`payments.discount_amount` (RUN-ME-25) now holds the figure, and the slices
carry cash + discount — Rejected: a separate `discount_amount` on each
`payment_orders` row. It would be the more exact ledger, but every reader of
a balance on both apps (aging, statements, the Orders "received" column,
planning) would have had to learn a second column at once, and an un-updated
phone would have gone on ignoring discounts. One figure per slice means every
existing reader is right without changing.

2026-09-18 — Consequence accepted: "Received" on a statement and on the
Orders list now includes discounts — It is what settled the invoice, which is
what that column has always meant. `payments.amount` is still cash only, so
"Collected" on the Payments page and in reports is still money in hand.

2026-09-18 — The allocation rule lives in one tested function per app —
`allocateFifo` / `settledNow` in lib/money.ts, `Payments.allocate` /
`settledNow` in Payments.swift, counted in fils, with the same cases in
`npm run test:money` and BillingTests/PaymentAllocationTests. Ticked invoices
oldest first, then the customer's other invoices oldest first, never more
than an invoice owes, anything left over stays unallocated.

2026-09-18 — A goods return typed while collecting is raised as a pending GRV
request for that amount, under that customer — It was a sentence in the
payment's notes. It created no `grv_returns` row, so no manager ever saw it,
while the collection screen showed the balance as settled. It is now a
request (`grv_returns.amount`, `payment_id`, `notes`; no lines yet) that
appears in Payments → Returns (GRV) and in the manager's Inbox, already
carrying the customer. The manager opens it, enters the products that came
back, and approves; only then does it come off the balance — Rejected:
crediting it immediately, which is what the old screen pretended to do.

2026-09-18 — What an approved return credits: its `amount` when it has one,
otherwise the value of its lines — The amount is what the collector and the
customer agreed at the door, VAT included, because it was set against invoice
totals. The lines are there so the GRV product report is right, and the
manager can change the amount while entering them. Returns logged before
today have no amount and are valued from their lines exactly as before. On a
statement an amount is split into ex-VAT and VAT rather than grossed up, so
the statement comes down by exactly what aging took off.

2026-09-18 — NOT changed, worth knowing: a return with no amount is credited
ex-VAT by aging and VAT-inclusive by the statement — `fetchApprovedGrvCredit`
sums qty × unit_value; the statement adds VAT on top of the same figure. They
have always disagreed by the VAT on old-style returns. Returns raised with an
amount do not have the problem. Which of the two is right is a question about
how credit notes are issued, so it is recorded rather than decided here.

2026-09-18 — A return cannot be approved until at least one product is on it
— The owner's reason for the manager's step is "so that we can get the GRV
product report correct". A request approved with no products would credit
money against goods nobody can name.

2026-09-18 — The return still credits the customer's OLDEST outstanding
invoices, not specifically the ones ticked while collecting — That is how an
approved return has always been applied (aging, both apps), and the owner
asked for it to "cancel from the total". Tying a return to particular
invoices would need a `grv_orders` table and a second allocation rule on both
apps.

2026-09-18 — The GRV field on the phone's collection sheet is now shown to
every role — It was manager-only there and open to everyone on the web. It
is now a request that needs a manager's approval either way, so there is
nothing for a salesman to abuse by typing one.

2026-09-18 — A collection that is nothing but a return writes no payment —
Cash 0, discount 0, GRV 250 creates the request and nothing else. A zero
payment row would be noise in every list.

2026-09-18 — The note text changed from "GRV credit applied: X." to "GRV
request raised: X." on both apps — The old wording claimed something that
was not true then and is not true now. Rows already written keep the old
text; nothing matches on it.

### Editing afterwards

2026-09-18 — Saving an edited payment re-cuts its slices — Editing the amount
changed `payments.amount` and left `payment_orders` alone, so the edit
changed nothing anybody ages against. `reallocatePayment` /
`Payments.reallocate` re-apply cash + discount to the invoices the payment
was already on, oldest first, then the customer's others. Each invoice's room
is what it owes WITHOUT this payment, so a confirmed payment's old slices do
not crowd out its new ones — Rejected: a screen for re-picking invoices by
hand, which is a bigger feature than "make it editable".

2026-09-18 — Managers and admins can edit a payment's discount and status;
a collector editing their own payment cannot — The collector's existing right
to correct their own entry (and the manager being told) is unchanged. On the
phone admins were locked out of payment editing altogether
(`isManager` without `isAdmin`); fixed.

2026-09-18 — Managers and admins can edit a return after entry — amount,
note and products, pending or approved — and remove a pending one — There was
no update or delete policy on `grv_items` at all, so a typing mistake was
permanent. Correcting the lines of an APPROVED return moves stock by the
difference (three cartons corrected to two takes one back off). An approved
return cannot be removed: it has moved stock and credited a customer, and the
way to undo that is to correct it.

2026-09-18 — NOT built: changing which customer a payment belongs to — "Make
sure everything is editable" was read as every figure and field on the
record. Moving a payment between customers re-cuts slices across two ledgers;
the safe way to fix that mistake today is to set the payment to 0 / pending
and log it again under the right customer. Say if it is wanted.

2026-09-18 — Approving a return twice no longer restores stock twice —
`approveGrv` / `Grv.approve` read the status first.

2026-09-18 — The GRV report gained "Returned products" (both apps) — approved
returns only, grouped by product, with a CSV. The owner named "the GRV product
report"; the existing tab listed returns by customer and had no product in it
anywhere, so there was nothing for the products a manager enters to feed.

### Route planning

2026-09-18 — The phone already had a route planner; it opened empty — More →
Planning, for managers and salesmen. It built nothing until a city was typed,
so nobody ever saw a route, which is what "the page is not there" was. It now
opens on a recommended route, and the city is an optional filter.

2026-09-18 — Collecting money ranks first on both apps, from real balances —
Tiers: overdue, then "payment to collect" (owes anything, not yet overdue),
then the idle tiers. The web ranked by the face value of old invoices and the
phone by a sum of order totals; both ignored payments, so they sent people to
collect from customers who had paid. Both now read the shared aging (after
confirmed payments, discounts and approved returns), judged per invoice
against the customer's own overdue threshold.

2026-09-18 — Today's hand-arranged route is remembered on the device, not in
the database — localStorage on the web, UserDefaults on the phone, keyed by
day and by whose route it is, with "Back to recommended". It is one person's
working order for one day. A table would be a new thing to secure and sync
for something nobody else reads — Rejected: a `routes` table.

2026-09-18 — On the phone, collection stops always come before the rest, and
nearest-neighbour ordering runs separately inside each group — Ordering purely
by distance could put the biggest overdue account last. Only the first 12
stops are geocoded (Apple rate-limits it) and the list is capped at 25, with a
line saying so. Once a route is edited by hand, the person's order wins until
they go back to recommended.

2026-09-18 — Phone planner details decided by the engineer, recorded for the
owner: an "All salesmen" row in the manager's picker (as the web has);
removed stops are remembered for the day; the idle tiers were fixed to match
the web (60+ days was unreachable because 30+ was tested first); every leg of
the route is now drawn, not only the first. KNOWN GAP: the phone's customer
list does not carry `is_active`, so an inactive customer can appear on a
phone route; the web filters them out.

### Imports

2026-09-18 — One definition of each sample sheet per app (lib/importSamples.ts)
— The same four samples existed twice on the web (the screen and Settings →
Data) and had already drifted. Each lists every column its importer reads,
marks only the truly required ones, and fills every cell with an example.

2026-09-18 — Customers' District, Address and VAT No are no longer starred as
required — The importer has only ever required Code and Name; the sample said
otherwise.

2026-09-18 — For a customer or product that already exists, a column left out
or a cell left blank KEEPS what is stored — The upsert wrote defaults for
anything missing, so importing a sheet of SKUs and stock counts reset every
price to zero, and a sheet of codes and phone numbers wiped every address.
Defaults now apply only to new rows. Stock already worked this way.

2026-09-18 — A starred header uploads — The sample writes `Code*`; the parser
kept the star, matched nothing, and refused the one file that should always
import.

2026-09-18 — New optional columns: customers take Country, Salesman (by name
or username; an unknown name is reported back) and Active; products take
Active; orders take PO Number and Note (the note is appended to the
"Imported (…)" manager note).

### Statement PDF

2026-09-18 — The statement is drawn from the invoice's own letterhead and
palette, not a copy of them — lib/pdf/statement.ts imports the page, colours
and letterhead from lib/pdf/invoice.ts. It also paginates: the old one
stopped drawing at the foot of page one and printed the closing balance of
rows it had silently left out.

### Per-product discount

2026-09-18 — The manager's per-product discount is stored as the price it
produces; there is still no discount column on order_items — The 2026-09-04
decision stands: a line charges its unit_price, and the invoice's Discount
column is the gap between list price and that. "Disc %" in the order's line
table (manager/admin only) sets unit_price = list × (1 − N%), and reads back
as the gap. The server works it out from the list price it reads itself and
refuses anyone who is not a manager — Rejected: a `discount_percent` column,
which would give an order two answers to "what does this line charge".

2026-09-18 — Consequence accepted: a discount is measured against TODAY'S
list price — If the list price changes after the order is written, the
percentage shown changes with it. The invoice's Discount column has always
worked this way.

### The customer's old price

2026-09-18 — One rule, `resolveLinePrice`: a price written on the document >
the price this customer was last billed > list less the customer's standing
discount > list — It was written out three times and one copy had drifted:
adding an article to an order already written ignored the customer's standing
discount, so the same article cost one price on a new order and another when
added afterwards.

2026-09-18 — A remembered price of zero is not a price — It is what a free
sample or a mis-keyed line leaves behind, and honouring it would bill that
customer's next order at nothing. It falls through to the discount or the
list price.

2026-09-18 — FOUND by the new live check: no customer has an old price yet —
`npm run test:prices` reads the live book (read-only): 530 billed orders, 0
billed lines, 0 remembered prices. The order history was loaded without its
line items, so there is nothing to remember a price from. Old prices start
from the first order approved in the app. To have them for past invoices the
historical invoice LINES need importing — that is a data job for the owner to
decide, not something done here.

### What the iPhone engineers decided on 2026-09-18 (logged here; the iOS project has no log of its own)

2026-09-18 — The phone retries a payment insert only when the DATABASE refused
it, never on a network error — A timeout may mean the row was written; retrying
could log the same collection twice. The web retries on any error and should
probably follow.

2026-09-18 — `Grv.delete` checks the return is pending BEFORE removing lines —
The web removes lines first, which would strip an approved return's lines
before the header delete is refused. Worth mirroring on the web.

2026-09-18 — The phone's statement is drawn from the PHONE's invoice, which is
not the web's — The phone's invoice has no logo, no brand-blue company name,
no shaded title bar and no brand strip, and none of those assets is in the iOS
bundle. "Similar to the invoices" was therefore honoured per app. Giving the
phone the web's letterhead means changing the phone's invoice and adding
assets, which is the owner's call.

2026-09-18 — FOUND and fixed on the phone: AMOUNT DUE on the statement was the
SUM of the running-balance column — Three unpaid invoices of 100 printed
AMOUNT DUE 600. It is the closing balance now, on the PDF and the Excel.

2026-09-18 — On the phone the order-wide discount slider still applies on top
of a customer's old price; on the web a standing discount applies only when
there is no old price — Kept as found and commented, because changing it
reprices orders. The zero-price guard and fil rounding were added on both.

2026-09-18 — Disc % on the phone is a column on iPad and a field under the
price on iPhone, and exists in the two places a line price is editable
(NewOrderView, ManagerOrderEditorView) — In NewOrderView price editing is
manager-only, so an admin sees Disc % read-only there; widening that is a
who-may-edit change (rule 1).

2026-09-18 — Phone imports: PO Number and Note are in the orders sample but not
yet carried — The phone's order import fills ONE new order in NewOrderView from
Article/Quantity/Price; carrying invoice grouping, customer, salesman, PO and
note needs a real bulk importer. The sample matches the web's so one sheet
serves both.

2026-09-18 — Phone imports write per-row updates plus a bulk insert, not an
upsert — A full-row upsert would have to read `cost`, which staff sessions are
not granted. Same outcome, no cost read. A stated cell that is not a number is
treated as "not stated" (the web writes 0) so a typo cannot zero a price.

## 2026-09-18 (second round) — statements by what is owed, FAB, and slow photos

2026-09-18 — The statement people are sent lists only what is still owed; a
separate "Paid statement" lists what has been settled — Owner's request. The
default scope of every statement download (PDF, Excel, shop, group) is now
`outstanding`; `scope=paid` is the button beside the Paid row; `scope=all` is
the old full ledger, still answered, no longer offered. Nothing was removed:
outstanding + paid is every invoice.

2026-09-18 — "Settled" on a statement is decided by the shared aging, and the
goods-return rows are left out of a scoped statement — The customer sheet
already splits invoices into owed and Paid using aging (after payments,
discounts and approved returns applied oldest-first). Using the same split
means the statement and the screen never disagree about which invoice is paid.
Aging has already folded each approved return into "received", so listing the
return rows too would take the credit off twice.

2026-09-18 — Statement files and Excel tabs are named after the customer —
"Statement M&SAVE SUPERMARKET LLC (20417) 18.09.2026", as the owner's own
sheets are ("M&SAVE_31.08.2026"). They were "Statement-20001-2026-09-18". The
name is also the largest text in the Bill To box and is repeated on
continuation pages.

2026-09-18 — Bank details are First Abu Dhabi Bank, printed exactly as the
owner's sheet prints them — The IBAN (AE09 0351 0013 2711 9433 001) passes its
checksum. FLAGGED TO THE OWNER: the sheet's "ACCOUNT NO" line ends …000 while
the account number inside the IBAN ends …001. Printed as provided; one of the
two is probably a typo on the sheet, and it is on every statement.

2026-09-18 — Product photos: the server now remembers what it has fetched —
Each grid tile cost five network trips in a row: verify the token, read the
staff row, read the photos-folder setting, ask Drive for the thumbnail's link,
fetch the thumbnail. The 12 September thumbnail change is what made it slower
than before: fewer bytes, but two calls to Google per tile instead of one.
Now: thumbnail bytes are held in memory by file and width (48 MB ceiling,
least-recently-used first out, 12 h), thumbnail links for 45 minutes, the
folder id for 5 minutes, identical concurrent requests share one fetch, and
uploading a photo clears it all. A repeat tile costs no call to Google for
anybody — Rejected: a CDN or image service (a new account, cost discipline);
rejected storing thumbnails in the database.

2026-09-18 — A login that was just verified is remembered for one minute, in
the photo route ONLY — By a SHA-256 of the credential presented, never the
credential; only a successful check writes to it, so a forged token never gets
in (verified: 401 twice running). Consequence accepted: a member of staff who
is deactivated can load product PHOTOS for up to a minute longer. Nothing that
reads or writes business data uses this shortcut.

2026-09-18 — NOT measured: the photo speed-up could not be timed from the
development machine, because the Drive credential would not authorise outside
the running app and the app sits behind a login. The change was verified by
build, by reasoning about the call count, and by confirming the route still
refuses strangers. The owner's own eyes are the measurement.

### The phone's half of the second round (2026-09-18)

2026-09-18 — FOUND: the phone never sent a width for a grid photo — Every tile
downloaded the full-resolution original and shrank it on the handset. The
12 September note that "the phone already did this correctly" was wrong. Tiles
now ask for 256 or 400 px (tile size × screen scale) and the article sheet for
1024. This, more than anything on the server, is why photos were slow on the
phone.

2026-09-18 — One photo pipeline for the whole phone app — Seven screens each
made their own DriveClient with its own memory cache, in-flight table and "no
photo" list, so opening an article re-asked for a picture the grid had just
shown. Now shared: at most 6 requests at a time, newest first (what is on
screen beats what scrolled past), off-screen tiles cancel, decoding happens
off the main thread, thumbnails are saved as received instead of re-encoded,
the session token is reused for up to 5 minutes, and only a real 404 marks a
SKU as having no photo (an offline moment used to blank it for the life of the
screen).

2026-09-18 — Consequence accepted: iPad tiles wider than ~400 px get a 400 px
image where they used to get 512 — marginally softer, a quarter of the bytes.

2026-09-18 — The phone's customer sheet GAINED a "Paid orders" row — The owner
asked for the paid-statement button "near the paid collapsed row". The web has
that row; the phone only had an unused flag for one. It was built as the web
has it (collapsed, count and total) with the button on its trailing edge.
Salesmen see it too, since they use the same sheet read-only. It is a new
section on that screen, added because the request names it.

2026-09-18 — On the phone the customer's name repeats on EVERY continuation
page, including one holding only the totals; the web repeats it only where the
table continues — harmless, noted so the two are not "fixed" back and forth.

## 2026-09-18 (third round) — Salesman-wise statement

2026-09-18 — A salesman's statement is aged from the WHOLE book and filtered
afterwards — It lists every invoice, from orders that salesman took, that
still has a balance. Aging puts a customer's approved goods return against
that customer's OLDEST invoices; ageing one salesman's orders on their own
would put the credit on that salesman's invoices even when the customer's
oldest were sold by somebody else, and this report would stop agreeing with
the customer's own statement. (`fetchOutstandingInvoices` has a `salesmanId`
filter with exactly that flaw; the Payments page's salesman-scoped tiles use
it. Left alone — it is a different screen nobody asked about — but noted.)

2026-09-18 — A manager or admin opens anyone's; a salesman only their own; the
warehouse not at all — Enforced in the route, not only in the screen. The
picker lists managers and admins too, labelled, because their orders are owed
on as well (2026-09-04).

2026-09-18 — Overdue is marked with the word, not a colour, on the PDF — It is
printed in black and white and handed across a desk. Overdue is judged against
each customer's own threshold, as everywhere else.

2026-09-18 — On the web the report lives in Reports, which only managers and
admins can open — The route answers a salesman asking for their own, which is
what the phone uses; the web has no salesman-facing screen for it yet. Say if
one is wanted.

2026-09-18 — The phone's salesman statement: where it lives and how it differs
— A new "Salesman Statement" tab in the financial reports (manager/admin), and
for a salesman "My outstanding statement" in a menu on the Sales screen, since
only the manager's dashboard opens the reports. Differences from the web, all
following the phone's existing statement: "MMM d, yyyy" dates, no brand strip
(the phone has none), Excel as the HTML .xls the customer statement already
produces. The picker includes INACTIVE users — an ex-salesman's invoices are
still owed. Customer thresholds are read straight from the database with nil
meaning 90; the phone's Customer model maps nil to 30, which would have
disagreed with the web.

2026-09-18 — RISK, not fixed, affects every balance on both apps: aging reads
`orders` in one unpaged request — PostgREST caps a response at 1,000 rows by
default. The book has 530 billed orders today. Past 1,000 counted orders the
oldest or newest would silently fall off every aging figure, statement,
planning rank and this report. `fetchOutstandingInvoices` (web) and
`Aging.fetchOutstandingInvoices` (phone) both need paging before then. Found
while building the salesman statement; flagged to the owner rather than
changed at the end of a long day, because it touches the most-read function
in both apps and deserves its own tested change.

2026-09-18 — Both apps are committed; neither could be pushed — The web's
remote, github.com/FGTacounts/famlist-billing-web, answers "repository not
found" to both GitHub accounts signed in on this Mac (PROJECT-FALCON,
bilal-ajnaz), and no `origin/main` has ever been fetched here. The iPhone
project has no remote at all. No repository was created and no remote was
changed: where the code lives is the owner's decision.

## 2026-09-19 — Reads that grow are paged, on both apps

Closes the 2026-09-18 "RISK, not fixed" entry above.

2026-09-19 — The ceiling is real and it is 1,000 — Checked read-only against
the live project (isdeheipdfmwzmmnnidr): `products` holds 1,604 rows and one
request for 5,000 of them came back with exactly 1,000, no error and no flag.
The book has 531 orders, 17 allocations and 16 payments today, so no balance
has been wrong yet.

2026-09-19 — One helper per app, and it knows nothing about Supabase —
`lib/paging.ts` (`fetchAllPages`, `fetchAllForIds`) and the phone's
`Paging.swift` (`Paging.fetchAll`). Each takes a closure that fetches rows
`from…to` and loops 0–999, 1,000–1,999 … until a page comes back short. Kept
free of any database import so it can be tested against a stand-in that caps
every answer at 1,000, the way the real one does: `npm run test:paging` and
`BillingTests/PagingTests` both prove 2,500 rows come back complete, in order,
in three requests, and that an error on a later page throws rather than
passing half a ledger off as a whole one.

2026-09-19 — Every paged query is ordered by something unique — `id`, or for
`payment_orders`, which has no id column (checked: 42703), by `payment_id`
then `order_id`. Without an ordering the database may return the same row on
two pages and leave another out. `buildSalesmanStatement` already paged its
order ids but without an ordering; it now has one.

2026-09-19 — Rows are de-duplicated by key as well — Paging is by position, so
an order or allocation inserted between two requests pushes the last row of one
page onto the start of the next. Seen twice, an allocation would be counted
twice and a customer shown as having paid more than they did. The helper drops
the second sighting when given a key. The opposite case — a row deleted between
requests, so one is skipped — is not covered; it needs a delete in the second
or so a read takes, this app reverses rather than deletes, and the aging cache
holds a result for ten seconds at most. Keyset paging (`id > last`) would cover
both and was not used because the owner asked for `.range()`, and because
`payment_orders` has no single column to key on. Say if it is wanted.

2026-09-19 — Id lists are chunked at 200 as well as paged — The ids travel in
the URL. The phone already chunked; the web did not everywhere. Found while
comparing old and new code against the live book: the web's `fetchPaidByOrder`
given all 530 order ids in one URL came back with NOTHING (the request fails
and that function has always swallowed the failure), where the chunked one
finds the 17 paid orders. The Orders list calls it with the rows on screen, so
whether anyone saw an empty "Received" column depends on how many were showing.

2026-09-19 — What was paged. Web: `buildOutstandingInvoices` and
`fetchPaidByOrder` (aging.ts); `buildStatement` and `buildSalesmanStatement`
(statement.ts); `fetchGrvs`, `fetchApprovedGrvCreditByCustomer`,
`fetchGrvProductReport` (grv.ts); the last-order read in `fetchRoutePriorities`
(planning.ts) — unpaged and newest-first, it would have kept the newest 1,000
orders of the whole book and ranked every customer whose last order was older
as "never ordered"; and in dashboard.ts the 25-month revenue read, both
gross-profit reads, `orderItemCounts`, the payments chart, top customers, the
two confirmed-payment totals and sales by category. Phone: all of Aging.swift;
the two aging reports, the P&L and the GRV report in FinancialReportsView;
the returns on a customer statement; `Grv.productReport`; and
`AppDataManager.fetchOrdersAsync` — the phone's one load of every order and
EVERY order line, which its statements, planning and dashboards are built
from, and whose lines would have passed 1,000 long before the orders did.

2026-09-19 — Nothing about money changed — Same statuses counted, same
confirmed-only rule, same allocation slices, same oldest-first returns, same
ten-second aging cache and the same keys into it. Where a read used to swallow
a failure (the Orders list's received column, the statement's received column,
the GRV list's line values, sales by category) it still does; where it threw,
it still throws. Proven rather than asserted: old and new `aging.ts` were run
side by side, read-only, against the live book — whole book outstanding (529
invoices, AED 1,225,788.87), including settled (530), one customer, one
salesman (155) — and every invoice's total, paid and balance matched.

2026-09-19 — The phone's two aging reports now take "paid per order" from
`Aging.fetchPaidByOrder` instead of each making the same sum themselves from a
single page of allocations and a URL carrying every order id. Same sum, one
place. They still do NOT apply approved goods returns, unlike every other
aging figure in both apps — that is a money rule, it was not asked about, and
it was left alone. Flagged.

2026-09-19 — If Supabase's "Max rows" is ever LOWERED below 1,000, every page
would look short and reads would stop early again. The page size in
`lib/paging.ts` and `Paging.swift` has to come down with it. Raising it is
harmless.

2026-09-19 — NOT fixed, and live today: the product list — `fetchProductsServer`
(lib/products-server.ts) reads `products` in one request ordered by SKU. There
are 1,416 ACTIVE products, so the last 416 by SKU are missing from any full
listing right now (search still finds them, because it filters on the server).
The phone's product load was not checked. Outside what was asked, touches a
different screen on both apps, and wants its own tested change — flagged to the
owner rather than slipped in. Same for the other unpaged reads this change did
not reach: lib/queries/reports.ts, payments.ts and orders.ts on the web; and on
the phone Payments.swift, PaymentsView.swift, SalesView.swift,
ManagerDashboardView.swift and SettingsView.swift.

2026-09-19 — `npm run test:tenancy` still fails on `order_items_safe` and on
nothing else — the same known failure as before (its RUN-ME has not been run).
This change adds no table, view or policy.

## 2026-09-19 — The product list is paged, on both apps

Closes "NOT fixed, and live today: the product list" in the 2026-09-19
section "Reads that grow are paged, on both apps". That section, `lib/paging.ts`
and `scripts/test-paging.mjs` were written on branch
claude/wonderful-heyrovsky-936d2b and were still uncommitted there when this
was done; the helper, its test and the `test:paging` script were copied here
byte for byte so the two branches merge without a difference in them. Both
branches append to the end of this file, so merging them will stop on this
file: keep both sections, that one first.

2026-09-19 — What was wrong, measured — Read-only against the live project
(isdeheipdfmwzmmnnidr): `count: exact` says 1,604 products, 1,416 active. The
one-request read `fetchProductsServer` made returned exactly 1,000 of the
1,416. The 416 missing were the last by SKU, from every full listing built on
it: the Products page once its full list replaced the first screenful, the
"all products" list behind a new order, import-order-lines' SKU matching, the
Drive photo browser, the Settings data sheet, the Excel and PDF exports, the
photographed-order scan's catalogue, and the dashboard's sales-by-category
lookup (which asks for inactive ones too: 1,000 of 1,604).

2026-09-19 — Web: `fetchProductsServer` pages the whole-list read through
`fetchAllPages`, ordered by `sku` then `id` and de-duplicated on `id`. `sku`
is already unique (imports upsert on it), so `id` changes no row's position;
it is there so the ordering is unique by construction rather than by a
constraint this file cannot see. When `opts.limit` is given the read is still
ONE request of that many rows — the first screenful must not wait for the
catalogue — and a `limit` above 1,000 would still be cut to 1,000; nothing
asks for one (the only caller sends 50). The is_active, search and stock-group
filters are the same filters, applied to every page. The column-fallback retry
is the same: any error, on any page, retries the whole read with the columns
that have always been there, and a stock-group filter still throws rather than
being silently dropped. A search or a stock group comes back in one short
page, so they cost one request as before.

2026-09-19 — Phone: `AppDataManager.fetchProductsAsync` was the same single
request — on both its paths, the `products_safe` view and the raw-table
fallback — so the phone's catalogue, and the order screen built from it, had
the same 1,000 of 1,416. Both paths now go through `Paging.fetchAll`, `sku`
then `id`, keyed on `id`. What decides which path is used did not change: any
failure reading `products_safe` still switches the session to the raw table
without cost.

2026-09-19 — No pricing, cost or stock rule changed — Same column lists per
role on the web (MANAGER_COLS / RESTRICTED_COLS), same view-or-table choice on
the phone. Checked rather than assumed: through the new code a salesman
session's 1,416 rows carry no cost and no override figure; a manager's carry
them.

2026-09-19 — Proven read-only against the live database, by running the real
`fetchProductsServer` (not a copy of its query) under Node: active list 1,416
= the database's own count, 1,416 distinct ids, for a manager and for a
salesman; with inactive included 1,604 = count; `limit: 60` returns 60 and
they are the head of the full list; the first 1,000 rows are the same rows in
the same order as the old read returned; search finds the last SKU. The
phone's query shape (is_active, `sku` then `id`, `.range`) was run the same
way against both `products_safe` and `products`: one request 1,000, paged
1,416, count 1,416. The phone itself was not signed in and driven; its build
and unit tests pass.

2026-09-19 — NOT fixed, found while looking, live today because `products`
is already past 1,000:
- Web `lib/job-runners.ts` order import reads every product
  (`id, sku, description, price, cost`) in one unordered request to match
  SKUs: about 600 products, and not predictably which, cannot be matched.
- Web `existingProductSkus` (same file; scan-articles preview and its
  save-time re-check) reads every SKU in one request, so an existing SKU can
  be offered as new. The unique SKU should then refuse the insert — the whole
  batch, not the one row.
- Web `fetchStockSnapshot` (lib/queries/reports.ts) — the stock valuation
  report sums 1,000 of 1,604 products. A money figure that is short today.
- Phone stock report (FinancialReportsView, `products` where active, by SKU):
  1,000 of 1,416, same understatement. It counts active products only where
  the web counts all of them; that difference is older than this and was left.
- Phone `ManagerProductsView` product insights: `products (id, sku)` in one
  unordered request, and `purchases` in one request, so VAC / China / days
  since arrival are blank for products outside the 1,000.
- Phone Settings backup (SettingsView): customers, products, orders, payments
  and expenses are each ONE request. The backup file holds 1,000 of 1,604
  products today and will lose orders at 1,000 (531 now). A backup that is
  quietly not whole is the worst of these.
Each wants `fetchAllPages` / `Paging.fetchAll` with `.order("id")`, and its own
check. Not slipped in here: the owner asked for the product list and a report.

2026-09-19 — Customers: 355 rows, nothing wrong today. Whole-table reads that
will need paging before 1,000: web `fetchCustomers` (ordered by `name`, which
is not unique — it needs `id` as a second key when paged), `nextCustomerCode`
(reads every code to find the highest; past 1,000 it could offer a code
already in use), the order-import job's customer lookup, `fetchRoutePriorities`'
customer read, and the customer form's group-name list; phone
`fetchCustomersAsync` (by `name`) and the Settings backup above. Reads filtered
by an id list (`.in("id", …)`) are bounded by the list and are chunked where
the list can be long; product and customer imports already chunk at 500.

2026-09-19 — `npm run test:tenancy` fails on `order_items_safe` and on nothing
else — the same known failure; its RUN-ME has not been run. This change adds
no table, view, policy or column.

2026-09-19 — This Mac's `xcode-select` points at the Command Line Tools, so a
bare `xcodebuild` refuses to run. Changing it needs an administrator password
and is a system setting; builds were run with
`DEVELOPER_DIR=~/Downloads/Xcode.app/Contents/Developer` instead. With
`-quiet`, Xcode 27.1 prints "error: the following command failed with exit
code 0" beside ordinary deprecation warnings in files this did not touch; the
build exits 0 and produces Billing.app.

2026-09-19 — Scope for "make the app fit for the iPhone Duo" — There is no
spec section naming the foldable iPhone Duo, so per rule 2 I stopped and
asked before building anything. The owner asked for everything possible:
both layout adaptation (existing screens reflow when the fold changes) and
behavior fit for a device whose usable width changes at runtime, not just a
cosmetic pass. Scope is the iPhone app only (Billing/Billing/); the web app
has no foldable-equivalent surface. Inventory taken before any change: no
`UIScreen.main`, no `AppDelegate`/`UIApplicationDelegate`, no orientation
API usage anywhere — the app is already pure SwiftUI scene lifecycle, which
is the hard part of foldable readiness and was already done. `horizontalSizeClass`
already drives the phone/pad-style layout switch in ManagerDashboardView,
SalesmanDashboardView, WarehouseDashboardView, SalesView, and ~15 other
files, and is a live environment value, so those should already adapt when
the Duo unfolds (compact -> regular) without changes. Concrete gaps found,
being fixed as separate small steps rather than one large change: (1)
`AppPlatform.isMac` in Constants.swift is idiom-based and won't flip on
unfold since `UIDevice.current.userInterfaceIdiom` stays `.phone` on a
folded/unfolded iPhone — two call sites in ManagerDashboardView gate wide
layout on it instead of on sizeClass; (2) 14 sheets still use the deprecated
`NavigationView`; (3) AppNavigation's sidebar is pinned to 64/224pt and
won't use extra unfolded width; (4) several report/table views
(FinancialReportsView, SalesView, ManagerDashboardView, AppNavigation,
ManagerProductsView) size columns with fixed pixel widths instead of
proportionally, so they won't use the extra width either. Working through
these one at a time per the "small steps, report, wait" rule rather than as
one sweeping change.

2026-09-19 — Duo readiness step 1: NavigationView -> NavigationStack (iPhone
app) — Migrated all 14 `NavigationView { ... }` sheet/full-screen-cover roots
to `NavigationStack { ... }` (AddCustomerSheet, AddArticleSheet, AIScanView,
ArticleDetailSheet, ManagerProductsView x2, ManagerCustomersView,
ManagerDashboardView x4, NewOrderView, SalesmanOrdersTab, SalesView). Checked
every site first for `NavigationLink`, `.navigationViewStyle`, `EditButton`,
and double-wrapping before changing anything — all 14 were self-contained
sheet roots with only `.navigationTitle`/`.toolbar`, so this is a behavior-
identical rename, not a layout change. `NavigationView` forces single-column
even on a wide unfolded screen; `NavigationStack` doesn't carry that
constraint (this app already hand-rolls its own sidebar for wide layouts
rather than using NavigationSplitView, so no further change follows from
this by itself — this step only removes the deprecated/legacy-behavior API).
Found `ArticleDetailSheet.swift` has zero call sites anywhere in the
codebase while checking this — dead code, left alone since removing it
wasn't asked for.

2026-09-19 — Duo readiness: closing out the inventory, most items were false
positives — Checked the remaining candidates from the 2026-09-19 inventory
before changing anything else: AppNavigation's 64/224pt sidebar is a
standard fixed-width nav rail (same pattern as Finder/Mail), not a bug.
ManagerDashboardView's two `AppPlatform.isMac` gates already fall back to
reasonable single-column layouts on unfold (one of the two already branches
on sizeClass separately for a stacked layout; the other's plain list isn't
broken, just less differentiated). The fixed-pixel table columns in
FinancialReportsView/SalesView/ManagerDashboardView/ManagerProductsView all
sit inside `ScrollView(.horizontal)` with one flexible text column already
absorbing extra width — unfolding already shows more columns with zero
changes; making them proportional would look worse, not better. Net result:
the only real change from this pass was the NavigationView -> NavigationStack
migration (already done, build-verified with `BuildProject`). Not making
further changes rather than manufacture busywork against a codebase that
was already close to Duo-ready.

## 2026-09-19 — Approving from the Inbox, and telling the manager there is something to approve

2026-09-19 — Every request in the Inbox has an Approve button on its own row —
Owner's request: "all requests. in the inbox add an approve request button."
An order edit request and a pending goods return used to be rows that only
opened the order or Payments; the customer-change request already had its two
buttons. Approve on an edit request is the same call as "Grant edit" on the
order (`/api/orders/grant-edit`, manager-only on the server); on a return it
is `approveGrv`, the same one Payments uses. The rest of the row still opens
the order or Payments, which is where Deny, the products and the amount live —
Rejected: a Deny beside it. It was not asked for, and turning an edit request
down is one tap away on the order.

2026-09-19 — A return raised at collection can be approved from the Inbox
before its products are entered — The 2026-09-18 entry says the manager opens
it, enters what came back, and approves. That order is no longer forced: the
owner asked for approval on all requests, Payments already approved from its
list without opening the return, and `saveGrv` corrects the lines of an
approved return and moves stock by the difference. What is lost if nobody goes
back is the products on the GRV product report, not the money — the credit is
the agreed `amount` either way.

2026-09-19 — "Apply" on a customer-change request now reads "Approve" — One
word for one act across the three kinds of request. Nothing about what it does
changed.

2026-09-19 — Raising a request notifies every active manager and admin — An
edit request, a customer change and a goods return each waited for a manager
to happen to open the Inbox; none of the three produced a notification. They
now do, from the functions that raise them (`requestEdit`,
`requestCustomerChange`, `createGrv`, `createGrvRequest`) rather than from the
screens, so a second screen raising the same request cannot forget to. Same
rule as the order notifications: best-effort, never undoing the request, and
never sent to the person who raised it. No database change — staff could
already write a notification for a colleague, which is how order handovers
reach the salesman.

2026-09-19 — SUPERSEDED the same day by "The admin decides which actions need
approval", below; the owner asked for it next.
2026-09-19 — Not built yet: the admin switches for which actions need a
request — The owner asked for them in the same message. Switching a request
off means a salesman or the warehouse writes what only a manager can write
today (the customer record, an approved order's stock, a return's approval),
and that is decided by the database's policies, not by hiding a button. It
needs its own RUN-ME SQL and the owner's answer on which actions are on the
list, so it is a separate step.

## 2026-09-19 — The admin decides which actions need approval

2026-09-19 — Three switches, because there are three requests — Owner's
request: "in the settings of the admin. He can enable and disable which all
features are needed to be requested and not requested." The app raises exactly
three things as a request to a manager: a customer change, the warehouse
reopening an approved order, and a goods return. Those are the list. Order
approval itself (pending → accepted → approved) is not on it: that is the
pipeline, not a request, and approving is what issues the invoice number —
Rejected: a generic "permissions matrix" of every action per role. Nobody
asked for it and every cell would be a new way to get the money wrong.

2026-09-19 — The switches live in `app_settings` and default to ON — Three
booleans (`customer_changes_need_approval`, `order_edits_need_approval`,
`goods_returns_need_approval`) on the one settings row, beside
`delivery_enabled`, which is the same kind of answer. ON is today's behaviour,
so running RUN-ME-26 changes nothing by itself, and an app that cannot read
the columns treats everything as needing approval. A missing setting must
never quietly remove a check.

2026-09-19 — The database enforces each switch; the apps only choose which
call to make — Hiding "Request edit" and showing "Reopen" would be a button
the database refuses, or worse, one it does not. So: customers get two extra
policies that match only while that switch is off; reopening an order and
finalising a return are `security definer` functions that check the switch,
the caller's role or authorship, and the row's state, then move stock and
status in one transaction. Functions rather than wider policies for those two
because RLS cannot limit a salesman to one column of `products`: a policy that
let them put stock back would let them change a price — Rejected: doing the
non-manager path in a Next.js route with the service key. The phone talks to
the database directly and would have needed its own copy.

2026-09-19 — Only an admin can change them, and a trigger says so — The owner
put it "in the settings of the admin". Managers can already update
`app_settings` (delivery step, theme) and RLS cannot tell columns apart, so a
before-update trigger refuses a change to these three from anyone who is not
an admin. The service role passes: it is the server and the import tools.

2026-09-19 — With returns switched off, a return is final for whoever raises
it, manager included — The function lets the person who raised a pending
return finalise it, whatever their role. A manager raising a return and then
approving their own request, with approvals switched off, would be ceremony.
`approved_by` records that same person: nobody else looked, and the column
should not pretend somebody did.

2026-09-19 — A return that cannot be finalised falls back to a request — If
the switch is off but the function is refused or missing, the return stays
pending and the managers are notified, exactly as when the switch is on.
Nothing is lost and nothing is credited that the database did not agree to.

2026-09-19 — Requests already waiting when a switch goes off stay in the
Inbox — Switching a request off changes what happens to the next one. The
ones already raised still need their Approve; applying them silently because a
setting changed would be the app deciding something a manager had not.

2026-09-19 — The order screen's own edit-request notification is gone —
It wrote "Edit requested / Warehouse requested to edit an approved order" to
every manager from the button's click handler. `requestEdit` now sends the
notification (with the invoice number and the customer), so the handler's copy
would have been a second one for the same event.

## 2026-09-19 — The phone's side of Inbox approval and the approval switches

2026-09-19 — On the phone each pending return is now its own Inbox row — It
was one summary line ("Check Reports → GRV to review") with no action. An
Approve button needs a return to belong to, so the line became rows carrying
the customer and the amount when there is one. The rows are not tappable
beyond Approve: the old line opened nothing either, and navigation there was
not asked for.

2026-09-19 — The phone keeps the requester's note on a customer change — The
web has no such note. Rather than drop it or send two notifications, the note
becomes the notification's body ("<who>: <note>"); the title matches the web.

2026-09-19 — The phone's salesman "Request Edit" still always goes to a
manager — The web only gives that button to the warehouse, and
`reopen_order_without_approval` accepts the warehouse or a manager. The phone
also lets a salesman request an edit (SalesmanOrdersTab). With order edits
switched off that request is unchanged: a salesman putting stock back and
clearing an invoice's totals on their own is a wider permission than the owner
described, so it is left for the owner to decide rather than assumed.

2026-09-19 — The phone's `updateCustomer` now checks the write took — With the
customer switch off a salesman writes customers directly, and a write the
database declines reports success with nothing changed. Without the check it
would look saved until the next sync. Rollback only; no new message.

2026-09-19 — The phone says On/Off where the web says Ticked/Unticked — Its
controls are switches, not checkboxes. Every other string is the web's.

## 2026-09-21 — Picking on the phone un-ticked itself

2026-09-21 — The phone's writes to `order_items` now ask for nothing back
(`return=minimal`) — The Supabase Swift library asks for every column back
after an update or delete. Staff logins are not granted `unit_cost`
(RUN-ME-4), so the database refused the whole write; the phone logged that to
its debug log and nowhere else, and the 2-second refresh on the picking screen
then replaced the tick with what the server had — no tick. Four writes were
affected: the tick itself, removing a line, saving a stock-capped quantity at
approval, and emptying an order from the Trash. It is the same trap that
emptied the product list (WHAT-CHANGED §1) and that the phone's importer
already avoids — Rejected: routing the phone's ticks through the web's
/api/orders/update-picked-qty, which would make picking depend on the web app
being deployed and reachable from the warehouse floor, and would not fit
OfflineOrderQueue, which replays whole orders; rejected granting `unit_cost`
back, which undoes the cost lockdown.

2026-09-21 — A line the database refuses is now reported, not only logged —
`syncOrderItemsInDB` still attempts every line, then throws the first refusal,
so `updateOrder` answers false and the picking screen says "Could not save the
pick" with the database's reason. This is the 2026-09-12 rule ("a rejection by
the database is reported") applied to the lines as well as the header. A lost
connection is still queued, not reported.

## 2026-09-21 — Recently deleted

2026-09-21 — The Trash in Orders is now "Recently deleted", and for a manager
it also lists rejected orders — Asked for by the owner: a manager who deletes
or rejects the wrong order should find it in one place. Restore on a rejected
order is the existing Resubmit (back to Pending, `rejected_at` cleared), so
there is one un-reject rule, not two. Only the label changed; the i18n keys
and the phone's Account → Trash (local drafts, a different thing) did not —
Rejected: moving rejected orders out of the Rejected section, which is where
a salesman fixes and resubmits their own and was not asked to change (rule
1); rejected a new `restore` route for rejections, which would duplicate
Resubmit.

2026-09-21 — A salesman's Recently deleted is unchanged — It still shows only
the orders they deleted. Their rejected orders are already in front of them
in the Rejected section with Resubmit.

## 2026-09-21 — Removing a line after the order is accepted

2026-09-21 — A manager or the warehouse may remove a line while the order is
waiting, picking or packed — Asked for by the owner; the stages and the two
roles were proposed and confirmed. Stock is only deducted at approval, so at
these stages the row simply goes and the totals are recalculated; nothing has
to be put back. From approval on the rule is unchanged: the edit-request flow,
which reverses the stock first. Draft/pending is unchanged too (own order, or
a manager) — Rejected: allowing it at any stage, which would change an issued
invoice and leave its stock deducted; rejected giving it to the salesman after
acceptance, which was not asked for.

2026-09-21 — After acceptance the web removes the line with the admin key,
after checking role and stage in the route — The warehouse holds no write
privilege on `order_items`; its picks already go this way
(update-picked-qty). A delete the row-level rules decline reports success
with nothing removed, which is the failure this avoids.

2026-09-21 — The phone's "Remove from order" is now limited to the same
stages — It was offered on the picking screen at every stage, to warehouse
and manager. It had never worked: the delete was refused for the same reason
the ticks were (see above). Fixing that write would have let a line be taken
off an approved or delivered invoice with its stock still deducted, so the
button now appears only while the order is waiting, picking or packed. This
narrows what the screen offers, not what anyone could actually do.

## 2026-09-21 — Adding a line after the order is accepted

2026-09-21 — Adding follows removing: a manager or the warehouse, while the
order is waiting, picking or packed — The owner asked for "ability to add
items on an order" straight after confirming the rule for removing them, so
it is one rule in both routes, not a second one. The line is priced by
`resolveLinePrice` exactly as before, and deducted at approval with the rest.
Quantity and price edits were NOT widened: nobody asked, and the warehouse
changing a price is a different permission.

2026-09-21 — On the web, adding more of an article whose line is already
ticked takes the tick off — A picked line bills its picked quantity, so the
extra boxes would otherwise never be billed; and nobody has picked them yet.
The phone was left as found: there the same action raises the picked
quantity and the line stays ticked, because its sync never flips a pick
without an explicit tick. The two disagree on that one case; changing the
phone's sync for it was judged riskier today than the disagreement.

2026-09-21 — The phone's "Add article" on the picking screen is limited to
the same stages — Same reasoning as "Remove from order" above: it was offered
at every stage, including on approved and delivered invoices.

## 2026-09-21 — No discount unless a manager gives one

2026-09-21 — The price rule is now: a price a manager states > the customer's
old price > list. The customer's remembered whole-order discount is gone from
it — The owner: "there should be no unnecessary discounts. The manager adds a
discount on the products he wants", and, asked for the order of things, "list
price, then the old price, and then if any discount is applied on that
specific product or the complete order". A manager's order discount used to
be saved to `customer_discounts` and then taken off every later order for
that customer, a salesman's included, with nobody choosing it. This REPLACES
rule 3 of the 2026-09-18 "One rule, `resolveLinePrice`" decision. Both apps.
The live table held 0 rows when this was done, so no customer's prices moved
— Rejected: keeping the remembered discount as a pre-filled suggestion in the
manager's field, which shows a discount that is not applied; rejected
dropping the old price too, which the owner explicitly kept.

2026-09-21 — The manager's order discount belongs to the order it is given
on — It is no longer written to `customer_discounts` or read back on the
customer's next order, on either app. The table and its rows are left alone.

2026-09-21 — Only a manager or admin changes a line's price, and the server
enforces it on the web — Asked and answered ("No, manager only").
`/api/orders/update-item` refuses `unitPrice` from anyone else, and
`/api/orders/create` does not read a non-manager's prices at all: it prices
each line itself from the old price or the list price. The new-order sheet
and the order's line table show a salesman the price as text. A price written
on an imported or scanned document counts only for a manager. This narrows
the 2026-09-04 "a price written on the document wins" decision to managers —
Rejected: trusting the form, which is where a salesman's lower price came in
and printed on the invoice as a discount.

2026-09-21 — Known limit: on the phone this is enforced by the screens, not
the database — The phone writes `order_items` directly, so a salesman's price
is whatever the app sends. Its price field was already manager-only. Closing
that properly needs a database trigger that refuses a non-manager's
`unit_price` change; not written, because it has to let the phone's own
order creation through and deserves its own step.

2026-09-21 — The phone's order-wide discount was already manager-only — The
owner chose "Manager only"; `NewOrderView` already shows it only to
`isManager`. An admin does not get it there (2026-09-18 note) and that was
not widened.

## 2026-09-21 — The billing date becomes its own column, and a manager can change it

2026-09-21 — `orders.billed_at` replaces `updated_at` as the billing date
(RUN-ME-27) — The owner asked for the date on an order to be changeable "like
the salesman", and chose the billing date over `created_at` when shown that
sales, aging and statements read the former. This is the column the
2026-09-04 note said would end "that whole class of accident"; it is now
asked for. Every reader moved: sales and dashboard figures, reports, aging,
statements, the Invoices page, the invoice PDF/Excel and their file names,
and `fetchOrders`' from/to window — Rejected: letting a manager write
`updated_at` directly, which the next edit of any kind would overwrite.

2026-09-21 — It is stamped when the status changes, not once at approval —
That is when the billing date effectively moves today, and
`reports_from_status` defaults to `delivered`, so stamping once at approval
would move every order delivered in a later month than it was approved into
the earlier month. A note, a PO number or a line edit no longer moves it.
Proposed to the owner in those words and accepted.

2026-09-21 — A date set by hand sticks (`billed_at_manual`) — Otherwise the
manager's correction is undone by the next status change. The trigger sets the
flag whenever `billed_at` itself is written, and refuses that write from
anyone but a manager, an admin or the service role. Consequence: the web only
sends `billed_at` when the manager actually changed it, and the phone writes
it as its own small update, never in the whole-header write it makes on every
tick — either would mark every order as hand-dated.

2026-09-21 — One helper decides the column, and rows always carry
`billed_at` (lib/billingDate.ts) — Until RUN-ME-27 is run the column does not
exist and PostgREST refuses the whole request. The helper probes once, and
readers select `billed_at:updated_at` — PostgREST's rename — so the code
below the query reads one name either way. "Missing" is re-checked every five
minutes because a server instance outlives the moment the SQL is run; "there"
is never re-checked. Verified read-only against the live database: the probe
answers 42703 and the renamed select works — Rejected: the select-then-retry
used elsewhere, which at ~25 call sites is 25 copies of the same fallback.

2026-09-21 — NOT changed: the Date column on the Orders list still shows
`created_at` — The owner asked for "the date on orders" to be changeable, and
the list shows when an order was written, which is not the date that was made
editable. Switching the list to the billing date changes what every row shows
and how the list reads against its sort, so it is asked, not assumed.

2026-09-21 — FOUND while checking the fallback: every order was re-dated on
2026-09-19 — One update at 15:56:46.501482 UTC stamped `updated_at` on 537 of
558 orders, all delivered imported invoices with no status history. All 558
orders therefore carried a September 2026 billing date: "sales this month" was
every sale on record and nothing was overdue. It is the 2026-09-04 accident
again. The cause was not found — no RUN-ME file, script or route does a bulk
update of orders. RUN-ME-27 repairs it before filling `billed_at`, by
RUN-ME-11's rule (last status change, else `created_at`), and puts
`updated_at` right too because the deployed web app and the phones in the
field still read it. It also lists any other moment many orders share, leaving
out exact-midnight dates: imported invoices are dated at midnight and up to 13
share one, which is real.

## 2026-09-21 — Multi-select on the Orders list

2026-09-21 — Manager and admin can tick several orders and delete them
together; Delete is the only bulk action — Asked for as "select options" for
the manager; asked which actions, the owner said continue on the suggestion
of Delete alone. Accept and Reject in bulk were not built: each is a decision
about one order. While selecting, tapping a row ticks it instead of opening
it, in every list on the page.

2026-09-21 — A bulk delete is the single delete, once per order, in turn —
Same route, so each order's stock goes back and its payments are released
exactly as they would alone, and one refusal does not stop the rest; the
count that failed is reported — Rejected: a bulk route, which would be a
second copy of the three-consequence delete to keep in step.

2026-09-21 — Selection reaches the lists through React context — Three
components sit between the page and a row (Section, PaginatedOrderSection,
OrderList); a prop through each for one feature was the alternative.

### The phone's side of the billing date (logged here; the iOS project has no log of its own)

2026-09-21 — `Billing/BillingDate.swift` is the phone's copy of
lib/billingDate.ts, and `Order.revenueDate` is now `billedAt ?? updatedAt ??
date` — All ~31 report sites and the statement already went through
`revenueDate` (2026-09-05), so that one line moved them. The aging and the
financial reports name their columns, so they ask `BillingDate.column()`
first, exactly as the web does. The main order list selects `*` into a
Codable, so an absent column just decodes as nil and needs no retry; one row
that carries a `billed_at` proves the column exists (it is NOT NULL).

2026-09-21 — On the phone the Billing date row is hidden until the column
exists; on the web it is shown greyed out — The web already greys out the PO
number before its migration, so it follows that. The phone's editor has no
such pattern and a control that cannot work is worse than none. Manager and
admin only, in ManagerOrderEditorView's customer card.

2026-09-21 — The phone writes the billing date BEFORE the rest of a save, as
its own update — A Save that also changes status would otherwise stamp the
date first and then have it overwritten by hand; written first, the status
change finds a hand-set date and leaves it. It is written only when the day
differs from the day the sheet opened with, so a date that moved underneath an
open sheet is not written back as hand-set. The old time of day is kept; noon
UTC where there was none.

2026-09-21 — Known limits on the phone, not changed — (1) adding to a ticked
line raises the quantity from what the line SHOWS (the picked quantity), the
web from `ordered_qty`; they differ only if the two already differed. (2) If
the un-tick fails on a dead connection, the offline queue replays whole
orders, which never flips a pick, so the tick survives on the server until
un-ticked again. Both are the existing queue and sync rules.

### The phone's multi-select and invoice dates (logged here; the iOS project has no log of its own)

2026-09-21 — On the phone, multi-select is on the manager's All Orders tab
only — That tab lists every order with a status filter, which covers the ask;
New Orders, Warehouse and Delivery have their own tap behaviours. The Delivery
tab is the same view with a preset status, so Select is hidden there. Same
rules as the web: manager and admin, Delete only, `OrderTrash.delete` once per
order in turn, both counts reported. Ticks survive a search or filter change
as on the web, so the count and the confirmation always show the true number.

2026-09-21 — The phone's invoice now prints the billing date, and a real due
date — Its PDF and Excel printed the day the order was WRITTEN as Inv Date and
again as Due Date. The web prints the billing date and that date plus the
customer's overdue-threshold days (90 where there is none). With the billing
date now editable, a manager who corrected it would have got two different
invoices for one order from the two apps. Layout and wording untouched; the
file name's month follows too. This changes a document, so it is flagged to
the owner — Rejected: leaving it, since an invoice whose due date equals its
invoice date was never right.

## 2026-09-22 — The Orders list shows the billing date

2026-09-22 — The Date column on the Orders list, and its newest/oldest sort,
use the billing date on both apps — Asked for ("yes, show the billing date")
after being flagged on 2026-09-21. Sort and column change together so the list
reads in the order it is sorted. `created_at` is no longer shown anywhere on
the list; it remains the order's own field. Consequence until RUN-ME-27 is
run: the column shows `updated_at`, which today is the 2026-09-19 re-stamp for
every delivered order — the same wrong date sales and aging already use, and
the file fixes all three at once.

2026-09-22 — FOUND: RUN-ME-27 was reported run but nothing from it reached
the database — No `billed_at`, no `billed_at_manual`, and the 537 re-stamped
orders unchanged, checked read-only. RUN-ME-26's columns are absent too. The
SQL editor must have refused something; the owner has been asked for the
message. The apps keep working on `updated_at` in the meantime, by design.

## 2026-09-23 — RUN-ME-27 repairs any mass re-stamp, not one moment

The Sales page showed AED 1.2m sale for September. Read against the live
database: the 537 imported, delivered invoices were re-stamped a third
time, at 2026-09-23 17:47:33 UTC, and RUN-ME-27 still has not been run
(no `billed_at` column). Nothing in this repo bulk-updates orders; the
cause is outside the code again. RUN-ME-27's repair looked for the exact
2026-09-19 timestamp and would now have repaired nothing, so it matches
any non-midnight `updated_at` shared by more than 20 orders instead. On
the live data that is exactly the 537 (the next-largest shared moment is
5). No app code changed: the Sales page already filters to this month —
it was fed wrong dates. The low Total GP (AED 1,665) is correct-ish: the
imported invoices have no line items, so only the app's own orders carry
GP.

2026-09-23 — RUN-ME-27 confirmed on the live database: `billed_at` present,
no re-stamped group left (largest shared date is 13 orders at midnight — real
invoice dates), 49 of 558 orders dated September (AED 64,577 before status
filtering), down from all 558.

## 2026-09-25 — The per-line SUBTOTAL column is gone from every invoice

Owner's request: "Remove the subtotal column". Removed from all four
places it was printed — web invoice PDF (`lib/pdf/invoice.ts`), web Excel
download (`app/api/orders/excel/route.ts`), and the phone's PDF and Excel
exports (`OrderPDFExporter.swift`, `OrderExcelExporter.swift`). The column
was NET PRICE minus VAT, which nobody reads off an invoice. The freed width
goes to DESCRIPTION, so long product names wrap less. The footer's
"Subtotal without VAT" total is a different thing and stays. In the phone's
Excel (an HTML table), the header blocks' spans were each narrowed by one
(Ship To, Payment Terms, Company signature, the footer spacer) so the grid
still lines up at 10 visible columns plus the 3 hidden cost columns.

Same day, web invoice PDF only: a light rule (the existing `LINE` grey,
0.4pt) now runs between every column and down both table edges, and each
heading takes its column's alignment — figures (QTY → NET TOTAL) and their
headings are right-aligned, text columns left. The phone's PDF already had
both (every cell stroked, headings aligned per column); its strokes are thin
black and shared with the statement PDF, so they were left alone rather
than restyled without being asked.

## 2026-09-25 — A manager changes an order at any stage; stock follows

Owner's decision, replacing the 2026-09-21 rule that an approved order is
changed only through the edit-request flow. The owner was told it means an
invoice already handed to a customer can differ from the one in the system,
and chose it anyway. A manager or admin may now change quantity, price and
discount, add or remove lines, pick or unpick a line, and rearrange the
lines, at any status except cancelled (in the trash — restore it first).

All of it goes through one database function, `manager_edit_order`
(scratchpad/RUN-ME-28), on both apps, so the lines, the stock and the
totals move in one transaction or not at all. Before approval only lines
and totals change (approval deducts as before). From approval on
(approved, edit_requested, delivering, delivered) the shelf moves by the
difference. A raise the shelf cannot cover is refused rather than clamped:
the stock trigger floors at 0, so clamping would lose count of what was
taken and a later reversal would put back stock that never existed.

- Order-wide discount: `orders.discount_amount`, AED, numeric — the same
  unit as subtotal/vat_amount/total on the same row and as
  payments.discount_amount. Rule 6 says integer minor units; this
  database stores AED numeric everywhere, and one row mixing units is the
  worse hazard. Taken off before VAT; `subtotal` is stored net of it, so
  every report reading subtotal/total is already right.
- Line order: `orders.line_order uuid[]`, not a position column on lines.
  The web reads lines through `order_items_safe`, whose definition is only
  in the live database; adding a column to it means rewriting the view
  that hides cost, unseen. Unlisted lines sort after listed ones.
- Unpicking after approval makes the invoice fall back to the ordered
  quantity, so unpicking a short-picked line takes the difference off the
  shelf — the same rule as any other quantity raise.
- A new line on an order at packed or later is saved as picked at its
  quantity, so the invoice shows it.

2026-09-25, web side of the above:
- The four line routes (update-item, add-item, remove-item,
  update-picked-qty) keep their rules for salesmen and the warehouse. For a
  manager or admin they call manager_edit_order first; if the database says
  the function does not exist (RUN-ME-28 not run) they fall back to the
  rules from before, so nothing stops working in the gap. Unpicking,
  rearranging and the order discount have no "before" and say the database
  needs updating. A new route, /api/orders/manager-edit, carries those last
  two.
- Adding an article a picked line already has: past picking the line stays
  picked at the higher quantity (the invoice bills the picked figure);
  before that the tick comes off and the warehouse picks it again, as it
  always has.
- A manager editing a quantity edits the billed figure: the picked quantity
  if the line is picked, else the ordered one (the database's rule). The
  cell shows that figure, with the ordered one struck through beside it
  when they differ.
- The picking sort (unpicked first / article / rack) now applies only while
  picking, where its control is shown. Elsewhere it silently reordered the
  lines, which would have hidden any arrangement. Rearranging is offered
  outside picking only, for the same reason; while picking, the sort wins.
- The screen's totals: Subtotal is the lines before the order discount,
  then the discount, then VAT and total. recalcOrderTotals and the
  approval both take the discount off before VAT, like the database does.

## 2026-09-26 — Excel order import dropping items

2026-09-26 — The bulk order import (Orders → Import, `importOrders` in
lib/job-runners.ts) reads the catalogue a page at a time, ordered by `id` —
It was the first item on the 2026-09-19 "NOT fixed" list: one unordered
request, capped at 1,000 of the 1,624 products, so about 600 SKUs (not
predictably which) were reported unknown and their lines left out of the
imported order. Proven read-only against the live database: the new read
returns 1,624 rows, 1,624 distinct. Inactive products are still matched by
this import, as before — unchanged.

2026-09-26 — The product search quotes what was typed — PostgREST reads `(`,
`)` and `,` inside an `or()` filter as its own syntax, so typing
"GBA (white glove)" found nothing and the six SKUs with brackets
(GBA (white glove), T10 (2PCS), T20 (2PCS), XB-8161(T10), XB-8793 (T30),
XB-8131(2PC) -- T20) could not be found by their full code. The value is now
wrapped in double quotes with `\` and `"` escaped. Checked live through the
real `fetchProductsServer`: each of those codes finds its product; "gba",
"HT510-A" find what they did before; a stray `"` or `,` returns no rows
instead of breaking the filter. Web only — the phone filters its loaded
catalogue locally and has no bulk order import.

2026-09-26 — NOT changed, owner to decide: 186 of 1,624 products are
inactive, and the new-order search and the in-order "Import items" sheet only
offer ACTIVE products, while the bulk import matches inactive ones too. Also
still open from 09-19: `existingProductSkus` (scan-articles) reads SKUs in one
capped request, and `importOrders`' duplicate check reads pending orders'
lines in one request (can miss a duplicate past 1,000 lines; never drops a line).

## 2026-09-26 — Which Supabase files are actually applied

2026-09-26 — Checked the live database rather than trusting the note, and the
note was wrong — A session memory said RUN-ME-26 and 27 were outstanding and
said nothing about 25. Probing the schema showed the opposite: 26 and 27 were
long since applied, and 25 was the one missing — the file the shipped
discount-and-returns code depends on. Because the app degrades rather than
failing when a column is absent (it asks without it), a discount taken at
collection had been recorded as zero with nothing said. The lesson is the
cheap one: a two-second schema probe beats a written note, and the note is
only as fresh as the last person who edited it.

2026-09-26 — RUN-ME-24 has still not taken effect, and it is the file, not
the database — `order_items_safe` still lets an anonymous insert past the
privilege check while `products_safe` refuses it correctly. The two are
revoked identically in RUN-ME-24, so a run that half-worked is not possible;
the file has not run here. Nothing is exposed by it in the meantime — the
view has no INSTEAD OF trigger, so Postgres refuses the row on its own — but
both views run as their owner, so the privilege must not stay.

2026-09-26 — `supabase/migrations/20260921120000_grant_order_items_privileges.sql`
is NOT the cause, checked — It grants on the base `order_items` table to
`authenticated`, which is a different object and a different role from the
`order_items_safe` view and `anon`. Ruled out rather than assumed, because a
file with that name is the obvious suspect.

## 2026-09-26 — The tenancy check was crying wolf, and RUN-ME-24 was fine

2026-09-26 — CORRECTS the entry above: RUN-ME-24 had taken effect; the check
was unsound — `npm run test:tenancy` reported `order_items_safe` as writable
by an anonymous caller. It was reading Postgres code 55000, "cannot insert
into view", as evidence that the privilege was present. Postgres raises 55000
while REWRITING the statement, which happens before it checks anybody's
privileges, so the code carries no permission information at all.
   Settled by experiment rather than argument: the same insert with the
SERVICE-ROLE key — which holds every privilege in the database — came back
with 55000 as well, while `products_safe` answered 22P02 for the service key
and 42501 for the public one. A view that refuses the service-role key is
refusing everyone. The check now treats 55000 as "refused (takes no writes at
all)" and passes for the first time, with 25 tables refusing an anonymous
read.

2026-09-26 — Consequence worth stating plainly: this check called a
non-problem a problem for two weeks, and was quoted as an outstanding item in
several reports and commit messages. A security check that cannot be trusted
is worse than none, because the noise trains people to skip it. The read
probe — the half that would catch data actually coming out — was sound
throughout and always passed.

2026-09-26 — What cannot now be known: whether RUN-ME-22 alone would have
been enough — Its theory, that revoking from `anon` leaves a grant held by
`PUBLIC` standing, is correct in general, and RUN-ME-24 revokes from PUBLIC
as well. But the evidence used at the time to say 22 had failed was the same
unsound 55000 reading. RUN-ME-24 is applied and the privileges are right, so
this is history rather than an open question.

2026-09-26 — A manager could not remove a line (order 4480, GLT2832PNK); the
screen said only "Couldn't remove that line". The server's own reply was
`invalid input value for enum public.user_role: "admin"`. manager_edit_order
(RUN-ME-28) checked `current_role_is('manager') or current_role_is('admin')`;
the enum has no 'admin' (RUN-ME-17), and Postgres converts the literal before
running anything, so the check failed for everyone and every manager edit
through that function has been refused since RUN-ME-28 ran — web and phone.
RUN-ME-26 (approval settings) and RUN-ME-27 (billing date set by hand) had
the same words. Fixed with RUN-ME-29, which uses current_user_is_admin()
(RUN-ME-17) instead. It rewrites whatever live functions still say
current_role_is('admin') from their own live definitions, not from our
files, because our files are not a reliable copy of the live database (the
Edited stamp column is edited_by_id live, edited_by in RUN-ME-19). The enum
is still left alone, as RUN-ME-17 decided. RUN-ME-26/27/28 were corrected
too, so running any of them again cannot bring it back.

2026-09-26 — Not fixed, noted: friendlyError hides any database message it
does not recognise behind the caller's generic line, and that is why this
took a live request to diagnose. Also noted: stampEdited in
lib/orders-server.ts writes `edited_by`, which does not exist live
(`edited_by_id` does), so edits by a salesman or the warehouse never get the
Edited pill. Both are reported to the owner rather than changed here.

## 2026-09-26 — The order discount applies to the whole order

2026-09-26 — Owner: "full order discount. applies generally to all products
when done." Asked which of the two order-wide discounts was meant, the owner
answered "Both", so this is done in three steps: the web's new-order screen
(this entry), the phone's new-order screen, and a % on an order already
written. The AED lump sum on an existing order stays.

2026-09-26 — On the web's new-order screen the manager's order % is applied
on top of each line's own price, every time the cart is priced, instead of
being written into the lines once — It used to reset the lines present at the
moment it was set to catalogue price × %, so a product added afterwards (by
hand, import or scan) went out at full price, and "Use last prices" or a
typed price silently removed it. Asked what a typed price should do, the
owner: "the price is changed then the discount is effected on top of the
changed price". The line keeps the pre-discount price in its price field;
the price it charges is shown beneath it and is what is sent to
/api/orders/create. The "100% = no discount" convention is kept. The % takes
effect on blur, as before, so a half-typed figure never reprices the cart.

2026-09-26 — Consequence: an order % now also comes off a customer's old
price, where before it replaced it with catalogue × %. That is what the
phone's slider already did (2026-09-18 note), so the two apps now agree on
this screen.

2026-09-26 — Step 2, the phone's new-order screen (`NewOrderView`) — It
already discounted a product added after the % was set, but re-applying the
% repriced every line from its old or list price, throwing away a price the
manager had typed, and a price typed after the % (or an Excel-imported line,
or "Use last prices") went out undiscounted. Now each line's pre-discount
price is kept by line id (`basePrices`) and the % comes off it on every path:
added, imported, typed, Disc % per line, last prices, and changing the %
itself. The price field shows the pre-discount price; what the line charges
is shown beneath it while a discount is set. The phone's "% off" field and
the web's "100% = no discount" field are left as each app had them.

2026-09-26 — The phone's local `Order.discountAmount` (shown as "Original
subtotal / Discount" on its screens and PDF, never written to the database)
is now the sum of each line's pre-discount price less what it charges,
instead of the discounted subtotal divided back up by the % — which, once a
typed price was involved, no longer described anything. It is still not
written to `orders.discount_amount`: the lines already carry the discount,
and writing it there too would take it off twice.

2026-09-26 — Noted, not changed: a draft reopened on the phone starts at "no
order discount", and its lines at the prices they were saved with, because
the % is not stored on the order. Re-entering a % on a reopened draft takes
it off those saved (already discounted) prices. Same on the web, which has
no draft reopening of this screen. Storing the % would need a column.

2026-09-26 — Step 3, a percentage off every line of an order already written
— "Discount every line" on the order (web: OrderDetail's totals; phone:
ManagerOrderEditorView's totals card), manager/admin only. It takes N% off
each line's CURRENT price, which already includes any price a manager set,
per the owner's "on top of the changed price". The AED "Order discount" lump
sum is kept beside it, unchanged — the owner chose "Both".

2026-09-26 — It is an action, not a stored setting — Nothing records the
percentage; the result lives in each line's unit_price, and the Disc % on
every line reads it back as the gap from list price, as the 2026-09-18 per-
product discount already does. Applying 10% twice takes 10% off twice; the
web field empties after it is applied so it is not re-applied by accident,
and a ref stops Enter plus the blur that follows from applying it twice.
Rejected: a `discount_pct` column on orders, which would give an order a
second answer to "what does this line charge" (the same reason the 2026-09-18
decision gave for not storing a per-line percent), and needs a RUN-ME.

2026-09-26 — No database change: the web route (/api/orders/manager-edit,
new `linePercent`) reads the lines' prices and sends one `set` per line in a
single manager_edit_order call (RUN-ME-28), so all lines, stock and totals
move in one transaction or not at all. Prices are cut in whole fils. The
phone reprices its editor's lines on screen and they are saved with Save,
like any other price the manager changes there.

## 2026-09-26 — Order lines: article number by default, unpicked at the end

2026-09-26 — Owner: "Unpicked items should always be at the end of the
sheet. Also sort option such as sort by article no. By default it should be
in this format." Asked where, the owner chose all of: the printed invoice
and Excel, the order screens, and the picking screen. Asked about the
manager's arrangement, the owner chose "Article no. by default", with the
arrangement kept as one of the sorts. One rule, lib/lineSort.ts on the web
and Billing/LineSort.swift on the phone.

2026-09-26 — Unpicked means not ticked (web: picked_qty null or 0, the test
the Excel's "separate marked" already used; phone: no entry in `picks`). A
short pick is picked. An order nobody has started picking is all unpicked,
so it is simply sorted.

2026-09-26 — Web: the order page shows a sort control (Article no. / Rack /
As arranged) on every order with more than one line, at every stage, for
every role; it was a picking-only control whose default was "Unpicked
first", which this REPLACES. Remembered per user as `preferences.lineSort`;
`pickingSort` is no longer read. The move up/down arrows show only under "As
arranged", and a line cannot be moved across the picked/unpicked boundary
(the move would not show). The PDF and Excel links on the order page carry
the sort shown, so the paper matches the screen; every other route to an
invoice (Invoices page, Orders list, delivery upload, bulk export) prints
article number. Rack sort puts lines with no rack after those with one.

2026-09-26 — REPLACES the 2026-09-25 "the lines stand in the order a
manager arranged them — the order the invoice prints": the arrangement is
still stored and still one sort, but it is no longer the default on screen
or on paper. Owner's choice.

2026-09-26 — Phone: the picking screen defaults to article number (it was
rack, and forgot the choice on leaving the screen) and remembers it
(`orders.lineSort`, mirrored by PreferencesSync, shared with the order
editor). The manager's order editor gains an Article number / Rack number
control; rows are numbered as shown. The salesman's order view follows the
remembered sort. The phone's PDF and Excel always print article number,
unpicked last: the exporters have no rack to sort by. The phone has no "As
arranged" — it never read `orders.line_order`.

2026-09-26 — Consequence, NOT removed: the "Sheet View: separate marked /
unmarked" setting (web: downloadSeparateMarked; phone: settings.separateMarked)
did, when on, exactly what now always happens, so it no longer changes
anything. The web Excel code that applied it was removed because it
partitioned the lines by their position before sorting and would have
shuffled them. The toggle itself is still in Settings on both apps; removing
it is the owner's call (rule 1).

2026-09-26 — The owner said yes: the "Sheet View" setting is removed on both
apps — Web: the Settings tab "Sheet View" (its only setting), the
`downloadSeparateMarked` preference type and its strings. Phone: the "Order
Download" section's switch, `settings.separateMarked` (AppStorage, and its
PreferencesSync mirror), and the Excel exporter's `separateMarked`
parameter. A value already saved in a user's preferences is left in place and
simply never read.

## 2026-09-26 — Approving an order was refused for everyone

2026-09-26 — /api/orders/approve no longer asks for `order_items.unit_cost`
— Owner: "admins nor managers can approve orders after being packed", toast
"You don't have permission to do that." The route read the order's lines
with `unit_cost` in the column list, directly from `order_items`. Staff logins
are not granted that column (RUN-ME-4), and Postgres refuses the whole select
("permission denied for table order_items") rather than leaving the column
out — the same trap as the phone's picking writes (2026-09-21). The route never
used the figure; cost is snapshotted at order creation. The refusal came
before any write, so failed attempts moved no stock and issued no number. The
phone approves through its own code, which reads `order_items_safe`, and was
not affected — Rejected: granting `unit_cost` back, which would undo the reason
cost is hidden (docs/why-cost-prices-are-hidden.md).

## 2026-09-27 — The delivery step is removed

2026-09-27 — Approved is the last stage of an order; there is no delivery
— Owner: "remove the whole idea of 'delivery'", then chose "delete it from
both apps" over switching off the existing `app_settings.delivery_enabled`
and over also rewriting old orders. Removed from the web: the Delivery nav
destination, the Delivering warehouse stage, "Send for delivery" / "Confirm
delivered", /api/orders/finalize-delivery, /api/orders/delivery-proof, the
Invoices screen's delivery-proof lookup, lib/deliveryStep.ts and its Settings
section. The phone mirrors it.

2026-09-27 — The database is not changed — `delivering` and `delivered` stay
in the order status enum and on the orders that carry them; the
`delivery_enabled`, `reports_from_status` and `invoice_proof_drive_folder_id`
columns stay and are simply no longer read. Rejected: a RUN-ME moving old
orders to `approved`, which the owner declined and which is a bulk update of
orders (the billing-date re-stamp has happened three times that way).

2026-09-27 — One set means "a sale": `BILLED_STATUSES` = approved, delivering,
delivered (lib/billedStatuses.ts) — Old orders keep their status and count as
the approved orders they now are. Every place that used `delivered` alone as
"an invoice" now uses the set: the Invoices archive, the bulk invoice export,
customer statements (which were delivered-only while aging already followed
the report stage — they now agree), the Tax/Performa choice for non-managers
on /api/invoice-pdf, and the product last-sold lookup. `edit_requested` is
left out, as it was from every report before.

2026-09-27 — The "Reports count an order from" setting (lib/reportStage.ts) is
removed — Its choices were approved, delivering and delivered; with two of
the three gone it has one answer. Consequence: where it was set to
"delivered", approved-but-never-delivered orders now count in every report.
That is what "approved is the last stage" means.

2026-09-27 — A `delivering` or `delivered` order is shown as "Approved" —
Showing "Delivered" on old orders would keep the idea the owner asked to
remove.

2026-09-27 — Approved orders leave the Orders working list — The working list
is one request capped at 300 and used to exclude only `delivered`. With
nothing moving approved orders on, they would have filled it for good. They
go to the paginated archive (the manager's former "Delivered" list, now
"Approved"; the salesman's Past), which lists the billed set.

2026-09-27 — Not moved to approval: the Drive copy of the Tax Invoice PDF —
Confirming delivery used to build the Tax Invoice and save a copy to the
private uploads folder. Moving that to approval is a new behaviour on a
different step (and approval can be undone and redone), so it is asked, not
assumed. The PDF is still built on demand from every invoice.

2026-09-27 — Approval reads the order's lines and writes any shelf cut with
the server key — The unit_cost fix above shipped and approval still failed
the same way on order 4480, which has seven lines asking for more than the
shelf holds. None of the seven had been cut, so the refusal was at reading
the lines or saving the first cut: the two steps that touch order_items as
the signed-in manager. Staff reach that table only partly (RUN-ME-4); picking
already writes it through the server (/api/orders/update-picked-qty). The
route checks the caller is a manager first, and the cut is its own figure.
Rejected: manager_edit_order's `pick`, which would stamp the order Edited for
a cut nobody made. The stock and the order status stay on the caller's
session, as undo-approval (which checks both) shows they work. Every checked
failure is now also written to the server log with the step that failed,
because the screen shows only "You don't have permission to do that".
Checked before the change: no product's stock moved during the failed
attempts, and no line was cut.

2026-09-27 — The real cause of approval failing: `products.stock_group_id`
is not granted to staff — RUN-ME-4 grants `products` column by column;
RUN-ME-18 added `stock_group_id` without a grant. Approval read it as the
manager and got "permission denied for table products", which names no
column, so the "before RUN-ME-18" fallback (which looks for the column name)
never ran. Every approval on the web failed there, before any line was cut —
confirmed after the previous fix shipped: order 4480's seven short lines were
still uncut. The shelf is now read with the server key, as
lib/products-server.ts reads it. The stock deduction is also written with the
server key and its result checked — it was a caller write whose error was
ignored, and a write RLS quietly declines reports no error, so an approval
could have billed without deducting. /api/products/stock already writes the
shelf this way. Rejected: a RUN-ME granting the column, which needs the owner
to run SQL and leaves the unchecked write in place. The phone reads the same
column but falls back to reading without it on any error, so its approval is
not blocked (shared shelves are then not pooled there).

2026-09-27 — The web order page has a pick tick on every line while picking
— Owner: "there is no select option for each row of the order (the
picking...)". In Waiting/Picking the web showed only a quantity box, which
does nothing when left at the ordered quantity, so a full line could not be
marked picked; the Picked column (the manager's ✓) was hidden while picking.
It now shows while picking, for the warehouse as well as managers. While
picking the tick is the same write as Select all / Deselect all — the whole
line, or 0 — through the queued pick mutation, so it works offline like a
typed quantity. The quantity box stays for short picks. After picking, a
manager's tick still goes through manager_edit_order. "Not picked" now means
null or 0, the one rule lib/lineSort.ts already uses, and ticking a 0 line
picks the whole line — Rejected: letting the warehouse clear a pick to null
through /api/orders/update-picked-qty, which needed a new server rule when
Deselect all already writes 0.

## 2026-09-27 — Approval bills what was packed; a short shelf is a warning

2026-09-27 — Approval never cuts a line to the shelf — Owner: "when an order
is approved the order is taken of what the qty of the order was and not the
stock … there will be an error showing that not enough stock is there, should
we proceed … i want the order to hold the original … 6>6 and not 3. it
doesn't change after being packed unless manager adjusts the quantity … + the
stock is zero." This REPLACES the 2026-09-12 rule (each line cut to what is
on hand and saved as its picked quantity). Now: the server works out, per
shelf (shared shelves pooled), what the order takes against the count. If
any shelf is short it writes nothing and answers 409 with the short lines;
the manager is asked "Approve anyway?" and, on yes, the order is billed for
its full packed quantities and each short shelf goes to zero, never below.
Shelves with no count kept are neither checked nor written. The phone
follows the same rule. Not changed: manager_edit_order still refuses a
raise the shelf cannot cover (it was not part of the request).

2026-09-27 — Invoice 4480 repaired by hand with the server key — The first
approval that worked (09:25 UTC) cut seven lines under the old rule:
HBG386, HBG422, TTS709, TTS711, GLT3072, HBG433 to 0 and TTS37 to 8. They
were put back to the quantities they were packed at, recorded read-only the
day before (12, 12, 24, 24, 12, 12, 12), and subtotal/VAT/total recomputed
the way approval computes them (checked first by reproducing the stored
figures exactly): 7,188.50 / 359.43 / 7,547.93 became 7,915.50 / 395.78 /
8,311.28. Status and billing date unchanged. No stock was written: all seven
shelves already read 0, which is where the new rule leaves them. TTS710
(12 of 24) and PRO-500-3 (13 of 16) were short picks by the warehouse, not
cuts, and were left alone. No other order was approved under the cutting rule.

## 2026-09-27 — Unpicked lines: billed, flagged, confirmed; a tick and a number on every row

2026-09-27 — An unpicked line is billed at what was ordered, on both apps —
Owner: "both bills the unpicked ones. the manager is supposed to remove the
unpicked ones (so that is why he needs the picking and unpicking option)."
The web already billed picked_qty ?? ordered_qty; the phone billed only the
picked lines once any were picked, and now matches. A pick of 0 still bills
nothing — that is what 0 has meant on every invoice so far, and changing it
would change past invoices.

2026-09-27 — Unticking clears the pick (null), not 0 — So an unticked line is
"not picked" and billed at what was ordered, as asked, rather than a pick of
nothing billed at 0. Deselect all does the same. The warehouse may clear a
pick while the order is accepted/waiting/picking (/api/orders/update-picked-
qty, which also clears picked_by/picked_at); after that it is a manager's
change through manager_edit_order. The offline pick queue carries null.
This replaces the tick written earlier today that unticked to 0.

2026-09-27 — Approving an order in picking or packed with unpicked lines asks
first — "He gets a confirmation alert before he approves an order that some
of the items are unpicked." Before the short-shelf question. Approving from
accepted/waiting ("skip picking") does not ask: not picking is the choice.

2026-09-27 — Unpicked rows are yellow once picking has begun (not in
draft/pending/accepted/waiting, where every line is unpicked and the colour
would say nothing) — `bg-warning/10`, the existing warning token.

2026-09-27 — The pick tick is a checkbox at the start of every row — It
replaces the trailing "Picked" column (✓ qty), which it duplicated. Shown to
managers at every stage but the trash and to the warehouse while picking.

2026-09-27 — Every row has a number: its place by article number
(lib/lineSort.ts `lineNumbers`), whatever sort is shown and whether or not it
is picked — "after the order is starting picking the items don't shift
numbers". Ticking moves a line among the picked ones; the number goes with
it. Rejected: numbering by position in the list shown, which renumbers on
every tick. A line added later takes its article-number place, which can
move the numbers after it; nothing stores a number, and storing one needs a
database change that was not asked for.

2026-09-27 — Phone side of the above — fulfilledItems(of:) bills every line
(picked qty, or ordered when unpicked) and feeds the short-shelf check,
approval, Disapprove and Grant edit alike. The manager's order editor has a
leading 44pt tick and row numbers; the tick is disabled after approval (the
phone has no re-bill path for a changed line). The warehouse picking list,
which shaded PICKED rows yellow, now shades UNPICKED rows, and its numbers
follow article number instead of database order. On the phone "unpicked" is
no pick at all; a 0 pick is not flagged there (the web flags it). Open:
the phone's sales/profit reports (Order.fulfilledSubtotal, Analytics) still
count picked lines only, so a partly picked order reports less than its
invoice — left for the owner.

2026-09-28 — Phone photo grid showed OUT OF STOCK for stocked items
(HBG430: 774 on the shelf, badge on the phone). The database, products_safe
and the phone's paged product fetch were all correct; the fault was in
PhotoBrowserView's SKU→article map. It rebuilt on `onReceive($articles)` but
re-read the property instead of the value handed in, and an `@Published`
publisher fires before the property changes — so the map was always one
refresh behind, and a product restocked after the grid last rebuilt kept its
badge until the grid was closed and reopened. Fixed by building from the
value the publisher sends. iOS only: the web has no photo grid with stock
badges. Not changed (not asked for): pull-to-refresh on the photo grid
reloads the Drive photos, not stock.

## 2026-09-29 — An order line keeps its price and its discount apart

2026-09-29 — Owner: "when editing the price. it shows the discount. The
discount is separate from the price." On the order page a manager's Price
column showed what the line charges, which already had its Disc % taken off,
so 10% off a 10.00 article showed 9.00 and 9.00 came up to edit. Typing a
new price made that the charged price and the discount disappeared. Told this
needed a stored price before discount, reversing the 2026-09-04 and
2026-09-18 "no discount column on order_items" decisions, the owner chose
"Yes, store it", on both apps.

2026-09-29 — REPLACES the 2026-09-18 "stored as the price it produces; there
is still no discount column": `order_items.price_before_discount`
(RUN-ME-31) — It stores a price, not a percentage, so there is still only one
answer to "what does this line charge": unit_price. That is the objection the
2026-09-18 entry raised against a `discount_percent` column, and it does not
apply to this. Every total, statement, report and the database's own
recompute still add up unit_price alone. The Disc % is the gap between the
two, read with lib/money.ts `priceBeforeDiscount` / Money.swift.

2026-09-29 — Null means "as before", and nothing is backfilled — A line with
none stored reads the way it always has: the list price when it charges
less, else what it charges (the invoice's own rule since §Orders PDF). No
existing order's figures, invoice or Disc % move when RUN-ME-31 is run, and
no bulk update of order_items is needed, which avoids the billed_at
re-stamping that bulk updates have caused before.

2026-09-29 — What each edit does once the column exists:
- Price (the manager's Price column) — becomes the price before discount, and
  the line's Disc % comes off it again. 10% off 10.00, price changed to 12.00:
  charges 10.80, still reads 10%. Owner's words from 2026-09-26 apply: "the
  discount is effected on top of the changed price".
- Disc % — comes off the line's price before discount, no longer always the
  list price. For a line whose price a manager raised above list, 10% now
  comes off that price; before, it came off the list price.
- Margin (GP %), a round subtotal, "Discount every line" — they set what the
  line charges and keep the price before discount (manager_edit_order freezes
  it when a unit_price change does not name one), so the change shows as
  discount. A trigger lifts the price before discount to unit_price whenever
  a line charges more than it, so a raise never shows as a negative discount.
- New order with an order % — the line is written with its pre-discount price
  beside what it charges. Without one nothing is stored, so a customer's old
  price below list still shows as a discount off list, as it did.
- Adding an article to an existing order — nothing stored, as before.

2026-09-29 — Only a manager sees the price before discount — Non-managers have
no Disc % column, so their Price column keeps showing what the line charges.

2026-09-29 — The web reads the column from `order_items` directly in a second,
best-effort query, not through `order_items_safe`: that view's definition
lives only in the database, and adding a column means rewriting a view that
hides cost prices sight unseen (the same reason RUN-ME-28 put line_order on
orders). The column is granted to `authenticated` by name, because staff read
order_items column by column (RUN-ME-4).

2026-09-29 — Before RUN-ME-31 is run both apps behave exactly as before: the
read is dropped, a typed price is what the line charges, a discount comes off
the list price, and order creation retries its insert without the column.

2026-09-29 — Phone side (Money.swift `priceBeforeDiscount`, ManagerOrderEditorView,
NewOrderView, AppDataManager) — The manager's order editor shows and edits
the price before discount; a typed price keeps the line's Disc %, Disc % and
"Discount every line" move only what the line charges. A new order with an
order % sends each discounted line's pre-discount price. The phone writes
`price_before_discount` straight to order_items, as it has always written
lines, not through manager_edit_order, so it records the price before
discount itself when a Disc % or "Discount every line" changes a line.
Before RUN-ME-31 it behaves as before: it only uses the column once a read
of it succeeds, and retries any refused read or write without it.

2026-09-29 — The phone saves a price on every keystroke, so a price passing
through "" or "0" while typed would wipe the line's discount. The editor
holds each line's Disc % while its price is being typed and lets go of it
when Disc % or "Discount every line" is used. The web saves on blur and
needs no such hold.

2026-09-29 — NOT changed on the phone: its invoice PDF and Excel have never
worked out a per-line discount (PRICE is what the line charges, DISCOUNT
0.00), so they still differ from the web's, which prints the price before
discount and the gap. Making them match is a separate request. Nor the
"edit a sent order" path in NewOrderView: its price is still what the line
charges and a price typed there leaves the stored price before discount
alone, so the gap shows as discount.

## 2026-09-29 — A price on the document, or a customer's old price, is not a discount

2026-09-29 — Owner, with a screenshot of an uploaded order reading Price 4.50,
Disc 11.11%, total 24.00 for 6: "When the order is uploaded the discount
appeared by itself". The document said 4.00 and the line charged 4.00; with no
price before discount stored, the line read the list price (4.50) as its
price and the gap as a discount. Asked, the owner chose: a price written on
the document is the price, no discount; a customer's old price is also just
the price; orders already written are left as they are.

2026-09-29 — REPLACES the two lines of this morning's entry that said "Without
one nothing is stored, so a customer's old price below list still shows as a
discount off list" and "Adding an article to an existing order — nothing
stored, as before": every line written from now on stores a price before
discount. It is what the line charges, unless a manager's order % took
something off it, in which case it is the price before that % (unchanged).
Since 2026-09-21 there is no automatic discount, so every other price a new
line can get — the document's, the old price, the list price — is the price.
Written in: /api/orders/create (all callers, salesmen included),
importOrders in lib/job-runners.ts (spreadsheet import, queued and fallback),
/api/orders/add-item (both the manager_edit_order path and the direct
insert), and on the phone AppDataManager's new-order and new-line inserts.
Each still retries without the column before RUN-ME-31.

2026-09-29 — Existing lines are NOT backfilled (owner: "Only new uploads").
A line with nothing stored still reads as before — the list price when it
charges less — so orders uploaded before this change keep showing a Disc %
until a manager changes them. That also avoids the bulk order_items update
that has re-dated sales before.

2026-09-29 — Known edge: a manager changing only the unit_price of such an old
line (margin, round subtotal) still freezes the list price as its price before
discount, as RUN-ME-31's manager_edit_order does. Not changed: it only affects
lines written before today.

2026-09-30 — REPLACES "The team's goal stays the sum of the salesmen's goals"
(2026-09-04). Owner: "The percentage to target is wrong. it should be
adjustable too", and asked, chose one team target the manager sets. Stored in
a new column, app_settings.team_monthly_target (RUN-ME-32). Null means not
set, and then the team's target is still the rostered salesmen's goals added
up, so nothing moves until someone sets it. One rule on both apps: web
`teamTarget` in lib/queries/targets.ts, phone GoalsStore.teamGoal. Used for
the Sales page's "% to target", its Monthly Detail team Target column, the
dashboard's goal table, the Reports team target and the Detailed Sales widget.

2026-09-30 — The phone no longer writes its team target to
app_settings.default_monthly_target. The web has always read that column as
each salesman's default goal, so a team figure typed on the phone became every
salesman's goal on the web — why the phone showed ~72% and the web 24% for
the same month. The phone now reads it as the per-salesman default too
(it used a hard-coded 100,000). Nothing is copied from it into the new column,
because it could hold either meaning.

2026-09-30 — The phone's manager dashboard goal table now uses the team
target instead of adding up its own goals, so it matches its own Team Goal
widget and the web. Phone Reports: a blank team target clears it.

2026-09-30 — The team target is AED with two decimals (numeric(14,2)), not
minor units, to match default_monthly_target and users.monthly_target beside
it. The web field saves on blur like the per-salesman goal field beside it,
with no optimistic update, matching the existing pattern.


2026-09-30 — RUN-ME-32 uses plain statements, not a DO $$ block — The owner's
first run reached Supabase cut off inside the block ("unterminated
dollar-quoted string"), so the constraint is now dropped-if-exists and
re-added, which is re-runnable without one.

2026-10-01 — The web order screen lets a manager write the note for the
warehouse and the note for the salesman on an existing order. Owner: "There is
no note for warehouse or salesman in the orders part". Both notes could only be
set when the order was created; on an existing order the web showed them but
had no way to write them, while the phone's manager order editor has always
had both boxes. Offered on every order the manager opens, as on the phone. The
warehouse keeps its own "note for manager" editor unchanged; one editor
component now serves all three notes. /api/orders/set-note already allowed
these writes and still decides who may write which note.

2026-10-01 — /api/orders/set-note now asks for the changed row back and
reports a refused write instead of returning ok. Same reason as the goal
fields: an update RLS declines changes nothing and returns no error.

2026-10-01 — Not added: a salesman's "note for manager" on an existing web
order (the phone has one). Not asked for; raised with the owner instead.


## 2026-10-01 — A month chooser on Sales and the Dashboard; GP worked out per order

Owner: "The GP is showing wrong. Add a month chooser on the salespage and the
dashboard. So then the whole page shows only data of that month".

2026-10-01 — GP is each order's sale (`subtotal`, net of the order discount)
less the cost of its lines, summed only over sale whose cost is known; GP % is
a share of that sale, not of the whole month's. Read against the live
database for September 2026: 28 of 43 counted orders (AED 32,373 of AED
82,476) are imported invoices with no lines, so no cost. They added nothing to
GP and all of their sale to the divisor, so the Dashboard and Sales page read
GP 32% for orders that made 53.2% (GP AED 26,553.79 on AED 49,922.22). Also
fixed in the same function (`grossProfitIn`, lib/queries/dashboard.ts): a line
with no cost on record (5 lines, AED 180) counted as pure profit, and the
order discount (RUN-ME-28) never reached GP. The Sales page's GP card now says
how much sale was left out. The salesman drill-down's Avg. GP% uses the same
function — Rejected: falling back to the product's current cost for a line
with none; staff sessions cannot read `products.cost` (RUN-ME-4), and today's
cost is not what the goods cost then.

2026-10-01 — The month chooser is a select of this month and the 24 before it,
in the page header, starting on this month every visit (not saved). It moves:
sale, GP, profit, orders, expenses, collected, the leaderboard, the category
widget, the twelve-month charts and table (they end on the chosen month, so
"vs last month" compares with the month before it), and the sale chart and
Orders & payments widget, whose own range pickers jump to the month and still
work after. It does not move what is a reading of today: the order-status
pipeline counts, Remaining and Overdue (there is no record of what was owed
at a past month end), the warehouse dashboard (no chooser), and borrowed
catalog widgets. Sales' "Today vs same day" row only shows for this month —
Rejected: a URL parameter to carry the month between pages; not asked for.

2026-10-01 — For this month the Sales trend chart shows the 1st to today
rather than the trailing 30 days, so it matches the month's total beside it.
The Dashboard's sale chart keeps its saved range until a month is chosen.

2026-10-01 — The shared order cache reaches back further than 25 months when
a chosen month's year-earlier column needs it, instead of reading zero.

2026-10-01 — Three date faults fixed while making these pages follow a month,
all from toISOString() giving the UTC date (local midnight is the previous
day in UTC here): the sale trend charts labelled each day with the previous
day's sale and drew one point too many ("30 days" was 31, the last one
tomorrow); "Month to date" in the range picker started on the last day of the
previous month; and the expense breakdown counted the last day of the
previous month as this month's.

2026-10-01 — Phone not changed yet. Its dashboard and Sales screens have the
same month-to-date figures; asked the owner before mirroring this.

2026-10-01 — Orders not yet approved show what their lines come to, not
AED 0.00. Owner reported every Waiting order listing as 0.00. Cause: an
order's subtotal/vat_amount/total are written at approval and are 0 on the
row until then (by design — see approve and recalcOrderTotals), and the web
lists printed the stored figure. The phone never showed 0: its
`receivableTotal` falls back to the lines when the stored total is 0
(2026-09-05). The web now does the same in `attachRelations`
(lib/queries/orders.ts), so every order list gets it — Orders, warehouse
stages, customer page, exports. Same arithmetic as recalcOrderTotals: lines
at picked qty else ordered, less the order discount, VAT at the customer's
zone rate — so the figure shown is the one approval will store. Display
only, nothing written. Billed orders (approved/delivering/delivered) are
left alone even at 0, since an old imported invoice can hold a real 0.
Rejected: writing the total at order creation plus a backfill — the stored
figure means "billed" everywhere (approval, unapprove and grant-edit all
reset it to 0), and the phone creates orders directly, so it would need an
iOS change and a RUN-ME to stay true. Phone unchanged; it already shows these.

2026-10-03 — "Offline — picks will sync automatically" no longer trusts the
browser's own online flag. Owner saw it on the Orders page while plainly
online. Cause: OfflineSyncBanner showed "Offline" whenever
`navigator.onLine` was false and only cleared on an "online" event; Chrome on
macOS reports false with a VPN or virtual adapter up, and can miss the
"online" event after sleep, so the pill stuck. The same flag gated picking in
OrderDetail, so a falsely-offline browser parked picks in localStorage
instead of saving them. Now: a false flag is confirmed with a HEAD on a
static public asset (`isReachable` in lib/offline-queue.ts — public path, no
middleware, no body); any HTTP response means online. While offline it
re-probes every 15s and on focus/tab-visible. Picking always attempts the
real save and queues only when the fetch itself fails (that fallback already
existed). Phone unchanged: it uses NWPathMonitor, not this flag, and no
false offline has been reported there.

2026-10-03 — Manager's Orders switcher gains a Rejected button beside New
Orders and All Orders, with a count; it lists every rejected order (owner:
"add a rejected section. All the rejected orders are there"). Rows open the
order as before, where the manager already has resubmit. Kept as they were:
the Rejected section at the foot of All Orders, and rejected orders in the
Trash with Restore (rule 1 — not removed without asking). The view filters
the page's own order list directly, not `sections`, because `sections`
honours the All Orders status filter and would empty this view. Search and
sort apply. Rejected orders are purged after 30 days, so the list is short
and inside the page's 300 unbilled-order fetch.

2026-10-03 — Phone: same Rejected tab on the manager's Orders, beside New
Orders, red count. It is AllOrdersView with a new `onlyStatus: "rejected"`
(chips hidden, own empty text) rather than a new list, so search, rows,
multi-select and the editor's Reapprove come with it. The collapsible
Rejected list under New Orders is unchanged. iOS commit 4c1f719 holds only
this change; the other uncommitted iOS work was left as it was.

2026-10-03 — A new article needs a cost price. Owner: "Don't allow anybody
to add articles without cost. (managers - don't allow and admins - warning)".
"Without cost" is empty, not a number, or 0 and below (lib/articleCost.ts,
`hasCost`). A manager is refused; an admin is warned and may go ahead, and
the route is then told so (`confirmNoCost` / `confirmed`). Only adding is
covered — an article already in the catalogue is edited exactly as before,
including the ones that hold no cost today. Every way the web adds one:
- Products → Add product: a manager gets a red "Required for a new article."
  under Cost and nothing is saved; an admin gets an inline warning under the
  price fields with Cancel / Save without cost. The editor's save also gained
  the error toast it never had (a refused save used to fail silently).
- Excel import (Products and Settings → Data): only NEW SKUs are checked. A
  manager's sheet still imports everything else and the toast names what was
  left out; if nothing is left, the import is refused naming the SKUs. An
  admin is asked first (Import anyway). ImportCsvButton shows any route's 409
  `needsConfirmation` sentence and re-sends with `confirmed: true`.
- Scan invoice: rows with no cost are outlined red; a manager cannot add
  until each has one, an admin is warned with the SKUs (Add anyway).
- Settings → Data → Articles → Add row: the row is created at cost 0 and
  filled in afterwards, so a manager is now told to add from Products or by
  import, and an admin confirms first. This takes Add row away from managers
  in that grid — a direct consequence of the rule, flagged to the owner.
- The server routes (POST /api/products, /api/products/import,
  /api/scan-articles) apply the same rule, so the screens are not the line.
The phone inserts into `products` with the person's own session, so
RUN-ME-33 adds a BEFORE INSERT trigger refusing a no-cost row for any
signed-in non-admin ("A new article needs a cost price."). It lets through
calls with no auth.uid() — the web's server-key routes (which check first)
and the SQL editor — and admins. Rejected: refusing cost 0 on UPDATE too,
which would also stop a manager clearing a cost on an existing article but
would block every edit of the articles that already have none until a cost
is typed; not asked for, raised with the owner instead. Rejected: making
cost nullable to tell "unknown" from 0 — cost is NOT NULL live and every
reader treats 0 as none.

2026-10-03 — A cost, once there, cannot be cleared; and Add row asks for the
cost. Owner, answering the two questions above: "block clearing cost and ask
for the cost on row". Same split as adding: a manager is refused, an admin
is warned and may go ahead. "Clearing" is setting a cost above 0 back to
empty or 0; an article with no cost yet is edited as before (so the
articles that have none today stay editable). Where it applies on the web:
the product editor (red "This article has a cost. It can't be cleared."
under Cost for a manager, the same inline warning for an admin), the
Settings → Data cost cell (manager: toast, the cell goes back; admin:
confirm), and PATCH /api/products, which reads the stored cost with the
server key to decide. An import with 0 in the Cost column for a SKU that has
a cost keeps the cost for a manager (the rest of the row still updates, the
toast names them) and is asked about for an admin, in the same question as
new SKUs with no cost. A blank Cost cell already kept the cost.
RUN-ME-33 gains `update of cost` on the same trigger: a non-admin signed-in
session cannot take a cost above 0 to empty or 0 ("An article's cost price
can't be cleared."). Changes that do not name the cost column are not
checked at all. Settings → Data → Articles → Add row now opens a cost field
first (Add / Cancel, Enter adds, Escape cancels); a manager's Add stays off
until a cost above 0 is typed, an admin may leave it empty and is asked.
The row is then created with that cost, rounded to 2 decimals, and filled
in as before. This replaces the morning's "manager can't use Add row".

2026-10-03 — Phone: the same two rules (a new article needs a cost; a cost
is not cleared), manager refused / admin warned, on every way the phone
writes an article: Add/Edit product (AddArticleSheet), Scan invoice
(AIScanView), Import and paste (ManagerProductsView, the Data tab), the Data
tab's add-row (asks "Cost of the new article (AED)" first) and its Cost
cell. One shared helper, ArticleCost.swift; the web's sentences word for
word. Differences from the web: the phone's scan review has no cost fields,
so a manager is told which SKUs have none rather than "enter a cost for
every row"; and the scan only checks rows that would become new articles —
a row matching an existing SKU only adds stock there. The phone reads
existing costs for the import check through `products_safe`, because staff
sessions are not granted `products.cost`; if that read fails, every zeroed
existing SKU counts as holding a cost (a manager's import keeps it, an admin
is asked) — over-warning rather than wiping. Found and fixed on the way:
`updateArticle` sent the phone's saved copy of the cost with every edit, and
a copy saved by a session that could not read cost holds 0, so an unrelated
edit (stock, rack, name) could wipe a real cost — and with RUN-ME-33 would
now be refused outright for a manager. It now sends cost only when it
differs from what was loaded, and never when cost could not be read.
Noticed, not changed: every Data tab cell edit rebuilds the article without
its category and the four Additional Details figures, so a grid edit writes
an empty category and resets them — worth its own fix.

### Editing a payment: customer, date, invoices (2026-10-05)

2026-10-05 — Supersedes two "NOT built" calls of 2026-09-18, at the owner's
request ("add ability to edit payments", then picking these three): a payment
can now be moved to another customer, and the invoices it pays can be ticked
by hand. Web first; the phone follows as its own step.

2026-10-05 — Moving a payment to another customer is a re-cut, not a copy —
`updatePayment` writes the new `customer_id`, then `reallocatePayment` reads
the payment back and cuts its slices against the NEW customer's invoices; the
old slices are deleted, so the old customer's invoices owe again. Allowed to
whoever may already edit the payment (the collector for their own, and the
manager is told; managers and admins for any) — it is the same correction
right as the amount. NOT moved with it: a goods return raised in the same
collection (`grv_returns.payment_id`). An approved return has moved stock and
credited a customer; moving it belongs on the return, and the return is
editable on its own.

2026-10-05 — The ticked invoices go first, oldest first, then the customer's
other invoices, oldest first — the same rule as logging a payment
(`allocateFifo`). Nothing ticked means oldest first across all of them. The
sheet shows each invoice's room WITHOUT this payment (a confirmed payment's
own slices handed back), and leaves out invoices someone else has settled
unless this payment is on one. If the list could not be read, saving falls
back to the old behaviour (the invoices it was already on go first) rather
than silently dropping them.

2026-10-05 — "Date received" is the payment's `created_at`, edited in place;
no new column — Every reader of a payment's date — the Payments list, the
monthly chart, month-to-date collected, the Excel export, and the same
screens on the phone — already reads `created_at`, so changing it moves the
payment everywhere at once with no RUN-ME file and no phone release. Lost:
the moment the payment was typed in, once a manager re-dates it. Kept: the
time of day (only the day changes, and never into the future), and the
"Edited" pill, which compares `updated_at` with `created_at`. Manager/admin
only, like the discount, because it moves money between months. Rejected: a
`received_at` column like `orders.billed_at` — that one existed because a
trigger re-stamps `updated_at`; nothing re-stamps `payments.created_at`.

2026-10-05 — Phone: the same three on PaymentDetailSheet (Payments.swift
`reallocate(preferredOrderIds:)` and `invoiceChoices`, the web's
`reallocatePayment` and `fetchPaymentInvoiceChoices`; same strings word for
word). Customer comes from the existing CustomerPickerSheet; "Date received"
replaces the read-only date and keeps the time of day. One difference, not
new: on the phone only a manager or admin can edit a payment at all (a
collector sees it read-only), so on the phone the customer and the invoices
are manager/admin only too. Left as it was — the owner chose "keep access as
is".

### Orders search finds every order (2026-10-06)

2026-10-06 — The Approved / Past list on Orders searches the database, not
the page it has loaded — The owner searched 4503 and 4504 on Orders and got
nothing, while Invoices showed them. Invoices loads every billed order and
filters; Orders pages billed orders 25 at a time and filtered only those 25,
and 4503 was the 32nd newest. `fetchOrdersPage` now takes `search` and
matches the same three fields the page always did (invoice number, customer
name, a not-yet-on-file customer's name), via a customer-name lookup and one
`or()` that PostgREST ANDs with the cursor's (checked live, read-only).
Typing is debounced 250ms, and a late answer to an earlier term cannot
replace a newer one. The live pipeline lists (pending, in progress, the
warehouse stages) were already complete in memory and still filter there.

2026-10-06 — A manager's search covers all orders whichever tab is open —
The manager lands on "New orders", which holds only orders awaiting review,
so an approved invoice could not match there whatever the archive did. With
a search term the page shows the All orders view (the All tile lights up);
clearing the search, or tapping a tab, goes back to the tab and clears the
term. Salesmen already search everything they have in one view; the
warehouse's list is its queue. Phone: not changed — its All Orders tab
searches the whole synced book in memory, with no 25-row page.

## 2026-10-06 — Page speed

2026-10-06 — `getAppUser()` is wrapped in React's per-request `cache()`. The
(app) layout and the page both called it, and each call was a Supabase Auth
round trip plus a read of `users`, in series, before any HTML was sent. The
cache lasts one request, so a deactivated user or changed role still takes
effect on the next click. Route handlers are unaffected (cache() simply calls
through outside a render).

2026-10-06 — middleware.ts uses `getSession()` instead of `getUser()`. It is
a redirect-to-/login gate and the place the session cookie is refreshed;
getSession() still refreshes an expired token and writes the cookie back.
It is NOT the authorisation: every page under (app), and `/`, calls
getAppUser(), which verifies the token with Supabase (getUser) and renders
nothing or redirects when it fails, and every query runs under RLS as the
token's real owner. A forged cookie therefore gets past middleware and no
further. Rejected: keeping getUser() in both places — two Auth round trips
per click for the same answer. /api/* was already outside the gate.

2026-10-06 — `app/(app)/loading.tsx` added: a title bar and six skeleton rows
(the existing Skeleton/SkeletonList), shown on every navigation while the
server renders. Rule 9 (skeletons, never spinners). No new styles.

2026-10-06 — SheetJS (`xlsx`) is imported dynamically inside
`parseSpreadsheetFile`. Statically imported, it shipped with every page that
has an Import button — Dashboard (through NewOrderSheet), Orders, Products,
Customers, Expense, Settings — 110 kB each by `next build` (Dashboard
384 → 274 kB first load). Same pattern as tesseract.js and jszip already use.

2026-10-06 — `vercel.json` pins functions to `bom1` (Mumbai). The owner
confirmed the Supabase project is in Mumbai; Vercel's default is iad1
(Washington), which would put an ocean between every server-side query and
the database. Free on every Vercel plan (one region).

2026-10-06 — Dashboard: the sale chart (and its comparison line) loads on
its own (`loadTrend`), out of the main `load`. The saved chart range arrives
from preferences just after the page opens, and changing it re-ran all ten
to twelve dashboard queries — every open loaded the dashboard twice. The
chart reads the shared order fetch, so a range change is now two filters.
A sequence number stops a slow answer for an old range overwriting the new.

2026-10-06 — Dashboard live updates are coalesced: orders/payments events
schedule one reload 400ms after the last event, through refs, and drop the
shared order fetch first (`invalidateOrderFacts`) so the reload sees the
change. Before, each row event started its own full reload, and the reload
was the `load` from the first render — the month and chart range the page
opened with, not the ones on screen.

2026-10-06 — NOT done, deliberately: moving dashboard totals into database
functions. The shared order fetch is ~535 rows, one page; the gain is
smaller than the cost (RUN-ME SQL, cost-visibility rules on GP, and the same
change on the phone). Revisit with Vercel Speed Insights numbers if the
dashboard is still slow after this deploy.

2026-10-06 — `useRealtimeTable` calls the latest `onChange` through a ref.
The channel is rebuilt only when table or filter change, and it kept the
handler from the render that built it. Live: Payments — its reload carries
"only what I collected"; after turning the toggle, the next live payment
reloaded the list under the old setting. Orders, the notifications bell and
order detail were not affected (their reloads never change, or the filter
in the channel name rebuilds it), but the hook is fixed rather than each
caller, so a new page cannot reintroduce it. Rejected: putting `onChange` in
the effect's dependencies — callers pass inline arrows, so the channel would
be torn down and re-subscribed on every render. Phone checked, nothing to
mirror: its subscriptions (AppDataManager, NotificationsStore) call methods
on long-lived stores that read their state when the event arrives, and it
has no live subscription on payments.

## 2026-10-06 — Numbered GRVs and credit notes on the statement, ticked at collection

The owner asked for GRVs and credit notes as separate statement lines,
numbered GRV100… and CN100…, each minus its amount off the total, and for a
GRV to be ticked at collection like an invoice, with a pop-up when it is
left unticked. Their answers to the follow-up questions are the spec:
an approved GRV stays open until ticked (replacing, for new GRVs, the
2026-09-18 "oldest invoice first" rule); a credit note is the discount typed
at collection; only managers/admins give one; numbers are given on approval,
to new returns only. SQL: scratchpad/RUN-ME-34. Both apps.

2026-10-06 — Old and new returns live side by side — A return approved
before RUN-ME-34 has no number and still comes off the customer's oldest
invoices (aging, statement "all" scope as an unnumbered "GRV" line). A return
approved after it gets a number and comes off nothing until it is ticked —
Rejected: numbering and converting the existing approved returns, which the
owner declined ("new ones only"); converting them would also have moved
every existing balance from "settled" to "open GRV".

2026-10-06 — Numbers are gap-free, given inside the database —
`assign_grv_number` (on the status becoming approved, including a return
created already approved by approve_return_without_approval) and
`assign_credit_note_number` (on a discount being given or changed). Advisory
lock + max()+1, the same as invoice numbers, because a sequence leaves gaps
on rollback (rule 5). A payment discounted before today keeps no CN number
when something else on it is edited; changing its discount numbers it.

2026-10-06 — Where a ticked GRV is recorded: a new table, `grv_allocations`
(grv, invoice, amount, payment if any) — Rejected: putting it inside the
payment's `payment_orders` slices. Aging counts only CONFIRMED payments, so a
GRV ticked alongside a pending cheque would have vanished from both the open
list and the invoice until the cheque cleared; and a collection that is only
a GRV writes no payment at all (2026-09-18). Aging adds the allocations to
what an invoice has had off it. The database refuses an allocation on an
unapproved or unnumbered return, on another customer's invoice, or beyond
what is left on the GRV, and refuses lowering a GRV's amount below what has
been used. RLS forced; read/insert for anyone signed in (anyone may
collect), delete — un-ticking after the fact — manager only.

2026-10-06 — A credit note's share of each invoice: `payment_orders.discount_part`
— `allocated_amount` stays cash + discount, so every reader of a balance is
unchanged (the reason given on 2026-09-18 still holds). The statement uses
the part to move the discount out of "Received" and onto the CN line. Slices
written before today have no part and keep the discount inside "Received".
The discount goes on the first slices (ticked invoices, oldest first):
`splitDiscount` in lib/money.ts, tested in test:money.

2026-10-06 — Order of use at collection: ticked GRVs first (oldest GRV
first, against ticked invoices oldest first, then the others), then cash +
discount against what is still owed — `allocateCredits` in lib/money.ts.
Whatever a GRV cannot use stays open on it.

2026-10-06 — What a line shows on each statement scope — A CN or numbered GRV
line shows the part of it used on the invoices that statement carries; the
GRV line adds its still-open part on "outstanding" and "all", not on "paid".
So on the outstanding statement a GRV used on an invoice that is now settled
is gone with that invoice, and an open GRV with no invoice owed still shows,
leaving the customer in credit. Credits are split into ex-VAT and VAT, not
grossed up, so the statement comes down by exactly what aging takes off.

2026-10-06 — A numbered GRV with no amount is valued as aging values it
(`grvCredit`: its lines' ex-VAT value) on the statement too — so the open
figure, the collection sheet and the statement agree. The older ex-VAT vs
VAT-inclusive disagreement (2026-09-18) remains for unnumbered returns only.
GRVs raised at collection carry an amount, so this only touches returns
entered with products and no amount.

2026-10-06 — The "unticked GRV" pop-up is asked at Collect, not at Continue
— the sheet can open straight on the Collect step (from a customer's
invoices), which never passes Continue. The open GRVs are listed, tickable,
on both steps. "Use GRV" ticks all of them; "Continue without" leaves them
open. Asked once per Collect press. A second Sheet is the pop-up — there is
no dialog component, and Sheet already stacks (it portals to body).

2026-10-06 — A GRV raised at the door is still a pending request; once
approved and numbered it is open and is ticked on the next collection — not
applied automatically to the invoices of the collection it was raised on.
That is the flow the owner described. Say if a door GRV should instead come
off that collection's invoices on approval.

2026-10-06 — NOT changed, worth knowing: the Customers list, the aging report
and route planning still show invoice balances. An open GRV is not on any
invoice, so it lowers the statement total but not those figures until it is
ticked. Making them subtract it would change the aging buckets too; not
asked for.

2026-10-06 — Discounts are refused by the database for anyone but a manager
or admin (the trigger in RUN-ME-34). The web and phone already only offered
the field to them; this makes the owner's "manager/admin only" true for an
old app or a direct call as well.

2026-10-06 — Money stays `numeric` AED here, not integer fils, matching every
other money column (rule 6 is met in the app by counting in fils, as
lib/money.ts already does).

### The phone side (2026-10-06)

2026-10-06 — Mirrored in the iPhone app: Grv.numbered / allocations /
applyCredits (Grv.swift), Payments.splitDiscount / allocateCredits and the
discount_part on every slice (Payments.swift), numbered GRVs out of the
oldest-invoice credit and their allocations into "paid" (Aging.swift), and
the CN / numbered GRV lines in CustomerStatementExporter.ledger. Same cases
as test:money in BillingTests/PaymentAllocationTests, plus two ledger cases
in StatementExportTests.

2026-10-06 — Both collection screens on the phone list open GRVs with ticks:
Payments → Add payment, and the customer sheet's Collect. On Add payment the
unticked-GRV question is an alert on Save (Use GRV / Continue without /
Cancel). The customer sheet already asked "Confirm Collection" in a
confirmation dialog, so the question is folded into it — "Use GRV · Confirm
AED x" or "Continue without · Confirm AED y" — rather than a second pop-up
straight after the first. "Continue without" is not offered there when
nothing else is being collected. Collect is enabled with no amount typed when
the customer has an open GRV, so a GRV alone can be used.

2026-10-06 — The phone's Returns list shows the GRV number beside the date,
as the web's does. The GRV report in Reports is unchanged on both apps.


2026-10-06 — Orders: the progress circle is now the "This month" option.
Clicking it (or the "This month" button that replaced the "{n} this month"
caption beside the switcher) lists the orders billed this month — the same
orders the figure has always counted: billed statuses, by billing date,
within the calendar month on this device's clock (monthBounds). It is a
paged list like Approved, so a busy month does not load in one go. Web only:
the phone's Orders screen has no ring.

2026-10-06 — Orders: the Warehouse block in the manager's switcher shows what
each stage is worth (Waiting, Picking, Packed) and the three together at its
edge as "Potential total" — sales still on their way through the warehouse.
The figure is the order total including VAT, the same amount every order row
shows, so the values add up to the rows underneath. Waiting includes
"accepted", as its count does. Summed in fils. Web only: the phone's
warehouse screen is a stage picker over lists, not this summary card.

2026-10-06 — Orders: a proper Adjust View, on the Customers pattern, with GP
(owner: "make proper adjust view for the orders page, similar to the
customers adjust view options... But i want GP"). The sliders button now
sits beside Sort for every role and applies to every list on the page (New
orders, Rejected, Warehouse, This month, All), not only the All Orders tab.
It has named views — Default (Amount, Received, Balance: the table as it was
always drawn), Profit (Amount, GP, Balance), Compact, All columns — and
individual toggles for Amount, Received, Balance, GP and District. Date,
invoice, customer and status stay fixed, as name/balance/condition do on
Customers. A view is highlighted when the ticked columns match it, rather
than only straight after it is picked.
- GP is offered to managers and admins only, and is stripped from anyone
  else's saved choice; underneath, order_items_safe gives anyone else no
  cost, so the column could only ever read "—" for them.
- Each order's GP is worked out by the Dashboard's own arithmetic
  (gpFilsByOrder in lib/queries/dashboard.ts, which grossProfitIn now sums),
  so the rows add up to the month's GP: sale net of the order discount less
  cost; a line with no cost is left out of both sides and the figure gets a
  "*" with a tooltip; an order with no lines (imported invoices) reads "—".
  GP % under it is of the costed sale. Fetched only while the column is on.
- This can differ from the "Gross profit" row inside an order, which still
  counts a line with no cost as all profit. Left alone — not asked.
- Saved as new preferences orderListColumns / orderListView. The old
  ordersColumns meant less (an empty list still drew the money columns on a
  computer), so reusing it would have hidden them for anyone who had saved a
  choice; its District tick carries over.
- On a phone the row shows Amount and GP when on; Received and Balance stay
  computer-only, as before (the phone row has no room for them).
- Web only: the iPhone app has no Orders (or Customers) adjust view.

2026-10-06 — Orders: the This month view shows GP and GP % in place of
Received and Balance (owner: "instead of received and balance, add the GP
and GP%"). Its columns are Amount, GP, GP % — GP % as a column of its own
rather than the small line under GP — whatever the Adjust View is set to;
District still follows the Adjust View. GP % is not offered in the Adjust
View popover (nobody asked for it there); it exists only for this list. The
figures are the same per-order GP the GP column already draws (gpFilsByOrder),
so the "—" for an order with no cost and the "*" for a partly-costed one
carry over. The view is manager-only, as GP is. Web only, as the view is.

2026-10-07 — Approval and taking it back are one database step each
(approve_order_take_stock and unapprove_order_give_stock, RUN-ME-35). Owner
asked to check that a 12-piece order takes 12 (it did) and then to fix what
was found. Each locks the order row, checks its status, moves the stock and
the status, and reports what happened; whichever call comes second finds the
order already moved and touches no stock. Before this the phone approved
from its own list without asking the database, so an order already approved
elsewhere could be approved again and its stock taken twice.
- The billed figures are still worked out by each app (zone VAT, the order
  discount on the web) and handed in. Moving them into the function would
  have changed what the phone bills; not asked.
- A second approval is not an error: it comes back `already_approved`, and
  the app goes on to make sure the order has its invoice number (the
  numbering is already idempotent). Prices, the status log and the
  salesman's bell happen only on the approval that did the work.
- Taking back still gives back what the order holds now, not a record of
  what approval took. Considered and rejected: after "approve anyway" a
  shelf counted 5 for a 12-piece order goes to 0, and undoing it gives back
  12. That is right under the 2026-09-27 rule (bill what was packed): the
  12 pieces were really there and really come back, so giving back only 5
  would make the count more wrong. A record would also have had to follow
  every manager edit after approval.
- A shelf with no count (stock_on_hand null) is never checked, taken from or
  given back to. The web's unapprove used to give back onto one.
- Until RUN-ME-35 is run, both apps fall back to the old path when the
  function is missing (PGRST202), as with manager_edit_order.
- Left as they were, same shape, not asked: grant-edit, delete/restore and
  reopen_order_without_approval still read-then-write (or coalesce a null
  shelf to 0) when they give stock back.


2026-10-10 — Products: a summary card above the list (owner: "add a summary
type widget. show the value of the products. most selling product this month
and things like that"). Four figures and a list: stock value at cost, the
same stock at selling price, how many articles are in stock, what sold this
month, and the five most-sold articles this month. "Things like that" was
read narrowly — nothing is in the card that is not one of those.
- Manager and admin only. The stock value is every article's cost added up,
  and staff may not read cost (docs/why-cost-prices-are-hidden.md). The
  figures come from a new route, GET /api/products/summary, which checks the
  role, reads under the admin key and sends totals only — never a cost per
  article. Rejected: adding it up in the browser from the list already
  loaded; that list is whatever the search box has narrowed it to.
- "The value of the products" is shown both ways, at cost and at list price
  before VAT, since either could be meant. Cost is the headline.
- Active articles only — the ones the page lists. On the day: 1,555 active,
  1,447 in stock, 228,859 pieces, AED 849,128.76 at cost. The 172 inactive
  articles still hold 14,511 pieces (AED 15,398.20 at cost, 116 of the 160
  in stock with no cost); they are not in the figure. The Reports stock
  snapshot counts inactive ones and values at price, and was not changed.
- Articles in stock with no cost add nothing to the value at cost, so the
  tile says how many there are (7 today) rather than looking complete.
- A shared shelf (stock_group_id) is counted once, at the lowest cost and
  the lowest price among its SKUs. Every SKU on a shelf carries the shelf's
  whole figure, so a row-by-row sum counts it once per SKU — the consequence
  accepted for the Reports snapshot on 2026-09-12, where "which price" was
  left unanswered. The lowest was chosen because the stock is worth at least
  that. It changes nothing today: one shelf exists, two SKUs, same cost,
  and it is empty.
- "Most selling" is by pieces, with the sale value beside each; the value
  breaks a tie. By value the list would be different (SMS150 first rather
  than TPDMIX this month). Picked quantity when there is one, as invoiced.
- "This month" is the orders Sales and Orders count: billed statuses, by the
  billing date. The browser sends the month's start and end, because the
  server runs in UTC and would start the month four hours late for the UAE.
  The lines add up to the same AED 20,786.74 as those orders' subtotals.
  Goods returns are not taken off, as they are not on the Dashboard's sales.
- The card is read once when the page opens and again after a save, an
  import, a scan or a stock link on this page. Searching does not re-read it.
- Web only so far. The phone's Products screen has no such card; it can call
  the same route with its token when asked for.

2026-10-10 — Expenses and Customers: a summary card each, on the Products
pattern (owner: "in the products page, add a summary type widget for the
expenses page: shows some key information. and for the customers page" —
read as "like the one on Products"). Four tiles and a five-row list, the same
shape. The owner named no figures, so each card holds what its page is
already about and nothing that needs a new kind of data.
- Expenses: spent this month (last month under it), this month by type —
  Fixed, Variable, Purchase, each with how many were logged — and the five
  biggest single entries. The card sits above the Overview/Salesman tabs and
  does not follow them, the type filter or the search; its total is the
  donut's. The donut card was left where it was: it is by category, this is
  by type, and removing it was not asked.
- Worked out on the server (/api/expenses/summary), manager-gated and under
  the admin key like every other expense read. It reads two months of rows,
  not the whole table the page already downloads twice. The browser says
  which month it is (month=YYYY-MM): `expenses.date` is a calendar date, so
  the only clock involved is "which month is it now", and the server's is UTC.
- Customers: how many (and new this month), Outstanding, Overdue, how many
  bought this month, and the five who owe the most with the age of their
  oldest unpaid invoice. Outstanding and Overdue are the Dashboard's
  arithmetic (fetchPaymentsSummary): only invoices still owed, aged against
  the customer's own threshold or app_settings' when they have none, in fils.
  Checked against the live ledger on the day: Outstanding AED 1,279,814.65 =
  the Dashboard's Remaining + Overdue exactly; Overdue AED 819,814.44, the
  same.
- The Customers card is worked out in the browser from the ledger the page
  already walks for its Balance column — no second pass, no new route. It
  reads its own customer list (every customer, inactive too, six columns)
  because the page's list is whatever the search box has narrowed it to, and
  a customer taken off the list can still owe. "Customers" counts active
  ones; the money counts everyone, as the Dashboard does.
- Manager and admin only, as on Products. A salesman can already see each
  row's balance, so this hides nothing they could not add up; but the
  business's whole receivable on one tile for every role is a wider thing
  than was asked for. Easy to widen.
- "Bought this month" is a count of customers and invoices, not money: the
  ledger's totals include VAT and Sales shows the month before VAT, and two
  different "this month" figures would be worse than none.
- NOT changed, and it now shows: the list's Overdue pill and Condition go by
  a customer's oldest invoice whether or not it has been paid
  (summarizeByCustomer over settled invoices too). On the day the list marks
  113 customers overdue and the card 108; one of the 113 owes nothing. Left
  for the owner to decide (rule 1).
- components/ui/SummaryTile.tsx holds the tile and the list for both cards.
  The Products card keeps its own copy for now — it was another session's
  work in progress when this was written. Two differences from it, both for
  a phone: the figure is set a size down and wraps after "AED" instead of
  being cut off with "…", and the list is one grid so the amounts line up
  and the small detail (date, days) gives its room to the name.
- Web only, as the Products card is.

2026-10-10 — The Products summary card is on the phone too (owner: "Add to
the phone app too"). Same four figures and the same five most-sold, for
managers and admins; the warehouse opens the same screen and does not get it.
- The phone does not add anything up. It asks the web app's
  /api/products/summary with the signed-in token, as it already does for
  staff logins and photos, and sends the month where the phone is. One set of
  rules (lib/products-summary-server.ts), so the two apps cannot show two
  stock values. Rejected: working it out on the phone from its own article
  and order lists — a second copy of the shared-shelf and billing-date rules
  to keep in step, and the phone's order list is not every order.
- It needs WEB_APP_URL and the web deployed with the route. Without either
  the card says it couldn't load and offers Retry; nothing else on the
  screen depends on it.
- WebAPI.request gained a `query` argument: a `?` inside the path was being
  escaped into the path. Nothing else used one.
- Where it sits: above the category folders on an iPhone and above the
  table on an iPad, scrolling away with them. Not shown inside a category or
  while searching — it is the whole catalogue's figures, and the web card
  does not follow a search either. On an iPhone the four tiles stay two to a
  row and a long figure shrinks to fit instead of being cut; the web puts
  them one to a row.
- Read when the screen opens, and again after an import, an added article,
  or closing an article's sheet (it may have been edited there).

2026-10-10 — Dead code removed from the web app (owner: "remove any dead
code") — Only code nothing can reach: no screen, route, script or string
lookup refers to it. Nothing a user can see or do changes. Found with `knip`
(run once through npx, not installed) and `tsc --noUnusedLocals`, then each
candidate checked by hand, including against the phone's sources for routes.
- Files: `components/ui/Expandable.tsx` (no importer; the dashboard's
  ExpandableWidget is a different, live component) with its `.enlargeable`
  CSS and the unused `slideUp` keyframe; `lib/csv.ts` (no importer);
  `app/api/maps/token` (a browser-only MapKit
  token route with no caller — the map asks /api/planning/mapkit-token, and
  the phone never called it).
- Functions with no caller: ChequeStatusPill, CardHeader, StatCard,
  customerRequestsSupported, orderTrashSupported, addDelayNote, logPurchase,
  updateZone, resolveCurrency, money.ts grossProfit, the old upper-case
  amountInWords (invoices use amountInWordsInvoice). logPurchase also read
  stock and wrote it back in two steps, so it was not safe to wire up as it
  stood.
- 15 unused imports and variables, one of them `showDetails` in the product
  form: set when a photo was picked, never read, because Additional Details
  is always shown.
- 19 catalogue strings nothing looks up, two of them only used by the
  removed route. `t()` is typed on the catalogue, so a missed use would have
  failed the type check.
- Left alone on purpose: `scripts/backup.mjs` and `restore.mjs` (run by hand
  from BACKUP-RUNBOOK.md); the row types in `lib/types/db.ts` for tables the
  web does not read yet (they describe the database); the unused entries in
  `lib/motion.ts` and `tapWarn` (the motion and haptic vocabulary — the
  design rules forbid inventing a new curve, so the set stays whole);
  exports that are only used inside their own file (not dead, just exported).
- NOT removed, needs the owner's word: `/api/drive/upload`. The web does not
  call it and neither does the current phone source, but it was written for
  the phone and an older installed build may still post photos to it. The
  tables `payment_delay_notes` and the purchases write path now have no
  writer in the web app; the tables are untouched.
- The phone was not swept. `ArticleDetailSheet.swift` is the one known dead
  file there (2026-09-12); a Swift sweep is a separate step.

2026-10-11 — Dead code removed from the phone app (owner: "do the same for
the phone app") — The same rule as the web sweep the day before: only code
nothing can reach, nothing a person can see or do changes. About 1,500 lines.
- Found with Periphery 3.8 (installed on this Mac with Homebrew; it is not a
  project dependency) reading the compiler's own index of the Billing scheme,
  tests included, so anything a test exercises counts as used. Checked by
  building, re-scanning for what the removals orphaned (two strings), and the
  BillingTests suite.
- Whole files: `ArticleDetailSheet.swift` (the one noted on 2026-09-12),
  `DashboardTabPicker.swift`, `HeaderBar.swift`, `TopTabBar.swift`,
  `Persistence.swift` (Xcode's Core Data template; the app has never opened
  the store).
- 31 functions and 10 types nobody calls, among them the old phone-layout
  dashboard tiles and panels in ManagerDashboardView, SalesView and
  WarehouseDashboardView, `AppDataManager.deductStock` (approval takes stock
  in the database now), `Grv.create`, `DriveClient.file(forSKU:)` and the
  `LocalDataCache` search helpers.
- 57 unused properties (view fragments, formatters, state nothing reads) and
  45 strings nothing shows.
- The scanner is wrong about one thing and the build caught it: a `@State`
  that is only handed on as `$binding` is reported unused. Nine such lines
  were put back (the three `sidebarExpanded`, `approvedExpanded`,
  `rejectedExpanded`, `rejectedWindow`, `warehouseSearchVisible`,
  `showDeleteConfirm`, and the watch's `selectedPage`). Do not trust
  "Unused property" on a property wrapper without building.
- Left alone on purpose, as on the web: every field Periphery calls
  "assign-only" (153 — they are the rows written to the database and the
  payloads sent to the watch and the widgets, so they are read, just not by
  Swift); `SupabaseModels.swift` (the database's row shapes, `SBPayment`
  included); the unused design helpers in `Constants.swift` and
  `InteractionEffects.swift` (concentricStroke, interactivePress,
  tapFeedback, parallaxMotion — the phone's side of the motion vocabulary);
  `description` on the App Intents and the Quick Look `PreviewProvider`
  (read by iOS, not by our code); unused function parameters (changing a
  signature is not a deletion); `PriceReason.discount` (mirrors the web).
- NOT removed, needs the owner's word: the customer sheet has a "Delete
  customer" confirmation that nothing can open (`showDeleteConfirm` is never
  set), and its Delete button only closes the sheet. Either a delete button
  was meant to exist or the dialog should go; both are the owner's call.
  `Billing.xcdatamodeld` is now a resource with no code behind it.

2026-10-11 — The phone's leftover "Delete customer" confirmation is gone
(owner: "remove the leftover delete dialogue") — Answers the question left
open in the entry above. In CustomerDetailView the dialog's switch,
`showDeleteConfirm`, was never turned on, so it could not appear, and its
Delete button only closed the sheet without deleting anything. Removed: the
state, the dialog, and the two strings only it used. No delete button was
added — none was asked for. `AppDataManager.deleteCustomer` and its one
caller were left as they are. `Billing.xcdatamodeld` is still there.

2026-10-11 — The iPhone widgets were redrawn in the system's own style
(owner: "make widgets for the iOS app. like normal widgets … the current
widgets don't look good") — Same four widgets, same `kind` strings and the
same configuration intent, so one already on a home screen stays there; only
how they look, and what they are honest about, changed. The app's side
(`AppDataManager.writeWidgetData`) was not touched: the figures still follow
the 2026-09-18 rule that the widget and the dashboard count the same orders.
- The look: one headline figure, one supporting line, one chart at most,
  drawn straight on the widget background with the system's margins. The old
  ones put four to six grey boxes inside each widget and set type at 7–9pt.
  Sizes now come from the type scale (12 / 14 / 20 / 32 / 40) in three
  weights, with tabular figures on every number. Brand teal is used for
  graphics only; text is primary or secondary, because teal text on white
  does not meet AA.
- Files, all in the widget extension: `WidgetViews.swift` (how they look),
  `WidgetData.swift` (what the app wrote, read once), `WidgetStrings.swift`
  (a `WS` catalogue in the shape of the app's `S`, which an extension cannot
  reach), `widgets.swift` (the declarations). Each view takes its size as a
  value instead of reading the environment, so a test can draw one with
  `ImageRenderer` — that is how these were checked, in light and dark.
- Removed: the Expense donut (drawn at a fixed 75% whatever the figure,
  beside a hard-coded list of five categories) and the "Payments" tiles and
  charts. CORRECTED the same day: this entry first said the app had never
  written payments or expense figures to the widget. That was wrong — only
  AppDataManager and BillingApp had been searched. PaymentsView writes
  `widget.paymentsTotal` and `widget.monthlyPayments`, and ExpenseView
  writes `widget.expenseMTD`, so those figures were real whenever those
  screens had been opened; only the donut's fill, its category list, and
  the sales bars drawn under "Payments" when no payments had been written
  were not. The figures are back — see the next entry.
- "Top sellers" works for the first time. The app writes each seller as
  `{label, value}` and the widget was decoding `{name, sale, pct}`, so the
  list had always been empty.
- "+102% vs last month" became "Last month 91K". The old figure compared
  this month so far with the whole of last month, so it read as a collapse
  for the first three weeks of every month. Rejected: a like-for-like
  month-to-date comparison, which needs a figure the app does not send.
- Gross profit shows only when the signed-in role is manager or admin
  (docs/why-cost-prices-are-hidden.md). The Team widget can be added by
  anyone, and on a salesman's phone the costs are blank, so the figure was
  both not theirs to see and wrong. Team sales and top sellers stay visible
  to everyone, as the salesman's own dashboard already shows a leaderboard.
- Signed out, a widget says "Sign in to FGT Billing to see your figures"
  instead of the last user's numbers — the same rule the watch got on
  2026-09-15. The widget reads `widget.currentRole`, which the app already
  clears on sign-out; the figures themselves are still left in the App
  Group.
- The lock-screen ring for a manager is gone: it was fixed at 60% of
  nothing. A manager gets the figure without a ring; salesman (target) and
  warehouse (today) keep theirs, because those are real.
- The warehouse's small widget says "in queue", not "to pick": the number
  is orders being picked plus orders packed, which is what the medium one
  already called "Total in queue".
- Gallery names are now Sales / Team sales / Warehouse / FGT Billing
  (were "Salesman Dashboard", "Manager Dashboard", "Warehouse Dashboard",
  "Famlist Billing"), and the descriptions no longer promise payments and
  expense.
- Left alone: the Live Activity, the two Control Centre buttons (New Order,
  Scan Order), and the widget's "Metric" setting, which no widget has ever
  read — removing a setting is a removal, so it waits for the owner.
- Money reaches the widget as `Double` AED, as before; it is only ever
  shortened for display there (125K, 1.25M), never added up.

2026-10-11 — The phone's Core Data model is removed (owner: "remove the
Billing.xcdatamodeld") — It was Xcode's template: a single `Item` entity with
a timestamp. `Persistence.swift`, the only thing that could load it, went in
the dead-code sweep, and no Swift file imports Core Data. The app's data is
in Supabase and its own caches, none of which use this model, so there is no
stored data to migrate. The folder is a file-system-synchronised group, so
deleting it needed no project edit; a clean build passes and no longer
bundles a compiled model.

2026-10-11 — Payments and expense are on the widgets (owner: "add payments
and expenses to the widget") — Puts back what the redesign above took off,
on a wrong premise (see the correction in that entry), in the new style.
- Words: "Collected" and "Expense", the app's own (S.payments.collected,
  S.expense.title). Collected is confirmed payments this calendar month —
  `Aging.fetchPaymentsSummary().received`, the figure the Payments screen
  and the manager's dashboard already show.
- Sales widget: "Collected 50.2K" under the headline on small and medium
  (on medium it takes the "Last month" line's place); on large a Collected
  figure beside Draft / Waiting / Approved, and the six-month chart becomes
  pairs of bars, sales in teal and collected in blue, with a legend. Blue
  is what the old widget used for payments. For a salesman these are their
  own collections; for a manager, everyone's — the scope the Payments
  screen already applied.
- Team widget: Collected and Expense as rows on medium and, on large, in a
  two-by-two block with Gross profit and Pending at the top right (the
  "orders pending approval" line at the foot moved up into it). On medium
  the Top seller row gives way when both figures are present — four rows
  is what fits — and stays on the large widget's list. The Team small
  widget is unchanged: one figure and the pending count.
- On the Team widget both show to a manager or admin only. On a salesman's
  phone "collected" is their own collections, which would be wrong under
  "Team", and what the business spends is not theirs to see. The old
  manager widget showed its expense tile to anyone who added it.
- No expense on the Sales widget and none on the lock screen: neither had
  one before.
- New: `Billing/WidgetFeed.swift`, one place that writes these figures.
  PaymentsView and ExpenseView now call it instead of each writing to the
  App Group themselves, and ManagerDashboardView calls it too, from the
  payments and expense loads it already runs on every open. Before, the
  figures only refreshed when someone opened the Payments or the Expense
  screen. A salesman's still refresh only from the Payments screen — the
  salesman's dashboard does not load a payments total, and adding a fetch
  there was not asked for.
- Each figure is stamped with its month (`widget.paymentsMonth`,
  `widget.expenseMonth`, "2026-10") and the widget draws it only while
  that is the current month. Otherwise on the 1st it would show last
  month's total under "this month" until the right screen was opened.
  With no figure for this month the widget shows nothing in its place —
  the Sales medium falls back to "Last month", the chart to single bars.
  Rejected: showing zero, which reads as "nothing collected".
- The dashboard's six bars leave out bounced and returned cheques
  (`monthlyPaymentsData.confirmed`); the Payments screen's count every
  confirmed payment. Whichever screen loaded last wins. Left as it is —
  making them agree is a change to one of those screens, not to the widget.
- No expense breakdown by category. The old donut's category list was the
  made-up part; a real one would need the app to send categories, which
  was not asked for.

2026-10-12 — Three home-screen widgets became one that follows the signed-in
role (owner: "There are many widgets. most of them just show the same thing.
remove the unnecessary widgets" — asked which, the owner chose one role-based
widget, in small, medium and large, and to keep the lock-screen one) —
Sales, Team sales and Warehouse are no longer separate entries in the widget
gallery. One widget, "FGT Billing", shows the warehouse its queue, a manager
or admin the team, and anyone else their own sales (`HomeWidgetContent`).
The three views are the ones designed on 2026-10-11, unchanged.
- Why they looked the same: for a manager the Sales widget counted every
  order, so it led with the same figure as Team sales, and the lock-screen
  widget with it again.
- What each role no longer has, both told to the owner before the choice: a
  manager has no New order button, draft / waiting / approved counts,
  target bar or 30-day line on a widget (those are the salesman's view);
  a salesman has no team view. Nothing was added to either view to make up
  for it.
- This supersedes two lines of the 2026-10-11 entries. "Team sales and top
  sellers stay visible to everyone" — no longer, only a manager sees the
  team view. And the role checks on gross profit, collected and expense
  were taken out of the team view, because it is now only ever drawn for a
  manager or admin; the comment on `TeamWidgetContent` says to put them
  back before showing it to anyone else.
- The widget keeps the `kind` "ManagerDashboardWidget", so one already on a
  manager's home screen carries on as the new widget. Widgets placed from
  the Salesman or Warehouse entries have no kind to belong to any more and
  have to be removed and added again, once. Rejected: a new kind, which
  would have made everyone re-add. Keeping all three kinds alive and
  hiding two from the gallery is not something WidgetKit offers.
- The warehouse view gained a large size, because one widget comes in one
  set of sizes. It shows the same six figures as the medium (in queue,
  today's progress, pending / picking / packed) with a bar for each stage —
  nothing new is sent or counted.
- The lock-screen widget is unchanged; it already followed the role.
- Still left alone: the Live Activity, the two Control Centre buttons, and
  the "Metric" setting no widget reads.

2026-10-12 — The phone's dashboard leaderboard is drawn at the size of the
cards around it (owner, with a screenshot: "the salesman leaderboard widget
text is too big") — on a phone the Sale card's title was 28pt, the team
total 42pt and every row 30pt, all in the black weight, while the Payments
and Expense cards beside it title themselves at 14pt bold. At that size
"AED 7006.40" broke onto two lines and "Shamseer" was cut to "Shams…".
Now: title 14 bold, total 24 bold, each row 16 (name semibold, amount
bold), all from the type scale. Same capsule rows, colours, order, tap to
open the salesman, and the same figures.
- The amount is held to one line and a long name gives way first, because
  the amount is the thing being read.
- Rows are a fixed 44pt, the touch-target minimum, since each one is a
  button. The list is as tall as its rows up to the 270pt it was capped at
  before, then scrolls; left at "up to 270" a short list would have kept
  empty space under it now that the rows are smaller.
- Only the phone layout changed. The iPad/Mac table in the same card and
  the leaderboard on the Sales screen were not complained about and are as
  they were.

2026-10-12 — "Picked by" names the picker, and a picker's own lines are no
longer labelled as a colleague's (owner, with a screenshot of "Picked by
69A31176-6B2B-…": "it shows the user UUID instead of their name. (check if
fixed)") — Checked. The id in the screenshot is the warehouse login
"Sandeep." (full name Sandeep), read from the live users table. The name
fix was already in the phone's code, committed 2026-10-10 (45dab4d), and
does resolve it: `picked_by_id` is `users.id` from every writer (the phone,
the web's update-picked-qty, manager_edit_order), and the phone looks it up
in the users it already fetches. A build made before that date shows the
id; the next build shows "Picked by Sandeep".
- One thing that fix left wrong, corrected today: it turned the signed-in
  user's own picks into their full name too, while the pick screen decides
  "mine" by comparing with the username (which is what a tick writes
  locally). So after a refresh Sandeep's own lines read "Picked by Sandeep"
  in a colleague's colour instead of showing the description in the colour
  he chose in Settings. A user's own picks now keep the username; "mine" is
  decided by id at the one place orders are read (`fetchOrdersAsync`).
- Left as it is: the order cards on the warehouse and manager dashboards
  list who is picking an order by the same value, so the signed-in user
  appears there under their username and colleagues under their full name.
  Changing that means carrying the picker's id through the Order model,
  which was not asked for.
- Two logins share the full name "Bilal Ajnaz" (bilal, bilalwh) and two
  share "Sandeep" (one a deactivated salesman), so a full name does not say
  which login picked. Nothing was changed for this; it is data.

## 2026-10-12 — Everything on the web is owed to the Mac app

Owner: "Make everything in the web app appear in the macOS catalyst app. it
should function same. Always remember to do this."

2026-10-12 — The Mac app is the iPhone app built for Mac Catalyst (the
`Billing` target already had it switched on, and it builds), so "the Mac app"
means the Swift app: one change serves iPhone, iPad and Mac. It was read
against the web one screen at a time and the differences are listed in
docs/MAC-PARITY.md, most serious first — figures that disagree before
features that are missing. That file is the running list; tick it as items
ship.
- This settles every entry above that says "Web only" or "Phone not changed
  yet… asked the owner before mirroring" (the month chooser, the corrected
  GP, the Orders and Customers Adjust View, This month, stage values, the
  Customers and Expenses summary cards). They are owed, not deliberate.
- Read as: the web is the reference for what a screen shows and how a figure
  is worked out. Not read as: remove what only the phone has (widgets, Live
  Activity, the watch, a salesman's goal editor), or redraw the Mac to look
  like the browser. Where matching the web would take something away from
  the phone — the 0–50% payment discount stepper against the web's AED
  amount, a salesman editing an order that is in picking, the Expense
  screen's month picker — it is listed and left for the owner (rule 1).
- From now on a web change is not finished until the Swift app has it and it
  has been built for the Mac, not only for the iPhone simulator.

2026-10-12 — Gross profit on the phone and the Mac is the web's (2026-10-01
above): each order's sale net of the order discount, less the cost of its
lines; a line with no cost on record is left out of both sides; an order with
no lines (every imported invoice) is left out entirely; GP % is of the sale
that has a cost behind it and reads "—" when none has. Until today the Swift
app counted an uncosted line as all profit, never saw the order discount, and
divided by the whole month's sale. One function (`Analytics.grossProfit`)
now feeds the Dashboard, Sales, the salesman drill-down's Avg. GP % and the
home-screen widget's figure.
- An order line now remembers whether its cost was missing or zero
  (`OrderItem.costKnown`); before, both arrived as 0.
- The Sales GP card says how much sale was left out, in the web's words.
- An order with no stored subtotal (none in the live data once billed) still
  counts picked lines only on both sides, as the phone always has.
- Left alone, as on the web: the "GP" row inside an order being edited still
  counts a line with no cost as all profit.

## 2026-10-12 — Speed on the iPhone, iPad and Mac

Owner: "Make the iOS and iPadOS and MacOS app faster." One app, built three
ways, so one change. Where the time went was looked for before anything was
changed, and it was in how the app syncs, not in any one screen. Sized
against the live database on the day: 658 orders, 1,948 lines, 360
customers, 1,758 products. Nothing a screen shows was changed.

2026-10-12 — A burst of live changes is one reload (`RefreshCoalescer`), as
on the web since 2026-10-06. Saving an order changes its row and each of its
lines, each change arrives as its own realtime event, and each event started
its own reload of the whole order book, queued one behind the other — a
twenty-line order was twenty downloads, twenty redraws and twenty cache
writes. The first event now waits 400 ms for the rest, then one reload runs;
an event that lands during the reload gets one more afterwards; a reload
never overlaps itself, so an older answer cannot land after a newer one.
- Cost, accepted: a change made on another device shows up to 400 ms later.
  The web's figure, kept the same so the two agree.
- Not the web's exact rule: the web waits 400 ms after the LAST event, this
  waits 400 ms after the FIRST. A steady stream of events would otherwise
  never reload at all.

2026-10-12 — The sync's reads go out together. They queued: users, then the
three lists, then settings, then zones, and inside the order read, orders,
then users, then lines, then base prices — ten round trips end to end, now
two (the second page of a list longer than 1,000). Same reads, same pages,
same handling when one fails. `Paging` is untouched.
- Timed from this Mac against the live database, the first page of each read
  over one connection, six runs: 1.66–1.79 s one after another, 0.53–0.69 s
  together.
- Seen once and not again: with each read on a connection of its own (eleven
  at once, which is not how the app connects), one run stalled for 60 s. If
  the "Syncing" pill is ever seen to hang, this is where to look first.

2026-10-12 — A list that comes back the same as the one held is left alone:
not published, not written to the cache, not sent to the watch or the Live
Activity. This is every sync where nothing changed, and every live event
caused by a change made on this device (it is on screen before it is sent).
`Customer`, `Article`, `Order` and `OrderItem` are `Equatable` for this.
- One redraw per full sync is kept on purpose (`hasSyncedOnce` and its two
  neighbours are still assigned every time). It is what shows whatever is
  not `@Published` — the user list, the zones, the "does this database have
  the column" flags. A sync used to cause eight or more.

2026-10-12 — Cache files are written off the main thread (`CacheWriter`),
on one queue so they land in the order asked — sign-out's emptying of the
cache still comes last. Measured on real-sized data: 128 ms to encode and
encrypt the three lists, on the main thread, after every sync, and again for
`LocalDataCache`'s copies of two of them. `Customer`, `Article` and
`OrderItem` are `nonisolated` (as `Order` and `User` already were) so they
can be encoded there.
- Consequence accepted: a write is queued, not finished, when `persist`
  returns. Killed in that instant, the cache is one change behind and the
  next sync corrects it. The offline pick queue and drafts have their own
  storage and are not involved.

2026-10-12 — Two things that redrew every screen for no reason no longer do.
`debugLog` is not `@Published` (no screen shows it; every line written to it
redrew everything, five or so times a sync). `isSyncing` lives on its own
small object (`SyncActivity`) watched only by the "Syncing" pill.
- The first sync finishing still eases the lists in: that animation followed
  `isSyncing` and now follows `hasSyncedOnce`.

2026-10-12 — No sync starts before it is known who is signed in. Coming to
the front at launch started one while the user's own record was still on its
way. That was a wasted sync, and a race: if the user list answered first,
the product list was read as a non-manager, without the four manager figures
(`vac_override` and its neighbours), and `updateArticle` writes all four
back — as null, for a product the manager then edited before the next sync.
Not seen happening; read from the code. Closed either way.
- Also: a reload that answers after sign-out is dropped, and anything
  waiting in a coalescer is cancelled at sign-out.

2026-10-12 — NOT done, and why.
- Reading the cache at launch stays on the main thread: 42 ms measured, plus
  19 ms for `LocalDataCache`'s second copy. Moving it risks a stale cache
  landing over a fresh sync for a gain nobody would see.
- A sync on every return to the front stays. On the Mac that is every click
  back into the window; it is now one redraw when nothing changed, and
  skipping it would leave a phone that slept through a change out of date.
- The dashboards still work their figures out again on each redraw (23 ms a
  redraw in a debug build, on 658 orders). With redraws now rare this is
  small; it grows with the order book and is the next thing to look at.
- Date formatters are still created per row in about eighty places. Real,
  small, mechanical; left for a pass of its own.
- Showing the dashboard from a remembered sign-in before the user's record
  has been fetched would save one round trip at every launch. It changes
  what a deactivated user sees for a moment, so it is the owner's call.
- NOT measured on a device, and the app was not run signed in. The cache
  and redraw figures are from the simulator on this Mac, the network figures
  from this Mac's own connection.

## 2026-10-12 — Mac app, first batch: the figures that disagreed

All in the Swift app (iPhone, iPad, Mac). Built for the Mac; the money and
gross-profit unit tests pass. Not run signed in — the app cannot be signed in
to from here — so each screen below is compiled and read, not watched.

2026-10-12 — The Dashboard's Profit is gross profit less the month's
expenses, as the web's tile is; it showed gross profit twice. On the Mac's
banner it sits under Gross profit, and the sale section says how many orders
the figure is the sum of — the web's four tiles (Sales, GP, Profit, Orders)
inside the banner the Mac already has, rather than a second row of tiles.

2026-10-12 — The Dashboard's Pending / Waiting / Packed count every order at
that stage, whenever it was taken — "a reading of today" (2026-10-01). They
counted only orders created this month, and Packed took in orders still
being picked.

2026-10-12 — The Dashboard's expense figure is bounded by local calendar
dates at both ends (the fault the web fixed on 2026-10-01: local midnight on
the 1st sent as a UTC instant is the evening before), is summed in fils, and
puts an entry with no category under its type.

2026-10-12 — An order's row shows what the web's row shows
(`Order.listTotal`): the stored total once billed — imported invoices with no
lines read AED 0.00 before — and what the lines come to until then. On the
Mac's Orders table, Received is the confirmed money against the order and
Balance what is left; they were placeholders (a billed order read as paid in
full, anything else as all owing).
- Read once for the billed orders in the list when it opens, and again when
  that set changes. Not live: a payment confirmed while the list is open
  shows on the next visit.

2026-10-12 — The order-wide discount a manager sets on the web
(`orders.discount_amount`) is read by the Swift app and comes off before VAT
wherever it works a total out: approval, every save of an order, the row
amount of an unbilled order, and the totals inside an order, which now show
an "Order discount" row. Before today the app never read the column, so
approving a discounted order on the Mac billed it at full price, and any
save from the Mac (a pick tick included) rewrote its totals from the lines.
- It cannot be SET from the Mac yet; that is on the list.
- Not `Order.discountAmount`, which is the lines' own discounts added up
  for display (2026-09-26) and is still never stored.
- The totals inside the manager's order still say "VAT (5%)" and work at 5%;
  the stored figures use the customer's zone rate, as before. Listed.

2026-10-12 — A new expense is dated by the day it is where it was entered.
`expenses.date` is a calendar date and the app sent an instant, so the
database kept its UTC day: an imported row (read as local midnight) landed a
day early, and so would an expense typed between midnight and 04:00.

2026-10-12 — Reports. Sales is month to date, before VAT, by billing date,
with every active salesman listed at zero if need be (it was all-time, VAT
included, under a CSV heading that said "month to date"). The Balance sheet
sums `subtotal`, not `total`, starts the month at local midnight, and has
the web's CSV download. Customer Aging and Statement Summary use the same
outstanding-invoice arithmetic as the Customers page, so goods returns come
off.
- Two faults found on the WEB while matching it, not fixed here (rule 1 —
  raised with the owner): lib/queries/reports.ts dates the month's expenses
  from the UTC date of local midnight, which here is the last day of the
  month before; and it reads the month's order lines in one unpaged request.
- Aging and Statement Summary still list inactive customers by name; the
  web shows "—" or leaves them out. The Swift customer model has no
  active flag. Listed.

2026-10-12 — Invoices lists billed orders only, dated by billing date, with
the web's four sorts in the same menu the Expense screen uses. It listed
anything past pending, so orders still in the warehouse with no invoice
number appeared. Download All still takes the newest 200.

2026-10-12 — Signing in. A deactivated account is signed out and told so; it
used to be let in. A session with no profile gets the web's "signed in, but
no profile" explanation and a Sign out button instead of a silent login
screen. A failed profile read says it failed. Return in the username field
moves to the password, or signs in when there is one. The sidebar remembers
being pinned (per device, like the browser) and hover no longer undoes a pin.
- Deactivation takes effect at the next launch or sign-in; the web checks on
  every request. Not changed.

2026-10-12 — Expenses. The row shows the type and category as stored (a
Fixed "internet" expense read "Variable / Other", from a built-in list of
seven categories). Add, edit and import save the category as typed — they
lowercased it, which split "Fuel" from "fuel" on the web's chart. A Notes
field, as the web has. The summary card (2026-10-10) is on the app, read from
the web's /api/expenses/summary like the Products card. The import follows
the web's rules: a row needs a type, a category, an amount and a date.
- Consequence: the import no longer guesses a type from the category, so a
  sheet without a Type column imports nothing and says why. The sample file
  has always asked for it.
- The tabs became a pinned header so the card can sit above them and scroll
  away; otherwise a phone had no room left for the list.
- Rows the phone saved lowercase before today stay lowercase until edited.
- Left for the owner, because matching the web would take something away:
  the Expense screen's month picker (the web lists every date), the block on
  future dates, and the amount having to be above zero.

## 2026-10-12 — The app opens on a remembered sign-in

Owner, from the list of what the speed pass left alone: "Showing the
dashboard from a remembered sign-in." Asked what should happen with no
signal, when the account check cannot run: "7 days".

2026-10-12 — The app keeps the server's last answer to "whose session is
this" — the `users` row — and when it was given (`RememberedSignIn`, an
encrypted file like the other caches). A launch that finds a session and a
kept answer for the same account opens on that person's dashboard and starts
the sync at once. It used to show the sign-in screen until the row had been
read, a round trip on every launch before anything else began.
- The check is not skipped, it is no longer waited for. It runs behind the
  dashboard and does what it did: a deactivated account is signed out and
  told so, a session with no profile gets the "no profile" card. This is the
  2026-10-12 "Signing in" decision unchanged, and deactivation still takes
  effect at the next launch.
- Consequence accepted by the owner: a deactivated person sees their
  dashboard, with what was already on the phone, until the check answers —
  normally under a second.
- A role or name changed since last time: the dashboard opens as the old one
  and switches when the check answers. A sync that began under the old role
  is run again under the new one (`syncAll`), because the product columns
  read depend on the role. Without that, the race closed this morning — a
  manager's product list read without the manager's figures — would have
  come back for exactly this case.

2026-10-12 — With no connection the kept answer is good for seven days from
the last time the server confirmed it (owner). Inside that, the person is let
in to what the phone already holds, and the check is made as soon as the
connection returns or the app next comes to the front. Past it, the sign-in
screen and "Connection error", as before.
- This is new: until today a launch with no signal stopped at the sign-in
  screen for everyone. The offline pick queue already existed for a picker
  who loses signal with the app open; this is the same person opening it
  there.
- Every successful check moves the seven days forward, so a phone in daily
  use never reaches the limit.
- The limit is applied at launch. An app left open and offline past seven
  days is not thrown out until it is next opened.
- A confirmation dated in the future — a clock set back to stretch the seven
  days — is not trusted. A clock set back by less than that cannot be told
  from an honest one, offline.
- The kept answer decides which dashboard is drawn before the server
  answers, and nothing else. What a session may read or write is the
  database's decision. It is removed on sign-out, on deactivation and on "no
  profile".

2026-10-12 — Not changed: `AppDataManager.resolveCurrentUser` still reads the
same row for itself at launch, so the row is read twice. It also does not
look at `is_active`, so a deactivated account's sync can start before
BillingApp signs it out. Both were so before today.

2026-10-12 — NOT tested signed in. The rule (same account, active, within
seven days, a future date refused) and the file are unit-tested; the app
builds for the iPhone simulator and for Mac Catalyst and was launched signed
out. Opening on a remembered sign-in, the offline launch and the deactivated
case need a real account, which this session does not have.

## 2026-10-12 — Three differences the owner settled

Asked which app should give way on each; the owner: "1 - use the web.
2 - make it like that of the web. 3 - change for the web." The third was
asked again as a choice, since it reads two ways, and the answer was
"Change the web".

2026-10-12 — Logging a payment on the phone and the Mac takes the discount
as the web does: an AED amount on top of the cash, for a manager or an admin.
It was a 0–50% stepper carved out of the amount typed, and an admin did not
get it. Amount 1000 with discount 100 now stores cash 1000, discount 100 and
settles 1100 of invoices on both apps; the app used to store cash 900 and
settle 1000. The allocation functions themselves did not change.
- The field is always shown, like the goods-return field beside it; the web
  hides its own behind "+ Add discount".
- The "Net amount" row went with the stepper: it had nothing left to say.
- The web's "exceeds outstanding" hint was added under the amount.
- Editing a payment already took an AED discount on both; untouched.

2026-10-12 — The phone's and the Mac's Expense screen lists every expense,
as the web's does. The month picker is gone. "Total:" above the list is the
sum of the rows listed (every date, after the tab, the type filter and the
search), and the donut is always this month — on both tabs, whatever is
filtered. Future dates are allowed.
- The app reads every expense in pages. The WEB's list, donut and export
  are one unpaged read each and stop at the newest 1,000 expenses; not
  copied, and not fixed here — raised with the owner.
- The export is every expense, not the filtered month, because the web's is.
- Row dates carry the year now that the list spans years.
- Still as it was: an amount has to be above zero (not asked), and the empty
  donut is drawn where the web hides the card.

2026-10-12 — On the web a salesman can change the lines of their own order
while it is in picking, and can ask for an edit on their own approved order.
The phone always allowed both; the web stopped a salesman at pending.
Picking is where an order lands when a manager grants an edit request, so
this is what makes a granted request usable from the browser.
- One rule in lib/salesmanEdit.ts, used by update-item, add-item,
  remove-item and the order screen. Quantity, add and remove only: a price
  is still a manager's on the web, as it was at pending.
- update-item writes with the admin key for this case, after checking who
  is asking, whose order it is and its stage — as add-item and remove-item
  already do past acceptance. A write the database declined would otherwise
  report success with nothing changed.
- The salesman's button is always "Request edit", whatever the admin's
  switch says: reopening without approval puts stock back and clears an
  invoice's totals, which the switch hands to the warehouse, not to a
  salesman (2026-09-19, which left exactly this for the owner).
- NOT copied from the phone, and it is a fault there: the phone also lets a
  salesman request an edit on an order that is accepted, waiting or packed.
  Granting any edit request puts the order's stock back on the shelf — on
  both apps — because once the status is `edit_requested` nothing records
  what it was before. For an order that was never approved, no stock had
  been taken, so the grant adds stock that never left, and a later approval
  takes it once: the shelf ends up over by the order's quantities. Denying
  such a request marks the order approved without billing it. The web
  offers the request on approved orders only, where both outcomes are
  right. The phone is as it was; raised with the owner (rule 1).

2026-10-12 — The phone's salesman "Request Edit" is offered on an approved
order only (owner: "yes", to the fault described above). It was also offered
on accepted, waiting and packed orders, where a grant added stock that had
never left the shelf and a denial marked the order approved unbilled. Same
rule now as the web's button and the warehouse's on both apps.
- It is always a request to a manager, whatever the admin's switch says.
  With "order edits need approval" off, the phone's button read "Reopen for
  Edit" and called reopen_order_without_approval, which the database refuses
  to a salesman (RUN-ME-26), so it failed every time. This is what
  2026-09-19 above said the phone did; the code had drifted from it.
- Nothing is done about a request already waiting. If the Inbox holds an
  edit request a salesman made on an order that had not been approved,
  granting or denying it still goes wrong, because nothing on the row says
  what stage it came from. A manager can move such an order on the web
  (Orders → the order → its stage) instead of answering the request.
- A salesman who needs a change to an order still in the warehouse asks a
  manager, who can edit an order at any stage (2026-09-25).

2026-10-13 — An order's Gross profit row shows the amount and the GP %, worked
out as the Orders list and the Dashboard work it out (owner: "make sure the
gp shows on the order. near the total. the percentage and amount").
- Web, Orders → an order: the "Gross profit" row under Total now reads
  "AED 1,234.56 · 32.5%" for a manager or admin. It showed only the amount,
  and that amount counted a line with no cost on record as all profit — the
  inconsistency 2026-10-06 left alone. It is now gpFilsByOrder's arithmetic,
  done in fils in OrderDetail itself: the lines net of the order discount
  less their cost, an uncosted line left out of both sides, GP % of the
  costed sale. A " *" and a hover hint say when some of the sale was left
  out; "—" with a hint when none of the order has a cost. The row is drawn
  whenever the order has lines; for anyone but a manager every line comes
  back uncosted, and the row is not drawn for them at all (isManager).
- iPhone, iPad and Mac, the manager's order editor: its "Live GP" row had the
  amount and a whole-number %, but the old sum (an uncosted line as all
  profit, no order discount, % of the gross subtotal). It now uses the same
  rule through Analytics.grossProfit(lines:saleFils:), split out of the
  private grossProfitFils(of:) so the Dashboard, Sales and this row cannot
  drift apart again; one decimal on the %, " *" and a line under it for
  uncosted sale, "—" and "No cost recorded for this order" when nothing is.
  The row stays where it was, between the order discount and VAT.
- Not touched: the GP row on the phone's New Order screen (NewOrderView),
  which is a draft being composed and still uses the old sum, and the
  Orders list's GP column on the Mac, still owed (docs/MAC-PARITY.md).
- Same day, a fault in the first cut: the row's arithmetic was in a useMemo
  placed below the order's loading return, so the hook count changed between
  renders and every order opened to "This screen didn't load" (React error
  310). It is plain arithmetic now; it is one order's lines, nothing to memo.

2026-10-13 — The database snapshots the article's cost onto every new order
line (RUN-ME-36). Owner: "The GP is not showing. and also product wise GP is
not even there. it used to be there." The order's four lines had no
unit_cost, though each article has a cost. Every order like it was made by a
salesman on the phone since 3 Oct: the phone writes a line's cost only when
the session is a manager's (AppDataManager.unitCostSnapshot, 2026-09-18),
because a salesman may not read products.cost (RUN-ME-4); the web's create
route fills it under the server key, so web orders were fine. 206 lines
from 25 Sep to 12 Oct, all for costed articles; none for an uncosted one.
- A BEFORE INSERT trigger on order_items, security definer, fills unit_cost
  from products.cost when the line arrives without one and the article has
  a cost above zero. A line sent with a cost keeps it. The salesman still
  cannot read the figure back. This is the same snapshot the web route and
  manager_edit_order already take, now taken in one place for every client.
- The same SQL fills today's cost in on the 206 lines. For lines up to three
  weeks old that is the cost of the day or within fils of it; a figure beats
  leaving a fifth of October's sale out of GP. Nothing on orders is updated,
  so no sale is re-dated.
- The phone is not changed: it keeps sending a cost when it can, and the
  trigger covers the rest. Until the SQL is run, nothing is different.

## 2026-10-14 — Payment terms per order (RUN-ME-37)

Owner: "ability to edit payments terms of specific orders. (shows in the
pdf)". Every invoice printed the same "INVOICE TO 30 DAYS" under Payment
Terms.
- `orders.payment_terms`, text, null for every existing order. Null prints
  the standard terms, so no invoice changes until a manager writes terms on
  that order. Free text, not a number of days: the cell is printed words
  ("CASH ON DELIVERY", "60 DAYS"), and nothing else reads it.
- Not tied to the Due Date. The Due Date still comes from the customer's
  overdue window, and aging/overdue are untouched. Linking them would mean
  parsing free text; say so if a different number of days should also move
  the Due Date.
- At most 40 characters (database check, form limit). The cell is a sixth of
  the page; the standard terms stay on one 7.5pt line, longer terms wrap to
  two smaller lines inside the cell on both PDFs.
- Who: manager and admin, in the web's Edit order details sheet (beside PO
  number) and the app's order editor — the same people and places that edit
  the PO number. Written only when changed, so an un-migrated database still
  saves everything else; the field is shown disabled (web) or hidden (app)
  until the column exists. A change carries the Edited stamp, like any
  other field in that sheet.
- Where it prints: the web invoice PDF, the bulk invoice zip, the phone/Mac
  invoice PDF and the phone's invoice Excel. The web's invoice Excel has no
  header block, so it has no Payment Terms cell; not added.
- The phone's PDF and Excel printed the Payment Terms heading with an empty
  cell; they now print the order's terms, or the standard ones, as the web
  always did.
- Customer statements keep their fixed "PAYMENT TERMS: INVOICE TO 30 DAYS"
  line — a statement covers many orders.

## 2026-10-22 — Additional changes on an order (RUN-ME-38)

Owner: "in an order add an option called additional changes, where the
manager/admin can edit payment terms, remove or change VAT", and, asked what
else: "VAT no of the customer and our VAT no, removal or adding, due date,
order discount". Chosen with the owner: VAT is the customer's rate, none, or
another %; one new button holds everything, and payment terms move into it;
it works at any stage.
- Three columns on orders. `vat_rate_override` numeric fraction like
  zones.vat_rate, null = the customer's zone rate, 0 = no VAT, checked 0–1.
  `invoice_customer_vat_no` text, null = the customer's own, "" = none
  printed, else that number, ≤ 30 characters — one column with three states
  rather than a flag plus a text, so the two cannot disagree.
  `invoice_shows_our_trn` boolean not null default true.
- Only a manager or admin may set them: a BEFORE INSERT OR UPDATE trigger
  raises 42501 for anyone else who is signed in. It only raises, never
  rewrites, so it cannot re-date a sale. The server key and the SQL editor
  (no auth.uid()) pass, as the routes and repairs need. A salesman's own
  order could otherwise be saved with no VAT straight through the public
  anon key. Payment terms, due date and discount keep the guards they had.
- manager_edit_order (RUN-ME-31's text, copied line for line) takes the
  order's own rate before the zone lookup; lib/orders-server.ts orderVatRate
  does the same for recalcOrderTotals and the approval route, the list totals
  of unbilled orders take it too, and on the phone AppDataManager.vatRate(for:)
  serves the approval and the header save — which runs on every tick and
  note, and would otherwise have put a removed VAT back on.
- The due date is `orders.extended_due_date`, the date the customer page's
  "Extend due date" and approved extension requests already write — one due
  date per order, not two. The invoice now prints it when set (web
  dueDateFor, phone InvoiceTemplate.dueDate); before, neither invoice did.
  Aging is unchanged: it still counts an order's days from that date, so it
  turns overdue the customer's threshold after it. Raised with the owner,
  who chose to keep it (2026-10-22: "Keep overdue as it works today (the
  customer's overdue days counted from the due date)").
- New route /api/orders/additional-changes (GET: is RUN-ME-38 in, and the
  customer's rate; POST: only the changed fields). A VAT or discount change
  re-adds the order through manager_edit_order with no line changes; if that
  refuses (a discount over the order's worth), the fields just written are
  put back. An invoice imported without lines has its VAT worked out again
  on its stored subtotal and cannot take a discount here.
- Payment terms left Edit order details (web) and the editor's customer card
  (phone); the due-date toggle left the phone editor too, and its Save no
  longer writes a due date of its own, so it cannot undo the sheet. The
  inline Order discount on the web's totals stays — it is where the figure
  is shown, and the sheet is a second way to the same column.
- The web invoice PDF, Excel and bulk zip did not take the order discount
  off (their footer was the lines added up). With a discount they now show
  it and work VAT out once on what is left, as the stored total does; the
  lines' own VAT column then adds to more than the VAT charged, by the VAT
  on the discount. Without one the footer is exactly as before.
- The phone's PDF and Excel backed VAT out of the total at a fixed 1.05 and
  printed "VAT No:" with nothing after it. They now use the order's own
  figures and print the number; the VAT cell shows the rate when a VAT No is
  printed, as the web always did. The editor's "VAT (5%)" label (listed
  2026-10-12) now shows the rate the order is billed at.
- The phone wrote extended_due_date as a UTC day while reading it as a local
  one, so in UTC+4 every save of an order moved its due date back a day.
  Both sides now use the device's calendar (AppDataManager.calendarDay).
- Not touched: Reports' VAT provision (a flat estimate on the month's sales,
  not per order); statements' fixed payment-terms line; the new-order screen
  on the phone, which drafts at the customer's rate.
- Seen, not fixed: lib/orders-server.ts stampEdited writes `edited_by`, but
  the live column is `edited_by_id` (manager_edit_order and the phone use
  that), so the web's Edited stamp from Edit order details has never landed.


## 2026-10-22 — A character the PDF font cannot print no longer fails the PDF

Invoice #4577's Export PDF answered HTTP 500. The web's PDFs draw in
Helvetica, a standard PDF font that holds only the Western (WinAnsi)
characters, and pdf-lib throws on any other — so one zero-width space, tab,
"Ⓡ", emoji or Arabic word in a customer name, address, description, SKU,
PO number, terms or VAT No failed the whole document. (The live order was
not read; the cause was reproduced from its item names with the same
characters. The order is marked Imported, where such marks come from.)

- Fixed where the fonts are made, `embedPrintableFont` in lib/pdf/invoice.ts,
  which the invoice (single and bulk zip), the customer and salesman
  statements and Settings' PDF list export all use now. Field-by-field
  cleaning would miss the next field someone adds.
- What it prints instead: whitespace of any kind → a space; invisible marks
  (zero-width, direction marks, BOM) → nothing; a lookalike → its plain form
  by Unicode NFKC (Ⓡ → R, ﬁ → fi); anything else → "?". Every character the
  font has, including ® ™ é and curly quotes, is untouched.
- Arabic therefore prints as "????". Printing it properly needs an Arabic
  font embedded in the PDF (and @pdf-lib/fontkit, a new dependency) — not
  asked for, so not done.
- The phone and Mac draw their own PDFs with the system's text engine, which
  prints every character; nothing to change there.

## 2026-10-23 — The phone's statement takes a customer's invoices by id, as the web does

The owner: the web shows a customer's statement correctly, the iPhone app
shows only some of it, with the wrong amount. The web reads a statement's
invoices by `customer_id` (lib/statement.ts, CustomerDetailView's aging).
The phone picked them from its synced order list by `customerCode` — and
that is the code in the order's `customer_snapshot`, the one the shop had
when the order was taken. Every invoice taken under a shop's earlier code
(or with a different case: the customer sheet compared exactly) dropped off
the phone's statement, its export and its total. The live data was not read;
this is the only difference in how the two pick invoices.

- `Order.customerId` (orders.customer_id) now comes down with every order,
  and `Order.belongs(toCustomerIds:codes:)` decides whose an order is: by id,
  and by code only for an order cached on the phone before this version,
  until its next sync.
- Used by the customer sheet's on-screen statement and by the PDF/Excel
  statement export (single shop and shop group).
- The customer sheet's balance per invoice is now aging's own `balance`,
  the figure the web prints, instead of the order's total minus aging's
  `paid` worked out again on the phone.
- Same day, owner said yes: the Customers list's order count and last
  order date (ManagerCustomersView.loadBalances) now group by customer id
  too, by code only for an order cached before it carried one.

## 2026-10-23 — Bug sweep of the web app

The owner asked to find and fix bugs in the web. Fixed:

- **Log payment:** changing the customer cleared the invoices but kept the
  first customer's cheque bank and payer details, which were then saved on
  the second customer's cheque and remembered for them.
- **Customer statement, extend due date:** the saved date did not show for
  ~10 s because the aging copy was not dropped (now `invalidateAging()` and
  `invalidateOrderFacts()` in `extendOrderDueDate`).
- **Dates after midnight:** a new cheque date, a new expense date, a payment
  switched to cheque, and the date picker's latest day used the UTC day, so
  00:00–03:59 Dubai gave yesterday. Now `localDateKey`. The Reports balance
  sheet's month took in the last day of the month before, for the same reason.
  Customer and salesman statements print "today" in Asia/Dubai.
- **Order lines:** clearing a qty, price or GP box and clicking away saved 0
  (and a cleared picking box recorded a pick of 0). An emptied box now
  cancels. The picking box re-reads the saved pick after a refused save or
  another picker's change.
- **Payment amount** is rounded to two places on create, as on edit.
- **Warehouse picks after approval:** `update-picked-qty` checked the stage
  only for an unpick. A warehouse pick on an approved/delivering/delivered
  order changed what its invoice bills without moving stock or totals. A
  warehouse pick or unpick is now accepted only while the order is accepted,
  waiting or picking; managers are unchanged (they go through
  manager_edit_order).
- **Trash and restore of an `edit_requested` order** now return and retake
  its stock: it is an approved order, its stock is off the shelf (grant-edit
  is what puts it back).
- **Articles with no stock count** (`stock_on_hand` null, which approval
  skips) stay without one: trash, restore and grant-edit no longer write a
  count for them, and an Excel import in "keep" mode no longer turns them
  into 0. Their stock writes now report failure instead of being ignored.
  The import now stops if it cannot read the existing articles, instead of
  taking every SKU for new.
- **Backup** read each table once, which stops at 1,000 rows: it held the
  oldest 1,000 orders and none of the recent ones. It now pages.
- **Sign-in with an email** escaped `%` and `_` before matching, so a
  wildcard can no longer walk the staff list to a username.

Found, not changed (changes what printed invoices say — for the owner):
invoices print VAT at the order's rate else the app-wide rate, while stored
totals use the customer's zone; without an order discount the invoice adds
VAT per line, the stored total rounds it once, so they can differ by fils;
server-made PDFs date invoices in UTC.

## 2026-10-23 — Bug sweep of the iPhone / Mac app

Owner: "Find and fix any bugs in the iOS app." Each fix below was read end
to end before it was made; all are in the Swift app (one target serves
iPhone, iPad and Mac Catalyst).

- **Order lines lost on a failed read.** A failed read of `order_items_safe`
  became "no lines" for every order; the next save of any order deleted its
  lines and wrote its total as 0, and approval billed AED 0. The read now
  fails the whole order sync (the list on screen is kept), and a save never
  deletes every line of an order whose lines it does not have.
- **Lineless invoices zeroed on save.** The header write recomputed
  subtotal / VAT / total from the lines on every note or date edit; an
  invoice imported without lines went to 0. It now leaves those three alone
  when there are no lines (recountTotals already did).
- **Product writes refused (42501).** Updates on `products` asked for every
  column back, `cost` included, which staff may not read — article edits,
  stock corrections, deactivating an article, shared-stock links, GRV
  approval stock and Trash stock moves were all refused. They now ask for
  nothing back (`returning: .minimal`), as order_items writes already did.
- **Cost hidden for a whole session after one timeout.** Any error reading
  `products_safe` was remembered as "the view is missing"; a dropped
  connection no longer is.
- **Status rollback.** A failed approve, unapprove, reject or (pre-RUN-ME-35)
  final approval left the new status on screen and in the cache until the
  next sync; it is now put back (rule 9). A refused pick tick in the
  manager's order editor is now taken back off too.
- **Payment saved twice.** In both payment sheets, a failed goods-return
  request after the payment was written left the sheet open with Save on.
  It now says the collection was saved and the return was not raised, and
  closes. An edit that fails for any reason other than RUN-ME-25's missing
  column no longer retries without the discount.
- **Balance button** in the customer's payment sheet filled in the invoices'
  full totals, not what is still owed; it now uses the outstanding balance.
- **Cheque with no number** listed as cash and its status could not be set;
  a cheque date or status now marks it a cheque too.
- **Due dates a day early.** Extension dates were formatted in UTC, so one
  picked before 04:00 Dubai (and every re-save) stored the day before. All
  four places now write the device's calendar day (AppDataManager.calendarDay).
- **Extension approval** marked the request approved before moving the due
  date, so a refused order update left it approved and unretryable. The
  order is written (and checked) first.
- **New order / editing:** a PO number edited on a sent order was dropped; an
  order could be sent with a 0-quantity line (Send now waits for every line
  to have at least 1).
- **Warehouse:** "Packed by" was overwritten by the bare note as the screen
  closed; Edit Quantity was offered on approved orders (now gated like Add
  and Remove).
- **Import** could not read the app's own `.xls` export (it looked for "EA";
  the export writes "Each" in a different column).
- **Figures:** the month's average per day left today out of the day count
  (doubled on the 2nd); the salesman card's goal % compared a rolling 30/90
  days with a monthly goal (now this month's sales); the custom Avg Sale
  range cut off part of its first and last days.
- **Shell:** every order was announced as new on each fresh sign-in; the
  watch's order and notification payloads overwrote each other (sign-out
  still clears both); deleting or moving a widget with some hidden acted on
  the wrong one; the admin's payment-extension switch looped on a failed
  save; a target cleared on the web stayed on the phone; admins were missing
  Extend due date in Invoices and cost/GP/stock in the photo browser; the
  salesman's Approved tile (and its home-screen widget) skipped packed
  orders ("Picked"). "Completed" was deliberately not added there: it would
  turn the tile into a count of every finished order ever.

Found, not changed — each needs a database function or an owner decision:
- Creating an order (header, then lines) and a payment (row, then slices)
  are two writes; a drop between them leaves a header without lines or a
  payment on no invoice, and a retry duplicates. Needs one RPC each.
- The offline queue replays a whole order snapshot (status, invoice number)
  and can overwrite a newer change made meanwhile.
- Moving an order to Trash releases its payments before the status write.
- Before approval, the phone's totals count only picked lines once any are
  picked, while approval bills every line (owner, 2026-09-27).
- The invoice PDF's per-line VAT does not always add to its VAT Total, and
  it prints line-based totals (0 for an imported lineless invoice) where the
  Excel prints the billed figures — differs from the web too.
- Month buckets use the device calendar; a phone set to the Hijri calendar
  cuts months there. The Balance Sheet month has no upper bound (future-
  dated expenses count now) — on the web as well.
- Typed amounts: "1,250" reads as 1.25 in the payment sheets and as 1250 in
  order prices; decimal-comma imports read 100× too large.
- New Order keeps the previous customer's last prices after switching
  customer by code; a reopened discounted draft loses its discount; editing
  a product writes back the stock count it opened with.

## 2026-10-23 — Invoices print the stored VAT rate and total, dated in Dubai

The owner said yes to the three invoice findings of the web bug sweep above.

- **VAT rate.** The invoice PDF, Excel and bulk zip took the order's own rate
  else the app-wide rate. They now take the rate approval stores totals at
  (`orderVatRate`: the order's own, else the customer's zone, else the
  app-wide rate; the zip asks once per customer). Today there is one zone,
  Default at 5%, the app-wide rate too, so no current invoice changes.
- **Total.** Without an order discount the footer added up each line's VAT,
  each rounded on its own; the stored total rounds VAT once on the subtotal
  (`billed()`). 13 of the 120 billed orders with lines printed a VAT and
  grand total a fil or two off what the statement and balance use. The
  footer is now `invoiceTotals()` in lib/pdf/invoice.ts, shared by the PDF,
  Excel and zip: VAT once on the net subtotal. The lines' VAT column is
  still each line rounded, so it can differ from the VAT charged by a fil —
  the total follows the stored figure, not the column.
- **Invoices with no lines** (536 imported ones) print their stored subtotal,
  VAT and total instead of zeroes.
- Checked read-only against the live data: all 656 billed invoices now print
  exactly their stored VAT and total.
- **Dates.** `invoiceDate`, `dueDate` and `invoiceFileBase` read the day in
  Asia/Dubai (`BUSINESS_TIME_ZONE` in lib/invoice-template.ts). The server
  runs in UTC, so an order billed 00:00–03:59 Dubai was dated, due-dated and
  file-named a day early (INVnnn.OCT26 for one billed just after midnight on
  1 Nov). Statement rows are dated the same way.

## 2026-11-07 — A products sheet exported from either app uploads straight back

The owner exported the products sheet, changed stock in it, uploaded it
again, picked a stock option, and was refused for "not having description
and other details". They asked that the export carry every detail and that
the edited sheet be accepted.

- **Description is needed only for a new SKU.** The web import refused every
  row without a description, even for a product already in the catalogue,
  so a sheet of article codes and stock counts failed outright with "Every
  row needs at least a SKU and description". That contradicted the route's
  own rule (a column left out keeps what is held) and the phone's import,
  which already took such a sheet. Now an existing SKU keeps its
  description, and a new SKU with none is left out and named in the toast
  ("Not added, new and no description: …"); the rest still imports. A sheet
  with no article codes at all says it needs an ARTICLE column.
- **The web export is the sample sheet, filled in.** Its columns are
  `PRODUCT_SAMPLE_HEADERS`, in that order: ARTICLE, DESCRIPTION, PRICE, Cost,
  Stock, Default Qty, Rack, BARCODE, Category, Active. Active was missing,
  though the export includes inactive products.
- **The phone's (and Mac's) export** used its own headings (`article`,
  `defaultQty`, `SOH`…) and left out Category and the four Additional Details
  figures. It now writes `ImportSamples.products`' fourteen headings, the
  web's ten plus VAC, VAC China, Stock Arrival Days and Stock Holding Days,
  so a file from either app uploads in either. A figure of 0 (no cost, no
  override) goes out blank, because blank on the way back keeps what is held
  and 0 would clear it. The file is now products.csv.
- **Not done (done 2026-11-08, below):** the phone's import reads text files only. An .xlsx saved
  from Excel can be picked but reads as nothing ("No products found in
  file"); reading .xlsx there needs a zip reader, which is not built yet.
  The web import reads .csv, .xls and .xlsx.
- The computed figures on the Products screen (GP, Sale, Sold) are not in
  either export: the import does not read them.

## 2026-11-07 — Linked stock keeps the higher figure; combos

2026-11-07 — Linking two SKUs keeps the HIGHER of the two stock figures,
whichever product was open — Owner's choice, asked and answered, and it
REVERSES the 2026-09-12 entry "Joining takes the existing figure; the
newcomer's own count is discarded". Reported as "the stock is not linking
together": the product open in the editor kept its figure and the product
added took it, so opening a NEW SKU (0) and adding the ORIGINAL (200) set the
original to 0. TSB220/TSB-220 and TTS5053/TTS5053-VC were linked that way on
2026-11-07 and both pairs are at 0; there is no stock history table, so their
earlier figures cannot be recovered and need a recount. The rule lives in the
adopt trigger (scratchpad/RUN-ME-39), so the phone, which writes
`stock_group_id` directly, follows it without an app change. An uncounted
product (null) never lowers or replaces a count. A row INSERTED straight into
a group still takes the group's figure — it has no count of its own — Rejected
by the owner: asking each time, and adding the two together.

2026-11-07 — After a link, the open editor takes the shelf's figure into its
form — The form still held the figure it opened with, and Save writes
`stock_on_hand`; once linking could RAISE this product's figure, Save would
have put the whole shelf back to the lower number.

2026-11-07 — Combos: a product sold as one of each of several other products
— Added at explicit request ("an option > combo, where multiple product stock
is linked … A 200, B 250 → it will show A's stock"). Its stock is the LOWEST
of its parts. Selling a combo takes one of each part and giving it back
returns one of each (owner's choice, asked: one of each, no per-part
quantity) — Rejected: a quantity per part (not asked for), and display-only
(selling a set would leave its parts' stock wrong).

2026-11-07 — Combos are kept by the database, not resolved in the apps — the
same reasoning as shared stock on 2026-09-12. New table `product_combo_parts`
(RLS forced; read by anyone signed in, written by manager/admin). The combo's
`stock_on_hand` is stored and refreshed to the lowest part whenever a part
moves; when anything moves the COMBO's own figure (approve, undo approval,
delete, restore, the phone) each part moves by the same amount and the combo
is refreshed. `pg_trigger_depth() = 1` tells a real write from the trigger's
own refresh or the shared-stock mirror. Parts on one shared shelf are moved
once, not once per SKU. So none of the ten stock writers changed, and the
phone's approvals take parts with no app change — Rejected: teaching every
writer (approve RPC, unapprove RPC, delete, restore, grant-edit, GRV, phone)
about combos, which is ten places on two apps to keep in step.

2026-11-07 — Nobody types a combo's figure — Save drops `stock_on_hand` for a
combo, the stock route refuses it, the import keeps what is held. Because
moving a combo's figure moves its parts, a stale figure from an open form or
an old spreadsheet would otherwise read as that many sets sold or received.
The editor shows the figure read-only with "Worked out from the combo's
products".

2026-11-07 — One level, and no shared stock for a combo — A combo cannot be a
part of another combo, a part cannot itself be a combo, and a combo cannot
share stock with another SKU (its figure is worked out, so there is no shelf
to share; a product that shares stock must leave the shelf before it can be
a combo). Checked in the web routes for a readable message AND in the
database, because the phone writes tables directly. Removing a combo's last
part makes it an ordinary product holding the figure it had then.

2026-11-07 — Consequence accepted: at approval a combo and one of its parts
on the SAME order are checked against the shelf separately — the short-stock
check pools by shelf, and a combo is not the parts' shelf. Both are still
taken correctly (2 sets + 3 of A take 5 of A and 2 of B, proven in the test
below); only the "short" warning can miss that together they exceed A.

2026-11-07 — Products summary counts no units or value for a combo — the
pieces are already counted under the parts. Reports' stock snapshot is left
as it is (a specified feature, rule 1) and will list a combo at its set
count, the same accepted double-count as shared stock on 2026-09-12.

2026-11-07 — Web only, as asked. The phone and Mac app get the new linking
rule and combo stock movements through the database, but have no screen to
make a combo, and do not show "Combo of …". Their article editor still writes
`stock_on_hand` on Save, so editing a combo there while a sale lands could
move its parts — to be closed when combos reach the app.

2026-11-07 — RUN-ME-39 was proven before hand-off on PGlite (Postgres 16 in
WebAssembly, scratchpad only, not a project dependency) with RUN-ME-8, -18,
-35 and -39 loaded over stub tables: 20 checks, all pass, including running
the file twice.

## 2026-11-08 — The phone and Mac read .xlsx imports

The owner said yes to the follow-up in the entry above: a sheet edited in
Excel and saved as .xlsx should upload on the phone too.

- Every phone import read the picked file as UTF-8 text: products, customers
  and the data grid (`importCSV` / `importArticlesFromURL`), expenses, and an
  order's lines (`OrderExcelImporter`). The pickers let an .xlsx through, so
  it was picked and read as nothing. All four now go through
  `SpreadsheetFile.text(at:)`, which turns an .xlsx's first sheet into the
  CSV text the importers already take, so nothing downstream changed.
- **No new dependency.** An .xlsx is a zip of XML; it is opened with Apple's
  own Compression (raw DEFLATE) and XMLParser, in Billing/SpreadsheetFile.swift.
  A Swift package (CoreXLSX, ZIPFoundation) would have meant asking first,
  and the format an import needs is small: shared and inline text, rich-text
  runs, numbers, TRUE/FALSE, and dates.
- **First sheet, as on the web**, found from the workbook's own order (not
  "sheet1.xml"). Cells are placed by their reference, so a skipped cell
  stays under its own heading.
- **Numbers as Excel shows them**: 15.3, not the 15.300000000000001 a float
  can be stored as. **Dates** (a serial day number in a date-formatted cell)
  come out as yyyy-MM-dd, which ImportSheet.date reads. A line break inside
  a cell becomes a space, because the importers read a line at a time.
- Plain text still reads as before, and UTF-16 text (Excel's "Unicode Text"
  and "CSV UTF-16") now reads too.
- **Still not read:** the old binary .xls (Excel 97–2003). The web reads it
  through SheetJS. The phone's own ".xls" invoice export is an HTML table,
  which is text, and still imports.
- Tested on real .xlsx files from two writers, ExcelJS (what the web exports
  with) and SheetJS, embedded in BillingTests/SpreadsheetFileTests.swift. A
  file saved by Microsoft Excel itself was made on this Mac but could not be
  read back for the test: Excel's sandbox writes only inside its own
  container, which the shell may not read.

## 2026-11-08 — A combo can be sold under several SKUs; combos reach the app

2026-11-08 — A combo can share stock with other SKUs, and a shared shelf can
become a combo — Owner: "multiple SKU can have the same linked stock. not
only one combo or one linked stock". This REVERSES the 2026-11-07 entry "One
level, and no shared stock for a combo". The model is now the shelf: SKUs
linked as shared stock are one shelf (any number of them, as before), and a
shelf is a combo when any of its SKUs has parts. Its parts are the parts of
every combo on it; every SKU on it holds the lowest part's figure; selling
ANY of them takes one of each part, once per sale. A product can still be a
part of any number of combos. RUN-ME-39 had not been run, so it was revised
in place rather than followed by a RUN-ME-40 — Rejected: copying a combo's
part list onto each of its SKUs, which would have to be kept identical by
hand on two apps.

2026-11-08 — What is still refused, and why — A combo inside a combo (a part
whose shelf is a combo shelf), a combo containing a SKU it shares stock with,
and linking a combo to a product it is made of or to part of another combo.
Each would make one sale move the same stock twice or chase itself. The
database refuses them with a code at the start of the message (COMBO_IN_COMBO,
COMBO_IS_PART, COMBO_SAME_SHELF, COMBO_LINK) and both apps turn the code into
a sentence from their own catalogue.

2026-11-08 — Joining a combo shelf takes the combo's figure, not the higher —
The 2026-11-07 "keep the higher" rule is for counted stock. A combo's figure
is worked out from its parts, so a SKU linked to a combo (or a combo linked
to a plain shelf, whose own count is then discarded) takes the lowest part's
figure. Linking moves no part.

2026-11-08 — The RUN-ME-18 mirror now copies the figure the row holds after
every trigger has run, not the one it was written with — Selling a combo SKU
writes its figure; the combo trigger then puts it back to the lowest part
(different from the sale figure when a part was clamped at zero or was
already lower). The mirror used to copy the earlier number to the other SKUs
and the shelf disagreed with itself.

2026-11-08 — Combos reach the iPhone and Mac app (one Swift target) — The
product editor has the same Combo section as the web (add, remove, the
combo's figure read-only), the product sheet says "Combo of …" and "Part of
combo …", and three writers leave a combo shelf's figure alone: the editor's
Save (`updateArticle(includeStock:)`), the warehouse stock correction
(`updateStock` refuses with the catalogue sentence), and the products import.
Calls live in `AppDataManager+Combos.swift`, beside rather than inside
AppDataManager, and go straight to `product_combo_parts` like the phone's
shared-stock links (2026-09-12) — the database's checks are what both apps
rely on. This closes the 2026-11-07 "web only" entry.

2026-11-08 — RUN-ME-39 re-proven on PGlite with RUN-ME-8, -18, -35 and the
revised -39 over stub tables: 35 checks, all pass, including a combo under
three SKUs, an order across two of them and its undo, a part in two combos,
a shared shelf turned into a combo, and every refusal above.

## 2026-11-08 — Linking merges shelves; nothing is moved or asked

2026-11-08 — Adding a product that already shares stock MERGES the two
shelves: every SKU on either side ends up on one stock — Owner, on the "TTS5054
already shares stock with something else … Move it here" prompt: "i don't want
this. multiple SKU and combo products should be able to link to same stock".
This REVERSES the 2026-09-13 entry "Adding a product that already shares
another shelf now names what it is leaving and asks", including its rejection
of merging. The prompt is gone from both apps. Merging is the only reading
that holds together: if X is the same stock as TTS5054, and TTS5054 the same
as TTS5058, then X is the same stock as TTS5058.

2026-11-08 — Linking is one database function, `link_stock(product, partner)`
(RUN-ME-39, section 6), called by the web route and the phone alike — It locks
both shelves, works out one figure, and writes every SKU in one statement, so
nothing is left half-merged and both apps behave the same. The figure is the
highest counted one among all SKUs joining (the 2026-11-07 rule), or on a
combo shelf the lowest part's; linking moves no part's stock (a session flag,
`fgt.stock_link`, tells the combo trigger the write is not a sale). Refused:
a merged shelf holding a combo together with one of its own parts or part of
any combo (COMBO_LINK) — Rejected: merging SKU by SKU from the apps, which
leaves a half-merged shelf when one write fails, and on the phone would be a
second copy of the rule.

2026-11-08 — Consequence accepted: a counted shelf merged into a combo shelf
loses its own count — it is the combo now, and the combo's figure is worked
out from its parts.

2026-11-08 — The phone's old AppDataManager.linkStock(sku:toPartner:
confirmMove:) is no longer called; the editor uses
AppDataManager+LinkStock.swift. It was left in place, not deleted, because
another session has uncommitted edits inside it — OWED: delete it, with
`StockLinkOutcome`, once that work is committed.

2026-11-08 — RUN-ME-39 re-proven on PGlite: 51 checks, all pass, adding two
shelves (3 + 2 SKUs) merged from either side, an uncounted SKU joining, a
plain shelf joining a combo, a second combo SKU joining, a sale after a
merge, "already linked", and the COMBO_LINK refusals.

## 2026-11-08 — Supabase egress: the apps stop re-downloading everything

2026-11-08 — Supabase put the Famlist organisation in a grace period ending
17 Nov: egress (data the database sends out) was over the free plan's 5 GB in
the previous cycle, and this cycle stood at 7.07 GB with 18 days left. The
database is 32 MB with 3 users, so the volume is repetition, not size. The
owner asked for it fixed (2026-11-08).

2026-11-08 — Cause, from the code: the phone/Mac app ran a full sync — every
order, every order line, the whole catalogue, all customers and users — every
2 s while the pick screen was open (WarehouseOrderPickView) and every 5 s on
the manager's Warehouse tab (ManagerDashboardView). On the Mac the app is
never suspended, so a window left on either screen did this all day. On top
of that, every live change to an order or a line (each pick tick writes a
line) made every signed-in device download the whole order book again, and
every time the Mac window regained focus started another full sync.

2026-11-08 — Fix, phone and Mac (same Billing target):
- Both timers are removed. Live updates already carried the same changes.
- A live change to `orders` or `order_items` now re-reads only the orders it
  names (id / order_id from the change), laid over the list held. A change
  that names no order (a deleted line carries only its own id) or a burst
  naming more than 50 orders falls back to the full read.
- Becoming active only syncs after the app was really in the background
  (`didEnterBackground`), where the phone suspends the live connection — not
  on every Mac focus change.
- When the live connection drops and comes back, one full sync catches
  anything missed (changes made while it was down are never replayed). This
  replaces the safety the timers gave by accident.
- A partial read whose line fetch fails throws instead of returning orders
  with no lines; the full read keeps its old behaviour (orders without
  detail) — another session's uncommitted work changes that separately.

2026-11-08 — Not changed, and why: customer and product changes still reload
those whole lists (one change → one list, less frequent than picks); the web
app's server reads the full product list per /api/products call (556 such
requests in a sample day). Both are smaller than the order book and can be
narrowed later if egress stays high.

2026-11-08 — The fix cannot save this billing cycle: it is already over 5 GB,
so the owner is to upgrade the organisation to Pro (about $25/month) before
17 Nov or every request is refused with 402. Moving back to Free is the owner's
call once a cycle stays well under 5 GB — Rejected: waiting it out, which
stops both apps for the rest of the cycle.

## 2026-11-12 — A combo can hold more than one of a product

Owner: "in the combo section, add a + and - on each model number when
entered, because some combos might have 2pcs combo."

2026-11-12 — Each part of a combo carries a quantity: `product_combo_parts.qty`
(1–999, default 1), added by scratchpad/RUN-ME-40. RUN-ME-39 was already live
(probed), so this is a new file, not a revision. Every existing part keeps 1,
which is what it meant until now, so no combo's figure moves when it is run.

2026-11-12 — The combo's figure is how many WHOLE sets the parts make: each
part's stock divided by its quantity, rounded down, the lowest of those
(A 7 ×2, B 10 ×1 → 3). A sale of n sets takes n × qty of each part, a return
puts the same back. Changing a quantity moves no stock; it only changes how
many sets the parts make. — Rejected: rounding up or showing a fraction; half
a set cannot be sold.

2026-11-12 — Two parts that share one stock are still moved once (RUN-ME-39's
rule), by the LARGER of their two quantities, not the sum. That keeps today's
behaviour for every combo built so far. Likewise a part listed by two SKUs of
one combo shelf counts at the larger quantity. A quantity change is written
to every SKU of the shelf the part was added to, as taking a part out is.

2026-11-12 — Only `qty` can be updated in place (column grant plus a
manager/admin UPDATE policy); which combo and which part stay fixed. RLS stays
forced on the table.

2026-11-12 — − and + sit on each part row, web and app (one Swift change for
iPhone, iPad and Mac), each button 44pt, − off at 1, + off at 999. Taps are
shown at once and gathered for 400 ms, then the final number is written, so
three taps on + is one write; a refused write puts the part back to its last
saved number (rule 9). Closing the editor straight after a tap still writes
it. No typed quantity box — the owner asked for + and −, and a set holding
more than a few of one product is not expected. The product sheet reads
"Combo of 2 × A + B". Until RUN-ME-40 is run the steppers do not show and
everything works as before.

2026-11-12 — RUN-ME-40 proven on PGlite (Postgres 16 in WebAssembly, session
scratchpad only) over RUN-ME-18 and -39 with a stock-floor stub: 27 checks,
all pass — run twice; existing parts kept at 1; sets after a quantity change;
a sale and a return through the combo and through a second SKU; link_stock and
the adopt trigger taking the sets figure; two parts on one shelf moved once by
the larger quantity; 0 and 1000 refused.

## 2026-11-13 — Stock in other countries, per SKU (step 1 of 3: stock and moves)

Owner, 2026-11-12/13: "add countries stock … we have 100 piece stock for an
item in India warehouse 1 … I want to be able to add multiple countries."
Agreed before building: "Current stock is only UAE. Stock can be moved."
"Only some products will have stock overseas. Same SKU might be used, so put
that option under each SKU." Managers and admins only. Overseas orders have
no warehouse steps; combos sell from the UAE only for now. Selling from an
overseas warehouse (the manager picks the country when making or importing
an order, default UAE; those orders are hidden from warehouse staff) is the
NEXT step and not built yet. The iPhone/Mac app comes after that.

2026-11-13 — `products.stock_on_hand` stays the UAE stock, untouched; the
UAE is not a row in the new tables. Two new tables (RUN-ME-41):
`stock_warehouses` (country + name, unique ignoring case) and
`product_warehouse_stock` (SKU × warehouse → qty ≥ 0). — Rejected: turning
every stock figure into per-warehouse rows, which would have touched every
one of the ~26 places that move `stock_on_hand` on web and phone at once.

2026-11-13 — SKUs sharing stock share their overseas stock too. Rows are
kept per SKU; every write puts the same figure on every SKU of the shelf and
a read takes the HIGHEST per warehouse — the 2026-11-07 "linking keeps the
higher figure" rule, so linking two SKUs that both carried India stock does
not double it. — Rejected: keying rows by shelf id, which goes stale when
shelves are linked, merged or split.

2026-11-13 — Nobody writes the two tables directly. Managers/admins may
SELECT them (forced RLS); every write goes through SECURITY DEFINER functions
that check the role first (`set_warehouse_stock`, `remove_warehouse_stock`,
`add_stock_warehouse`, `move_stock`), so the shared-SKU copies cannot drift
and the phone will call the same functions. The web route
`/api/products/country-stock` runs as the caller (`supabaseCaller`, never
the service key) so it works with the phone's Bearer token too.

2026-11-13 — `move_stock(product, from, to, qty)` — null is the UAE — runs
in one transaction with the shelf's product and warehouse rows locked, and
refuses: fewer there than asked; the same place twice; a UAE side that keeps
no count ("an uncounted shelf is not an empty one" — moving 30 into an
uncounted UAE shelf would have made it 30). The UAE side is written as one
`products` row so the existing floor, shared-stock mirror and combo-part
triggers still apply. No movement history is kept — not asked for; worth
adding if the owner wants to see who moved what.

2026-11-13 — Web: "Stock in other countries" sits in the product editor
under Shared stock (not for combos). Rows show "India · Warehouse 1" with an
editable quantity (written on blur/Enter), Remove (asks first), "Add a
country" (pick a warehouse already used on other SKUs or type a new country
+ name) and "Move stock" (any two of UAE and the warehouses). Each write is
shown at once and put back if refused (rule 9). A move that changes the UAE
figure also updates the editor's Stock on hand box, so Save does not write
the old figure back. The Products list shows "+N overseas" under the stock
column and "Overseas: N" on cards, managers only. Until RUN-ME-41 is run the
section and the totals simply do not appear.

## 2026-11-13 — Orders from another country (step 2 of 3)

Owner, 2026-11-13: "Only the manager can make orders from other countries,
by default it is UAE. Manager has option to change country when importing or
making an order." "There is no warehouse steps for overseas orders. Only
stock and orders which only the manager and admin manages." Combos: "UAE only
for now". Migration: `scratchpad/RUN-ME-42-orders-from-another-country.sql`,
run after RUN-ME-41.

2026-11-13 — The country is per ORDER, not per line: `orders.stock_warehouse_id`,
null = UAE. That is how the owner described it ("change country when
importing or making an order"). It is set when the order is made or
imported and the web offers no way to change it afterwards; the database
refuses a change once the stock has been taken (approved, edit requested,
delivering, delivered, in the Trash), and refuses it from anyone signed in
who is not a manager or admin. The web's create and import routes run with
the server key, so they check the role themselves.

2026-11-13 — The stock moves inside the same database functions as before:
`approve_order_take_stock`, `unapprove_order_give_stock` (RUN-ME-35) and
`manager_edit_order` (RUN-ME-38) are redefined with one added branch for an
overseas order — same rules (one figure per shared shelf, short lines
reported unless approving anyway, never below zero), against the
warehouse's figure instead of `stock_on_hand`. A UAE order runs the original
code unchanged; the functions were copied from those files, not rewritten.
Doing it in the functions means the phone, which calls the same three, takes
an overseas order's stock from the right place without an app update. —
Rejected: a trigger that re-routes `stock_on_hand` writes to a warehouse;
the short check and the "no count kept" rule would still have read the UAE
figure.

2026-11-13 — Delete, restore and granting an edit move UAE stock in the web
app itself (read-then-write, older code). For an overseas order they now call
`order_warehouse_stock_move` instead; the UAE code is unchanged.

2026-11-13 — Hidden from salesmen and warehouse staff by one RESTRICTIVE RLS
policy on `orders` (ANDed with the existing ones, so nothing changes for UAE
orders or managers). Lines, payments, reports and dashboards are all read by
order id from `orders`, so they hide with it. Not covered: `order_items`
itself and `order_items_safe` (security-definer view) are not filtered, so a
read of lines by product rather than by order — the salesman's "last sold
price" — can include an overseas sale's price. Left as is: filtering
order_items per row would slow every line read.

2026-11-13 — An overseas order has no warehouse steps because nobody but a
manager can see it; its statuses are unchanged (a manager accepts and
approves it as any other). Goods returns still go back to UAE stock: a GRV
belongs to a customer, not an order.

2026-11-13 — Web: "Stock from" (UAE or a warehouse abroad) on the new-order
sheet and beside Import on Orders, managers only, shown once a warehouse
exists. The order screen shows "From India · Warehouse 1" to managers, and
the line's UAE shelf count is not shown on an overseas order. No country
column on the orders list — not asked for.

2026-11-13 — RUN-ME-41 and -42 proven on PGlite (Postgres in WebAssembly,
session scratchpad only) over stubs of the live functions: 32 checks, all
pass — both files run twice; linked SKUs share country stock; moves and
their refusals; overseas approve / edit / unapprove / short / approve anyway
/ delete / restore move only the warehouse; a UAE order still moves only the
UAE; staff cannot see, update or create an overseas order; combos refused.

2026-11-13 — Known gap until step 3 (iPhone/Mac): the phone's own delete,
restore and grant-edit write `stock_on_hand` directly, so deleting or
restoring an approved overseas order ON THE PHONE would move UAE stock. Do
those on the web until the app is updated.

## 2026-11-13 — Country stock and overseas orders on iPhone, iPad and Mac (step 3 of 3)

2026-11-13 — The Swift app (one Billing target: iPhone, iPad, Mac Catalyst)
now matches the web for RUN-ME-41 and -42. iOS commit be6f566. One new file,
`CountryStock.swift` (+ `Strings+CountryStock.swift`), holds the calls and
the views; the existing screens gained a few lines each:
- Product editor (AddArticleSheet): "Stock in other countries" under Shared
  stock — quantity per warehouse (Save beside a changed figure), Remove
  (asks first), Add a country (an existing warehouse or a new country +
  name), Move stock (UAE ↔ any warehouse). Shown at once, put back if
  refused (rule 9); a move into/out of the UAE updates the Stock on hand
  field so Save does not write the old figure back. Not for combos.
- Products list: "+N overseas" under the stock badge and in the Stock column.
- New order: "Stock from" for managers/admins once a warehouse abroad exists.
- Manager order screen: "From India · Warehouse 1" at the top.
- Approval: the app's own pre-check of UAE shelves is skipped for an overseas
  order; the database checks its warehouse and returns any short lines.
- Delete, restore (OrderTrash) and grant edit call
  `order_warehouse_stock_move` for an overseas order instead of writing
  `stock_on_hand`. This closes the gap noted for step 2.

2026-11-13 — The phone calls the database functions directly with the
signed-in user's session (as it does for link_stock and approval), not the
web's /api/products/country-stock route. Same functions, same role checks.

2026-11-13 — Whether an order is overseas is asked of the database at the
moment it matters (`orders.stock_warehouse_id` for that one order), not
carried on the app's Order model or added to the order sync. Adding a column
to the sync's select would break every sync until RUN-ME-42 is run, and a
per-order read at approve/delete/restore/grant time is a few bytes.

2026-11-13 — The phone has no whole-sheet order import (only lines into one
order, on the new-order sheet, where "Stock from" already is), so there is
nothing to add for "change country when importing" beyond that.

2026-11-13 — Verified by building HEAD + only these changes in a separate
worktree, for the iOS simulator and for Mac Catalyst: both succeed, no
warnings in the changed files. Not run against a live database or clicked
through (needs a manager sign-in and RUN-ME-41/42). The iOS working tree
still holds the 2026-10-23 bug sweep and project-file edits (version 7.3,
build 11, IPHONEOS_DEPLOYMENT_TARGET = "iOS 16"), all uncommitted and left
as they were. That deployment-target value stops a command-line build
("Swift requires a minimum deployment target"); the committed 16.0 builds.

## 2026-11-15 — Shared stock carries one cost; a combo costs what its parts cost

Owner: "For the combo and shared item cost is going to be determined from the
main product too (only cost and not price). Also if it is a combo product."
Database: `scratchpad/RUN-ME-43-shelf-and-combo-cost.sql`. Web and the Swift
app (one target: iPhone, iPad, Mac) both changed.

2026-11-15 — Every SKU on one shelf (shared stock) carries ONE cost; price
stays per SKU — Changing the cost of any of them changes all of them. Kept by
a database trigger, not in the apps, for the same reason stock is (2026-09-12):
the phone writes `products` directly and the import, the editor and the scan
all write cost. Taking a SKU off a shelf keeps the cost it had.

2026-11-15 — Linking takes the cost of the product the link is made FROM —
Owner's choice, asked ("Product I link from"): the product open in the editor
when "Add another product" is used is the main one. Both apps call
`link_stock(<added>, <open>)`, so it is `p_partner`. If it has no cost, the
added product's; failing that, the lowest cost on either shelf. On a combo
shelf, the parts' total. `link_stock` now also answers `cost`, and both
editors put it into their form so Save does not write the old figure over the
whole shelf — Rejected: the higher cost (offered, not chosen).

2026-11-15 — A combo's cost is each part's cost × its quantity, added up —
the same parts and quantities its stock is worked out from (RUN-ME-40): two
parts sharing one stock count once at the larger quantity, and the part's
cost is the lowest above 0 among its listed SKUs. It is set again whenever a
part's cost changes, a part is added or taken out, or a quantity changes, and
a cost typed onto any SKU of a combo shelf is replaced by the total (a BEFORE
trigger, named to run ahead of RUN-ME-33's check). While any part has no cost
the combo keeps what it holds and can be typed as before — a partial total
would overstate gross profit. Order lines already snapshot `products.cost`
(RUN-ME-36), so new combo lines carry the total; lines already on orders are
not touched.

2026-11-15 — Nothing that exists today is re-costed — The owner first chose
"the lower cost" for shelves that already disagree, then: "leave them, don't
change the cost". So RUN-ME-43 writes no row; its check output only COUNTS
shelves whose SKUs disagree and combos whose cost differs from their parts.
They follow the new rules from their next change: a cost edit on one SKU of
such a shelf sets the whole shelf to it, and a combo is re-costed when a part
or quantity changes or anyone types its cost. For the same reason opening an
old combo in either editor does not put the parts' total into the form; the
cost box is read-only ("Worked out from the combo's products") only while
the product actually carries the total.

2026-11-15 — The editors — Web and app: the combo cost box is read-only with
the combo stock's hint while it holds the total, and a SKU sharing stock shows
"Every SKU sharing this stock has this cost" under the box. The parts' total
comes from `combo_cost_for_editor`, which returns null to anyone but a manager
or an admin (cost stays hidden from staff, RUN-ME-4); the web asks it as the
caller, not with the service key. The phone's list keeps no copy of a
sibling's new cost until its next product sync (`Article.cost` is a `let`
and the cache writer is private to AppDataManager, which another session has
uncommitted edits in), so the app's editor reads the database's cost for the
product on open (`freshCost`, products_safe) unless the box has been typed
in. Phone Save already writes cost only when it changed.

2026-11-15 — Consequences accepted: an import that gives two SKUs of one shelf
different costs in the same sheet ends with whichever row the database applied
last; a SKU put on a shelf any way other than `link_stock` (no app does it now)
keeps its cost until the next cost edit on the shelf. Reports' stock snapshot
is unchanged.

2026-11-15 — RUN-ME-43 proven on PGlite (Postgres 16 in WebAssembly, session
scratchpad only) over stubs plus RUN-ME-18, -33, -39 and -40: 27 checks, all
pass — run twice with no cost, price or stock changed; a cost reaching the
shelf both ways; combo total from parts, quantities, a part added without a
cost and then costed, a part taken out; typing on a combo replaced; a combo
under two SKUs; a part on a shared shelf; the three link cases; RUN-ME-33
still refusing a cleared cost; unlinked SKUs moving apart; null for staff.

2026-11-15 — Photo Order (iPhone, iPad, Mac): Hold → Info opens the product
card. Owner asked "Hold and when clicked info, shows data. For photo order"
and chose the full product card. Holding a photo used to show a menu only
once the photo was ticked, and its Info was a small alert (SKU, quantity,
price, line total). Now holding any photo that matches a product shows Info
(plus Remove when ticked), and Info opens `ProductDetailSheet` — the same card
a tap opens in Products: photo, description, price, stock, rack, barcode,
combo parts, last sold. Cost and GP stay manager/admin-only, as the card
already gates them. The small alert and its strings were removed; the
quantity is still on the tile and in the order. Not on the web: its Drive
photo picker has no hold menu and none was asked for.

2026-11-15 — Animation timing brought inside the 400ms ceiling (web,
iPhone, iPad, Mac). The owner pasted a list of animation and UX principles;
of those, only "keep UI animations snappy" was a gap the existing rules
already require (CLAUDE.md: nothing over 400ms), and the owner chose to fix
that alone. The rule now read as: an animation has landed by 400ms, delay
and stagger included. Only durations changed; no new curve, nothing added.
- Web charts: line draw 0.7s → 0.4s; area fill and dots 0.5s after 0.3s →
  0.2s after 0.2s (they fade in as the line arrives); bars 0.5s → 0.3s with
  their stagger fitted into 100ms (30ms apart until a chart has more than
  four bars, then closer).
- Web count-up figures (AnimatedNumber, Dashboard): 550ms → 400ms.
- Web list ripple (Orders, Customers): 35ms apart, 320ms each, 14 rows
  (~800ms) → 20ms apart, 200ms each, 10 rows (380ms). Opened all day, so
  shorter is also right by the "used often, animate less" principle.
- Web sign-in card: 100ms delay → 80ms (80 + 320).
- Web: two `transition-all` became the properties that actually change
  (ScrollAwayTabs: max-height, opacity, transform; the Dashboard target
  bar: width). Same timing, nothing else animated by accident.
- iPhone/Mac: 35 bare `withAnimation { }` and one `.animation(.default)`
  now use `AppMotion.standard`. Since iOS 17 SwiftUI's default is a spring
  of about 500ms. `entranceMotion` uses `AppMotion.quick` with its delay
  capped at 160ms, so a long run of dashboard widgets (40ms apart) lands
  by 400ms instead of arriving half a second late. The phone has no chart
  draw-in to match the web's.
- Left as they are: the skeleton sheen (1.4s, a looping loading indicator,
  not a transition) and the "saved" banners that stay up 1.2–2s (time to
  read, not motion).
- NOT done, held for the owner: squash and stretch, anticipation and
  exaggerated feedback (need curves the rules forbid); Hick's, Miller's and
  Jakob's laws (would regroup screens — rule 2); Postel's law (forgiving
  money and phone input — the owner to name the fields).

2026-11-19 — The order Excel is named after the customer and carries a
customer header (owner) — Asked for: the file name has the customer's name,
and each sheet has a header with customer name, customer code, date of
order, invoice no. and salesman name.
- File name: customer name first, then the existing invoice name —
  "M&SAVE SUPERMARKET LLC INV1234.NOV26.xlsx" (web) / ".xls" (phone, Mac).
  Customer first so a folder of downloads sorts and reads by shop, as the
  statement files already do (2026-09-18). Same character rule as the
  statement name (letters, digits, _ & . ( ) - and space; anything else is
  dropped), on both apps, so one order gets one name. A name with nothing
  left (e.g. only Arabic letters) or no customer falls back to the plain
  "INV1234.NOV26". The PDF's file name is NOT changed — not asked.
- "Date of order" is the billing date (billed_at, else updated_at, else
  created_at): the date the owner chose as an order's date on 2026-09-21,
  and the one the PDF prints as Inv Date. Not the day the order was written.
- Web (`app/api/orders/excel/route.ts`): five label/value rows above the
  column headings (label across columns A–B, value in C), a blank row, then
  the headings. The web Excel had no header at all before. Missing values
  print "—".
- Phone / Mac (`OrderExcelExporter.swift`): its sheet already prints the
  full invoice header (Bill To: Cust No + name, Inv No., Inv Date, Salesman
  Name), so only the file name changed there — no second header block.
- The bulk Orders list export (`/api/export/excel?type=orders`) is one row
  per order with these as columns already; left alone.

2026-11-19 — GRVs can be edited and added to after they are raised, by
whoever raised them too; and they export to Excel with the customer on top
(owner) — Asked for: "edit and add items in GRV orders after making it.
there is no option currently", and "export option for the GRV orders, with
the customer details". Asked who may edit: managers and admins, "also
whoever raised it". Asked the layout: "the customer details as header, and
then the GRV below".
- Managers and admins could already correct any return (2026-09-18), but
  only by clicking the customer's name in Payments → Returns, and Reports →
  GRV rows could not be opened at all. Every row the user may change now has
  a visible Edit button, in both places, and Reports → GRV rows open the
  same sheet Payments does (`GrvSheet`).
- Whoever raised a return may edit it while it is PENDING: add and remove
  products, quantities, the amount and the note. Not the value each (it is
  the product's price, as when the return was raised), not approve, not
  remove — those stay a manager's. Once approved, a return has put stock
  back and credited the customer, so correcting it stays with managers.
- How: one SECURITY DEFINER function, `edit_own_pending_return`
  (scratchpad/RUN-ME-44), that checks the caller is the submitter
  (`current_app_user_id()`) and the return is pending, then replaces the
  lines and writes amount and note in one transaction. Rejected: widening
  the update/delete policies on `grv_returns` / `grv_items` — a policy can't
  stop a submitter changing the customer or status, the function can.
  Managers still save through `saveGrv`, unchanged. Until RUN-ME-44 is run
  a non-manager's save says which file is missing.
- NOT changed, noticed: the "add return lines" insert policy (RUN-ME-13) is
  `with check (true)`, so any signed-in user can add a line to ANY return,
  approved ones included, through the API. Neither app does that. Closing it
  needs care — creating a return inserts its lines as the raiser — so it is
  left for the owner to decide.
- The export is an Excel file built on the server (`app/api/grv/excel`,
  layout in `lib/grvExcel.ts`), the same shape as the order Excel the owner
  asked for today: per customer, a header block (name, code, phone,
  address, district, TRN, assigned salesman), then a table of its GRVs
  oldest first — GRV no., date, status, then one row per product (SKU,
  description, qty, value each, value), "Raised by", the note, and a bold
  "<GRV> credited" row with what the customer is credited (the agreed
  amount, VAT included, or the products' value when there is none). A total
  per customer with more than one GRV. "Export GRVs" downloads every return
  (Payments → Returns header, Reports → GRV beside the existing CSV, which
  stays); "Export Excel" in an open return downloads that one. Read through
  the caller's own session, so it holds only what that person can already
  see. Rejected: one sheet of GRVs and another of lines — the owner chose
  the header layout.

2026-11-19 — The same GRV edit and export on the iPhone, iPad and Mac app
(iOS commit 561037b) — One Swift change serves all three.
- The export downloads the web's `/api/grv/excel` with the signed-in
  session (new `WebAPI.download`, using `WEB_APP_URL` and the Bearer token,
  like `WebAPI.request`), so the app's file is the web's file to the cell.
  It is handed to the share sheet, the way every other export in the app
  leaves; Mac Catalyst uses the same share sheet. While it downloads, the
  button is greyed out (no spinner). A failed download says "Couldn't export
  the GRV." — the web link has no failure state to match.
- Reports → GRV: the old per-row "Approve Return" dialog is gone; rows open
  the same sheet as Payments, where managers approve with "Save & approve".
  Approving there is two taps instead of one. The Edit button shows only
  where the person may edit; for managers that is every row, as on the web.

## 2026-11-19 — A customer's old price applies only when a manager presses Apply

2026-11-19 — Owner: "When the use old price button is clicked, then i want
the items that were billed in the old price to have another row showing
(Apply), when the manager/admin clicks on this button, then only does the old
price of that specific customer apply to the product. new orders. also add an
apply all/remove all button on the top of the row." Asked, the owner chose:
new lines show the list price and the old price "so that the manager/admin
can know the difference"; a salesman's order gets the list price; adding an
article to an order already written gets the list price too. Web and the
iPhone/iPad/Mac app (iOS commit db9bb0f, NewOrderView; one Swift change
serves all three, built for the simulator and Mac Catalyst).
- REPLACES the old-price parts of the 2026-09-18 "One rule,
  `resolveLinePrice`" and 2026-09-21 "a price a manager states > the
  customer's old price > list" decisions: nothing puts an old price on a line
  by itself any more — not adding an article, an import, a scan,
  `/api/orders/create` for a salesman, or `/api/orders/add-item`. The rule is
  now: a price a manager states > list; the old price is the manager's to
  apply. `resolveLinePrice` is unchanged and still decides what counts as an
  old price (a remembered zero is not one). Approval still writes
  `customer_prices`, so old prices keep being remembered.
- "Use [Customer]'s last prices" now shows and hides the old-price rows
  instead of repricing; it reads "Hide …" while they show. It is a manager's
  and an admin's only — a salesman can neither see nor apply an old price,
  so it would be a button that does nothing for them. On the phone that is
  `isManager || isAdmin`, although an admin still cannot type a price there
  (2026-09-18) — the owner named both for Apply.
- A row appears only under a line whose old price differs from its list
  price: where they are the same there is nothing to apply. It reads "Old
  price · List · Difference" (old less list, signed) with Apply. Not asked
  for, but needed to undo one line without undoing all: an applied row's
  button becomes Remove, which puts that line back to the list price. Apply
  all / Remove all sit above the table, with a count of lines on offer; each
  is greyed out when it would change nothing.
- Typing a price (or a Disc %) over an applied old price ends it: the row
  offers Apply again. The order discount still comes off an applied old
  price, as it comes off every line's own price (2026-09-26). Picking
  another customer puts every applied old price back to the list price —
  an old price belongs to the customer it was read for.
- The web now reads a customer's old prices once, for the whole customer,
  when a manager picks them (the phone already did), instead of one request
  per added article. Small rows, once per customer: no egress concern.
- Known, not changed: the sheet's totals block shows "Discount" as list less
  what is charged, so an applied old price below list appears there as a
  discount, as it did before. The saved line stores the old price as its
  price before discount (2026-09-29), so the order and invoice show none.

2026-11-19 — The same old-price rows on the order page (owner: "do it for
the order pages"), web OrderDetail and the phone's ManagerOrderEditorView
(iPhone, iPad, Mac; iOS commit c683c54, built for the simulator and Mac
Catalyst) — so a salesman's order, which now comes in at list
price, can be given the customer's old prices when a manager reviews it.
- Same button, rows, Apply / Remove and Apply all / Remove all as the new
  order, for a manager or admin wherever they may change a price on that
  order (the web's `canEditItems`, i.e. any stage but the trash). Never a
  salesman. Needs a customer on the order; a placeholder customer has none.
- Apply sets the line's Price column — its price before discount — to the
  old price, exactly as typing it there would (`/api/orders/update-item`
  `priceBeforeDiscount`): the line keeps its Disc %, which comes off the old
  price. Remove sets it back to the list price.
- Nothing stores that an old price was applied: a row reads "applied" when
  the line's price before discount equals the customer's old price. A price
  typed to the same figure therefore also reads as applied — it is the same
  price.
- On the web each Apply saves at once, like every other edit on that page,
  shown immediately and put back if the server refuses (rule 9). Apply all
  saves line by line, as the round-subtotal override already does. On the
  phone the editor holds every change until Save, so an applied old price is
  saved with the rest, and Cancel drops it.

## 2026-11-21 — Product photos load faster on iPhone, iPad and Mac

Owner: "the image load time on the iOS is slow, make it faster". iOS commit
fa80d21, built for the simulator and Mac Catalyst; web change in
lib/google-drive.ts. The phone's
photo path was already cached on disk, sized to the tile and deduplicated
(2026-09-18 onward), so this went after where the time still goes.
- **Twelve photos in flight, not six** (`SKUPhotoPipeline.maxConcurrent`).
  Six is the old HTTP/1.1 per-host habit; Vercel serves HTTP/2, one
  connection carrying every request, and each photo is mostly waiting on the
  server (a refused request alone measures ~250 ms from here, bom1). A
  screen of eighteen tiles came in three waves; now one or two. The queue is
  still newest first, so on-screen tiles go before ones scrolled past.
- **The rest of the page is fetched ahead** in the Products icon grid: when
  a page of 50 shows, its photos are queued at the tile width (400), before
  the visible tiles ask, so the visible ones still go first. Each lands in
  the disk cache, so a page is downloaded once, not once per visit. Traffic
  is Vercel's, not Supabase's — the egress quota (2026-11-08) is untouched.
- **A larger copy serves a smaller request**: a tile whose photo is held in
  memory or on disk at a larger width (the article sheet's 1024) is drawn
  from it instead of being fetched again.
- **The article sheet shows the tile's photo at once** and swaps in the
  sharper 1024 copy when it arrives, instead of an empty skeleton for as
  long as that takes. If the sharp copy fails the smaller one stays.
- **Server: one call to Google per new photo instead of two.** The folder
  walk and the cold-start direct search now ask Drive for each file's
  `thumbnailLink` in the same call and keep it (`seedThumbLinks`, dated from
  when the walk began, same 45-minute trust as before), so the first
  thumbnail of a photo no longer needs a separate metadata call. An expired
  link is still replaced by `fetchDriveThumbnail`'s existing retry. This
  helps the web's grids too.
- Not done: the folder browser's `DrivePhotoThumb` (the Photos tab) still
  takes its own path — Drive's thumbnail link straight from the listing —
  and still shows a spinner; the warehouse pick list gets no page prefetch
  (that file holds another session's uncommitted work). Neither was measured
  as the slow screen. WebP/AVIF is still not done (CLAUDE.md).

## 2026-11-21 — A line added on the phone is saved once, not again on every edit

Owner: adding a product to an order on the iPhone and then changing
quantities "multiplied by 12" the lines: the warehouse pick grid showed one
SKU (GLT3258) as lines 1–8 and more. iOS only; the web is not affected (its
add-item route finds the SKU's existing line in the database and merges).
- **Cause.** A line added on the phone is given an id by the screen. When it
  was inserted the database gave it a different id, but the screen's copy of
  the order kept the screen's id (a refresh keeps the local copy while writes
  are in flight, and nothing re-reads the order after them). Every later save
  of that order matched lines to the database by id, did not find the
  screen's id, and inserted the line again. The same save tries to delete
  rows the screen does not show, which should have removed the earlier
  copy, but for this user that delete removed nothing — the copies piled up,
  one per save.
- **Fix.** When the edit path inserts a line it asks for the new row's id
  back (`select("id, sku")`) and remembers screen id → database id
  (`AppDataManager.savedLineIds`); the next save looks every line up through
  that first, so it updates the row instead of inserting it again. This also
  covers a save queued before the first one finished and the offline queue's
  replay in the same app session. Rows are paired by SKU, not by position.
  The new-order insert does not ask for ids back: a salesman's session might
  not be allowed to read back rows it just wrote, and a refused read-back
  would refuse the whole order.
- Chose remembering the database's id over sending the screen's own UUID as
  the row id: the database's column grants on `order_items` are not in this
  repo, and an insert naming a column it is not granted is refused whole
  (the `unit_cost` trap, 2026-09-27).
- **Not done:** the order already damaged keeps its extra lines; a manager
  removes them on the order page (manager_edit_order puts stock back if
  approval took it). Why the phone's delete of an unshown line removed
  nothing for this user was not traced — the policies on `order_items` live
  only in the database. If it was refused, Remove from order on the phone
  also does nothing for that user; worth checking separately.

2026-11-21 — Same, for the Photos tab and the warehouse pick list (owner:
"continue with the photos tab and warehouse pick list"). iOS commit 5424e77,
built for the simulator and Mac Catalyst; web change app/api/drive/file.
- **Photos tab.** Its tiles load by Drive file, not by SKU, and fetched
  Drive's thumbnail link straight from the folder listing. The listing is
  saved on disk and shown first, and Drive's links expire after a few hours,
  so on most visits every tile not yet on the phone failed and then
  downloaded the FULL ORIGINAL through /api/drive/file, megabytes each. Now
  a link is tried only if the server handed it out in the last 45 minutes
  (the server's own limit); otherwise the tile asks the server for
  `/api/drive/file?id=…&w=512`, which serves Drive's thumbnail from the
  server's shared cache (same `fetchDriveThumbnail` as /api/product-photo,
  original only when Drive has none yet). Twelve downloads at a time, newest
  first, as the product grid. Decoded off the main thread at 512 pixels. The
  same path serves cheque and delivery-proof photos (DriveProofSheet), which
  were already shrunk to 512 on the phone, so they look the same.
- `/api/drive/file` without `w` is unchanged (the original), so older app
  builds and every other caller behave as before; an older server ignores
  `w` and the phone still copes.
- The tile shows a skeleton while it loads, not a spinner (CLAUDE.md rule
  9), as the product grid's tiles already did.
- **Pick list.** Opening an order queues every line's photo at 400 pixels,
  so the rows further down are on the phone before the picker scrolls to
  them. 400 serves a smaller tile too, so the zoom slider does not undo it.

2026-11-22 — Past expenses, Jan 2024 to Oct 2026, loaded from the owner's
spreadsheet (owner: "make this into an sql that i can upload for the
expenses"). RUN-ME-45. The expenses table was empty.
- **Source:** the 2025EXP sheet in "INVOICE UPDATED 2025 (2).xlsx", the only
  one that lists every expense line by month (the copy inside
  Famlist_Balance_Sheet gives identical SQL). Not used: ECOM BANK PAYMENT's
  collections (money in) and its PURCHASE & OUTWARD sheet (stock purchases,
  owner chose to leave them out), and TURTEES_KEY_PRODUCT (a product list).
- **One expense per sheet line per month, dated the 1st of that month.** The
  sheet has monthly amounts, not days. Notes say "Imported from 2025EXP,
  cell XX", so any figure leads back to its cell, and a re-run deletes only
  rows carrying that note and loads them again. Nothing typed into the app
  is touched.
- **Estimates left out (owner's choice):** the 5% bad-debt provision,
  warehouse and stand depreciation, and the monthly leave-salary and
  licence-renewal accruals. The real licence payments are their own lines,
  so keeping the accruals counted licences twice. Also left out: VAT paid
  (tax, not an expense), the refundable Sharjah licence deposit, the DXB
  renewal with no month, and Nov/Dec 2026 (not over yet).
- **Kept:** the 2024 one-offs written below the sheet's total (Kotakkal,
  mezzanine floor, office fit-out, Sharjah licence), which were real money
  paid. 2024 salaries exist only as the monthly total in row 121, so they
  load as one "Salaries — all staff" line a month.
- **Type:** salary, leave salary, end of service, rent, vehicle rent,
  mobile, subscriptions, website, Xena, warehouse commission, SEWA, visa and
  vehicle registration are Fixed; everything else is Variable. No Purchase
  rows.
- **Salesman:** a line naming one person (petrol, mobile, car service,
  salary, incentive) gets that person's salesman_id when their first name
  matches exactly one row in users; otherwise it stays unattributed. Logged
  by the first active admin, else manager, because the SQL editor has no
  signed-in user.
- Totals reconcile with the sheet: 2024 equals TOTAL EXP minus the estimates
  plus the one-offs. 2025 is 1,126.55 above it, and 2026 (Jan–Oct) is
  34,200.54 above it, both because of sheet subtotal errors (Nov-25 skips
  row 3; Oct-26's running-expense subtotal is blank).
- The SQL file names staff and their salaries, and GitHub is public, so it
  is gitignored and kept on this Mac only.
- Amounts go in as AED with two decimals, as the Expense form and
  formatAed already store them; `expenses.amount` is not in minor units.

2026-11-22 — Expense list: every expense, in a fixed order (owner: "cannot
see the total's and also the expense should be sorted properly and not
random like this").
- **Missing rows.** `/api/expenses` read the table in one request, and
  PostgREST stops at 1,000 rows without saying so. After RUN-ME-45 the table
  holds 1,057, so the list, its "Total" (AED 2,050,695.67 instead of
  2,182,041.67) and the Excel export all lost the oldest 57 (early 2024).
  Both now read through `fetchAllPages`, ordered date then id. The iPhone/Mac
  app already paged (Paging.swift) and had all of them.
- **Order within a day.** Sorting was by date alone, so expenses sharing a
  date came out in the database's order — effectively random, and every
  RUN-ME-45 row is dated the 1st of its month. Ties now fall back on
  category, then description (A–Z, case-insensitive, numbers in number
  order), then id. Chosen over amount so a month reads as its kinds of
  spending grouped together (all Petrol lines side by side), which matches
  how the 2025EXP sheet lists them; "Amount high to low" is there for size.
  Amount sorts (and the app's Category sort) break ties newest first.
  `lib/expenseOrder.ts` on the web, `ExpenseOrder` in ExpenseView.swift on
  iPhone/iPad/Mac; the export uses the "Newest first" order.
- **The summary card is unchanged.** Its tiles are this calendar month, and
  nothing has been logged for November 2026 yet, so they read AED 0.00 with
  last month (AED 65,800.54) underneath; the category donut is hidden for
  the same reason. Not changed without the owner asking.

2026-11-27 — Salesman route log: the road each salesman's iPhone or iPad
drives, kept per day (owner: "track where the salesmen goes with our company
owned ipads … the route path should be logged each day … not only on ipads,
but also iphones … fixed hours, morning 5am to 12pm … forever if possible or
a year is fine").
- **Built into the Billing app, not device management.** Find My keeps no
  history and an MDM cannot track continuously (only Lost Mode, which locks
  the device) and is paid. `RouteTracker.swift` records a point every ~150 m
  driven while a **salesman** is signed in, inside the window; anyone else
  signed in on the device records nothing. Not on the Mac (nobody drives it).
- **Window = 05:00 to 12:00 noon, device clock**, read from
  `location_tracking_hours()` (RUN-ME-46) so it changes with one SQL edit
  and no app release. The owner wrote "5am to 12pm" and added that hours vary
  by salesman; taken literally as noon. If midnight was meant, change the
  function to `select 5, 24`. Not enforced by the database: a server-side
  check would need one time zone, and overseas (country-stock) staff would be
  hours off.
- **Kept forever** (no deletion policy, no purge). Size, not egress, is the
  limit: ~500–1,000 points per salesman per busy day, ~100 KB with the index,
  so roughly 30 MB per salesman per year against the Free plan's 500 MB
  database (32 MB used in Nov). Revisit when the database nears it.
- **No timers** (egress lesson, 2026-11-08). Batches go up when 40 points
  wait, when the oldest is 10 minutes old, on pause, or when the app comes
  forward — all from the location callbacks. An upload is an insert with a
  one-number reply. The queue is a file per user, capped at 20,000 points.
- **Battery:** iOS may pause the GPS when the device stops (inside a shop);
  the significant-change service wakes it and also relaunches a closed app.
  The cost: up to a few hundred metres missing after a long stop.
- **Honest by design (rule 10):** the permission prompt says what it is for,
  iOS's location indicator shows while recording in the background
  (`showsBackgroundLocationIndicator`), and a salesman may read their own
  points (RLS) though only managers get a screen for it.
- **Write path is an RPC**, `log_location_points(jsonb)`, SECURITY INVOKER,
  that stamps `user_id = current_app_user_id()` itself and ignores points
  already stored (key = user_id + recorded_at), so a retried batch is not
  doubled. No update/delete policy; TRUNCATE revoked too, since Supabase's
  default grants include it and RLS does not stop it. Proven on PGlite with
  stub auth functions: own insert OK, insert as another user refused,
  update/delete/truncate refused, salesman sees own only, manager sees all,
  anon refused.
- **Viewer: "Route driven"** on Planning for managers — a card on the web
  (`DrivenRoute.tsx`, `/api/planning/track`), a menu item opening
  `DrivenRouteSheet.swift` on iPhone/iPad/Mac. One salesman, one date, the
  line, the first/last time and the distance. A pause over 20 minutes that
  ends over 1 km away breaks the line and is not counted as distance
  (`lib/routeTrail.ts` / `RouteTrail`), so a switched-off phone does not draw
  a straight line across town. Planned stops and visits are not overlaid —
  not asked for.
- **Not done / unknown:** whether the iPads are Wi-Fi + Cellular (a Wi-Fi-only
  iPad has no GPS and will record little on the road); each device must be
  allowed location "Always" once by hand.

2026-11-27 — Route log window is 5 am to MIDNIGHT (owner: "5am to 12am"),
correcting the noon reading above. Changed in the database
(`location_tracking_hours()` → 5, 24; RUN-ME-47, and RUN-ME-46 updated so a
re-run does not put noon back) and in the app's fallback for a device that
has not asked yet. RUN-ME-46 confirmed live the same day (location_points
present; the hours function answers anon with 42501, not "not found").

2026-11-27 — Device locations: every user, every device, admins only;
admins are what they signed in as (owner: "record the path of the user from
5 am to 12am. i should be able to check where the device is. and which all
locations the user/device has been to. at the end, it should give the data
only to the admin and not the manager. Also do the same for all devices/user
types who have our app installed. Make the ajnaz and bilal account admins.
something happened to bilal's account. Also, if bilal … selects on warehouse
and then signs in, he will have access … as a warehouse user, … salesman's
page … salesman, … manager … admin"). RUN-ME-48.
- **Who is recorded:** anybody signed in to the app, any role, on iPhone,
  iPad and now Mac (Wi-Fi position; records while the app is open — a Mac
  app is not relaunched in the background). Mac sandbox needed
  ENABLE_RESOURCE_ACCESS_LOCATION = YES (Debug + Release). Not the web
  (nothing is installed) and not the Watch app.
- **Who reads:** admins only (`current_user_is_admin()`), replacing RUN-ME-46's
  manager-or-self policy — the owner said "only to the admin", so a person no
  longer reads their own points either. Nobody writes the tables directly:
  `log_location_points(p_points, p_device)` is SECURITY DEFINER and stamps
  `user_id = current_app_user_id()` itself. p_device defaults to null so a
  first-build phone keeps working (its points just carry no device).
- **Devices:** `tracked_devices`, one row per Apple identifierForVendor, with
  who last used it and its newest position (never moved backwards by a late
  batch) — "where is the device" is one small read. The app checks in at most
  every 15 minutes while open even with no points, so "app last open" shows a
  device that is alive but outside the window or without permission.
- **Places visited:** computed, not stored — `findStops` (lib/routeTrail.ts,
  RouteTrail.stops in Swift): consecutive points within 250 m of where the
  device arrived, for 5+ minutes, ending at the first point seen away (or its
  own last point if what follows is a recording gap). Addresses from Apple's
  reverse geocoder (MapKit JS / CLGeocoder), one at a time, first 40 only.
  Not matched to customers: customers carry no coordinates.
- **Viewer:** Planning → "Devices" (web card, app ••• menu): map of every
  device's last position, list with person/role/device/last position/app last
  open; pick one for its day (route, distance, numbered places). Replaces the
  manager-only "Route driven" card (DrivenRoute.tsx / DrivenRouteSheet.swift
  deleted).
- **Bilal's account:** cause unknown from here. RUN-ME-48 section 1 lists both
  accounts' state (no login / not linked / inactive / banned / unconfirmed)
  before section 2 relinks the staff row to its login by address, sets admin +
  active, lifts a ban and confirms the login. The password is not touched.
  Proven on PGlite with Bilal's row deliberately linked to the wrong login,
  inactive, salesman and banned: all four fixed.
- **Sign-in door for admins:** an account the database says is admin becomes
  salesman or warehouse for the session when it signs in by that door; the
  Manager door is the full admin. Web: `fgt-act-as` cookie set by LoginForm,
  honoured in lib/auth.ts `actingAs`, cleared on logout. App: the sign-in
  screen's remembered door (`fgt-login-role`), applied in BillingApp
  (ActingRole.swift) and sent to the web API as `X-Act-As`. Only ever a step
  down, only for real admins — nobody can claim their way up. Applies to every
  admin, not only Bilal (both admins asked for). RLS still sees the real admin:
  the door decides what the app shows and its own role checks, not what the
  database would allow; screens that scope by role (salesman sees own orders)
  already filter by user id, so the admin-as-salesman sees his own.

2026-11-27 — The day's route replays when opened, over 4 seconds — the one
exception to "nothing over 400ms" (owner: "Make a fluid animation of the path
they take each day when opened"; asked, and chose "Replay over ~4 seconds"
over keeping within 400 ms, which would have been a flick too fast to follow).
- The line grows along the road paced by distance (not by clock time, so an
  hour parked does not stall it), a dot leading it; each place visited
  appears as the dot reaches it; Last point appears at the end. The camera
  frames the whole day first and holds still — following the dot would move
  the map for four seconds.
- Eased in and out with a cosine, not a spring: CLAUDE.md says springs for
  position, but a critically damped spring draws ~90% of the line in the
  first 40% of the time and creeps through the rest — the opposite of a
  readable replay. Logged as a second, deliberate exception, scoped to this
  replay only.
- Reduced motion (web `prefers-reduced-motion`, app Reduce Motion): the
  finished line at once, every pin in place.
- Web: RouteMap's trail branch updates the PolylineOverlay points each
  animation frame (lib/routeTrail.ts replayGeometry/trailUpTo/distanceAlong).
  An address arriving for a place renames its pin in place instead of
  redrawing, which would restart the replay. App: DeviceDayView redraws its
  MapPolylines from `drawnMetres` on a ~60 fps task; same maths in
  RouteTrail (checked against the web's test numbers).
- No Replay button — not asked for. Picking the date again replays it.

2026-11-27 — Devices on one map; stays of 20+ minutes coloured by length;
RUN-ME-48 gets past the staff guard (owner: "Make sure it is clear and easy
to see. Make it one map instead of two. It shows the current location of the
device + the route. Every location where the user has stayed for more than
20mins should be shown. In different colors. e.g. green for 20mins, blue for
30+ mins... 45mins, 1hr, 2hr, 3hr. The exact time period or ~ time period
should be shown, rounded to the nearest 5mins." — and RUN-ME-48 failed with
"Only a manager can change a role, access, username or sales goal").
- **RUN-ME-48:** `guard_user_privileged_columns` (RUN-ME-3/20) lets only a
  signed-in manager or service_role change role/is_active/auth_user_id; the
  SQL editor is neither. Section 2 now disables that one trigger inside its DO
  block and re-enables it at the end — a failure rolls the disable back with
  everything else. The final check confirms the guard is on again. Proven on
  PGlite with the guard installed.
- **One map** (web card, app screen): nobody picked → every device's current
  position; a device picked → its current position ("Now", text-primary
  marker, always shown, on any date), the day's route (replayed) and its
  stays. The separate devices map and day map, and the "Last point" marker
  (redundant next to "Now"), are gone. Picking the device again, or "All
  devices", goes back.
- **Clearer:** route line 5 px over a 9 px pale casing (was 3 px), map 360 /
  480 px tall (was 320 / 420).
- **Stays:** findStops threshold 5 → 20 minutes. Bands by the length rounded
  to 5 minutes: 20–25 green, 30–40 blue, 45–55 violet, 1–2 hr orange,
  2–3 hr red, 3 hr+ dark red. The owner named green and blue and the
  thresholds; the other four colours are my choice, spread around the hue
  wheel and kept dark enough for the white number on the pin. New semantic
  tokens --stay-20…--stay-180 in OKLCH, light and dark (CLAUDE.md asks
  before new colours — the owner asked for these); the app's StayPalette
  holds their sRGB equivalents. Pins say "~35 min" under them; the list
  gives the place, "~10:05 – 10:40" (both ends rounded to 5 minutes) and the
  length. Colour is never the only cue: every pin and row carries the length
  in words, and a key lists all six bands (those on the map full strength).
- The list's length is in normal text, not the band colour: green and orange
  text on white fall short of 4.5:1.

## 2026-11-27 — Famlist Assistant button removed (web + iPhone/iPad/Mac)

Removed at the owner's request ("remove the https://famlist-assistant.vercel.app
button"). This reverses the 2026-09-08 entry above, which added it. Web: the
sparkles link beside the account menu in `components/nav/Topbar.tsx` and its two
strings (`nav.openAssistant`, `nav.assistant`). App: the shared
`AssistantButton.swift` and its three uses in the manager, salesman and
warehouse dashboard toolbars, so the Mac Catalyst build loses it too. The
assistant app itself is untouched — it is still at its own address, just no
longer linked from billing.

## 2026-11-27 — Route planner with Siri: design written, not built

Owner asked for "a route planner… based on the data, not AI… compatible with
Siri ('hey Siri, give me a route for today')". Design in
`docs/ROUTE-PLANNER-DESIGN.md`; nothing is built until the owner answers its
§7 questions. Choices made in the design, for the record:
- It extends the 2026-09-18 planner (same tiers, hand order still on the
  device, no `routes` table) rather than starting a second one.
- One pure `planRoute` per app, checked against shared JSON fixtures. A
  Postgres `plan_route()` was rejected because it would be a third copy of the
  aging rules.
- Siri reads cached data and uses straight-line distance between saved shop
  locations, so the answer is instant and adds no egress. Apple's live travel
  times stay a button on the Planning screen.
- The only schema change proposed is `customers.latitude/longitude`
  (+ source, set_at). Today no customer has a stored location, and geocoding
  UAE addresses is the reason routes jump around.
- Apple will not register a Siri phrase without the app name in it, so the
  exact words "give me a route for today" need a one-time personal Shortcut
  (or a shorter app name). This is written down so nobody promises otherwise.

2026-11-27 — Route planner: the owner's first answers, folded into
`docs/ROUTE-PLANNER-DESIGN.md` —
- No limit on stops. About 10–12 is expected when shops are near.
- "Nearby" is 50 km, and a whole route stays within 200 km. The draft's
  15 km was far too small for how the UAE is covered.
- Siri says no money amounts, and its card shows none (the card can sit on
  the lock screen). Counts and shop names only.
- Everyone asks for their own route only. The Siri intent has no salesman
  parameter.
- A route is chosen by city (`customers.district`: Sharjah, Dubai, Ajman…),
  never by the device's position. Engineer's reading: the route starts at
  its highest-ranked shop, and "Start driving" leaves the way to stop 1 to
  Apple Maps. A shop more than 200 km from the rest is left for its own
  city's day, even if overdue. This replaces the draft's "overdue is never
  left out" rule, which could not hold alongside a 200 km route.
- Flagged, not changed: the existing manager salesman picker on Planning
  stays until the owner says to remove it (rule 1).

2026-11-27 — Route planner: the owner's second answers, folded into
`docs/ROUTE-PLANNER-DESIGN.md`; the design has no open questions left —
- Shop locations: "save the location". Saved from the shop itself, by a
  Pin button or on Arrived. The address-geocoding backfill job is dropped.
  Until a shop is saved, the planner geocodes its address as it does today.
- Siri wording accepted. Phrases carry "in FGT Billing", the exact words
  need a one-time personal Shortcut, and the app is not renamed.
- A shop drops to the bottom only when it was visited in the last 3 days
  AND ordered. The reason: the new invoice would otherwise send the
  salesman straight back to collect it. Overdue never drops. "3 days" is
  the draft's figure, not one the owner named.
- The manager's salesman picker on Planning stays; Siri is own-route only.

2026-11-27 — Order PDF and Excel are both named "INV-4712-QUEEN GENERAL
TRADING LLC" (owner) — Asked for: the order export name, PDF and Excel,
in the format "INV-4712-QUEEN GENERAL TRADING LLC.pdf".
- Replaces both earlier names: the PDF's "INV4712.NOV26" and the Excel's
  "M&SAVE SUPERMARKET LLC INV4712.NOV26" (2026-11-19). The month/year is
  gone from the name because the owner's format has none; the invoice still
  prints its date inside.
- One helper per app so the two can never drift: web `invoiceFileBase(number,
  customerName)` in lib/invoice-template.ts (the Excel-only helper is
  removed); phone/Mac `InvoiceTemplate.exportFileName(for:customerName:
  extension:)`. Web Excel stays .xlsx, phone/Mac Excel stays .xls.
- Also applies to every PDF inside the bulk "Download All" zip (web job and
  phone/Mac) — they were named by the same helper, and one invoice should
  carry one name wherever it is saved. Two invoices with one number still
  get the order-id suffix as before.
- The customer name is upper-cased, as the owner wrote it, and keeps the
  statement files' character rule (letters, digits, _ & . ( ) - and space;
  anything else becomes a space), cut at 60 characters. No customer, or a
  name with nothing left (e.g. Arabic only) → "INV-4712". No invoice number
  yet → "INV-DRAFT-…". A number already stored as "INV4712"/"INV-4712" is
  not doubled to "INV-INV4712".

2026-11-27 — The Mac app made like the web, tested signed in (owner: "Make
the MacOS app exactly like the web app. every feature and everything. No one
is using it cause it lacks and has so many bugs ... Test everything").
The Mac app is the iPhone app's Billing target, so all of this reaches
iPhone and iPad too unless marked Mac. iOS repo commits 801f522..HEAD on
2026-11-27. Built for Mac Catalyst and the iOS Simulator; the Mac build was
run signed in as a manager and each screen compared with the web.
- **Committed the 2026-10-23 bug sweep (801f522).** It had sat uncommitted
  for a month in every build; committed as it stood, Swift files only. The
  owner's Xcode edits (version 7.4.1 build 14, schemes) stay uncommitted.
- **Sheets on the Mac** opened at their content's size, about 420x360 in a
  1,500-point window (a statement showed three rows; Account hid Sign Out).
  All 96 sheets now take most of the window on the Mac, from one place
  (MacSheetSizing.swift: UIKit's present is wrapped and the sheet's size is
  held). Alerts, share sheets, file pickers and full-screen covers are
  untouched; iPhone and iPad unchanged.
- **Amounts in full on the Mac** ("150,985.93", as the web), shortened
  ("151K") on iPhone only: AppTheme.amount / amountWithCurrency / amountFit.
- Order cards were grey with a pale mint total (~1.3:1); the gear opened
  Account; sidebar icons were named after their SF Symbol for VoiceOver.
- **Areas brought to the web**, each from the web component as reference
  (details in each commit message): Orders (manager edits go through
  manager_edit_order so stock moves; sort and cross-tab search; This month
  with GP; stage values and Potential total; Adjust view; Export / Import
  orders; line GP and price-from-margin; subtotal override; "As arranged";
  reopen packed; confirm Reject and Undo approval; invoice PDF on A4 with
  logo, line discount, salesman's phone). Dashboard and Sales (month
  chooser; payments chart from confirmed payments, paged; average-sale range,
  previous period, Category/Product; salesman drill-down 7d/30d/MTD/YTD with
  prorated goal; every salesman in the goal table; skeletons not zeros).
  Customers (summary card; active customers only, as the web; overdue
  default 90 days not 30; Payments needed / Overdue / No data; delete; code
  editable; collect through the Payments form; Suggest customer for staff).
  Products (Sold/Sale/GP/SHD as the web — SHD was months, 30x too small —
  paged past 1,000; SKU and Active saved; Keep/Add/Replace import; barcode
  search; low stock; own presets; photo upload; Gallery/Photos/Select →
  order; Scan invoice with editable review). Payments (kept between visits,
  skeletons; cheque image from a file on the Mac, uploaded; photo from the
  row; in-row Confirm and cheque status; cash/cheque switch; paging; Mine
  only on the server; Export). Warehouse (Waiting/Picking/Packed on iPad and
  Mac; visible line actions; short pick writes picked_qty via
  update-picked-qty; offline banner; bell is a glance, tray the Inbox).
  Reports (Sales widgets board above the tabs; tables use the width; kept
  120 s between visits; inactive customers "—"). Planning (normal customers
  kept, all listed and the first 25 routed, visits saved through
  api/planning/visits, starting point, per-leg distance). Settings, Inbox,
  Users, Account (light/dark, data downloads and the editable sheet, logo
  for managers, zones remove/default, no self role change, goal/bonus/offer
  per salesman, e-mail and photo, Go menu shortcuts; Inbox from the web's
  sources, no raw order ids, Clear keeps news).
  Salesman (own orders matched by id — the list used to empty to pending-only
  on refresh; search, sort, delete to Recently deleted via api/orders/delete;
  drafts kept on the server as the web keeps them, device copy as offline
  net; the web's dashboard widgets; read-only catalogue, no cost read).
- Display currency converts the dashboard's Sales, Gross profit and Profit
  only, as the web's DashboardView does; every other amount stays AED.
  The accent colour reaches the ~30 places that use AppTheme.accent; ~190
  use the fixed brand teal and were left (a wide rewrite, not asked).
- The sidebar gear opens Settings in its own sheet (an earlier attempt that
  pushed Settings inside Account did nothing: a destination presented in
  the first frame is ignored).
- **Caches** (memory only, cleared on sign-out/user change): customers
  ledger 60 s, reports 120 s, payments per user/door/Mine only — the screens
  had re-read everything on every visit (Payments ~10 s). No timers.
- **Deliberately not done:** Scan with AI as a free-standing button
  (DECISIONS 2026-09-04; the web has none); New order for warehouse (the web
  hides it); statements stay on Letter (column widths fixed; the web prints
  A4 — owed); custom product presets and order Adjust view stay on the device.
- Not run signed in as salesman or warehouse (no password to type); those
  screens were built against the web and compiled, not clicked through.

2026-11-28 — The Mac app looks like the web app (owner: "They should also
look similar" / "Make the mac app look like the web app"). iOS repo
2277334..HEAD. Mac and iPad (the wide sidebar layout); the iPhone keeps its
own look except the accent colour and grouped amounts.
- **One translation of the web's design** (Billing/WebLook.swift): its
  tokens (canvas #F2F2F7/#000, surface, ink #14141F, secondary #6B6B76,
  accent #2FC494/#34D9A8, hairline), its card (30pt corners, hairline edge,
  one soft shadow), button tiers (primary/tinted/plain/danger/outline),
  page header, search field, chips, segmented control, pills, tables and
  summary tiles. Every Mac page draws from it. The web's 30pt card radius
  is used on the Mac even though CLAUDE.md lists 6/10/16: the web is the
  reference the owner asked to match, and it already uses 30.
- **Shell as the web's** (all three roles): sidebar (outline icons, web
  order — Expense after Sales — pale accent pill, Settings alone at the
  bottom), top bar (photo/initials, name, role as a menu with Account,
  Settings, Sign out; Inbox and bell as plain round icons), the page on the
  canvas. The window title and each page's navigation bar are hidden; pages
  draw a large left title with their actions on the right instead, as the
  web does. `\.webChrome` tells a page it is inside this shell.
- **Brand green = the web's accent** on every screen and device (was
  #5CC7A6).
- **Pages**: Dashboard (greeting + month, four tiles, pipeline bar, widget
  grid with the web's charts), Sales, Orders (switcher card, tables),
  order editor and new order, Invoices, Customers, Payments, Products,
  Expense, Reports (Sales widgets board), Planning, the salesman and
  warehouse pages and pick screen, Settings (left rail like the web),
  Account, Users, Inbox, Trash and the sign-in screen (centred card).
  Sheets choose the web look by device, since they sit outside the shell.
- Kept on purpose where the web differs: the app's own controls the web
  lacks (Payments filter chips, Sales range row, category chips, warehouse
  extra tiles) restyled rather than removed; export links read "Export
  CSV" where the app writes CSV; Orders header and switcher stay fixed
  while the list scrolls; Reject is plain as in OrderDetail.tsx (its
  confirm is red); status pills use the web's words ("Accepted").
- **Amounts** carry thousands separators everywhere ("AED 1,297.00"):
  AppTheme.money promised it and never did.

## 2026-11-28 — A receipt number on every payment (typed, from the receipt book)

Owner: "in the payments collection page, Make option for receipt number for
each of the receipts." Asked whether the app should number them or the
collector should type them: "Typed in (receipt book)".

- `payments.receipt_number text`, nullable (scratchpad/RUN-ME-49). Plain
  text, not a number: receipt books are printed with prefixes and leading
  zeros ("A-00412"). A check refuses an empty or all-space value, so a
  blank is always null.
- NOT unique and NOT generated — Rejected: a database sequence (like
  CN/GRV numbers). The owner chose the printed book, and two salesmen can
  carry books that both start at 001, so a unique index would refuse real
  collections.
- Optional on the collect sheet (web Log Payment; phone Payments → Add and
  the customer's collect sheet), for cash and cheque alike, placed above
  Notes. Editable on the edit sheet by whoever may edit the payment, as the
  web's edit sheet already lets the collector change everything else they
  typed. Shown on each payment row as "Receipt A-00412" (web, phone, Mac
  table and web-look rows) and as a "Receipt No" column in the Payments
  Excel export.
- Both apps work before RUN-ME-49 is run: the list asks for the column and
  asks again without it; a save with a receipt number retries without it;
  an edit sends it only when it changed. Until the file is run a typed
  number is silently not kept — the same trade-off RUN-ME-25 made for
  discounts.
- No new RLS: the column is on `payments`, whose policies already decide
  who reads and writes the row.

2026-11-28 — The Mac's widgets are the web's widgets (owner: "all the
widgets should be the same too"). Mac and iPad; the iPhone keeps its cards.
- **One widget system as the web's** (Billing/WebWidgets.swift): Full /
  Half / Quarter on the web's 4-column grid, the web's Arrange mode (minus
  to hide, drag to reorder, size per widget, a gallery from the bottom with
  This page and the catalogue by category), and the 8 catalogue widgets
  (cat:saleTrend … cat:expense) borrowable onto any page.
- **Same widget lists and defaults as the web**: Dashboard (stats, pipeline,
  avgSale, payments, expense, leaderboard, categorySales hidden by default),
  Sales (stats, trend, goal, gp, ordersPayments, monthlyDetail), Reports
  board (monthlyAverage, targetProgress, monthSummary, weeklyReport and
  categoryBreakdown hidden by default, gpCalculation — new on the Mac),
  salesman dashboard (stats, newOrder, pipeline, payments3, target, trend,
  monthly; order only, as the web). The warehouse has no widgets on the web
  and none here.
- **The arrangement is shared with the web**: read from and written to the
  same users.preferences keys (dashboardLayout/Sizes/Hidden, salesLayout/
  Sizes, reportsLayout/Sizes/Hidden), only changed keys, merged. Arranging
  on the Mac moves the web's widgets and the other way round (read at
  sign-in). Manager and salesman share dashboardLayout, as on the web.
- Kept although the web lacks them (rule 1, owner to decide): the Team
  goal card under the dashboard grid; the Sales page's 7D/Month/YTD row;
  the Target card's caption line. Goal/bonus/offer are edited in a sheet,
  not inside each row. Skeletons where the web shows zeros while loading.
- Owner, asked whether to remove the Team goal card to match the web
  exactly: "Keep it". It stays under the Mac dashboard's widget grid.

2026-11-28 — Reports: a period on Sales, Balance Sheet, Purchases and GRV
(owner: "year to date report exports. default dates + custom dates").
The iPhone, iPad and Mac app got the same the same day (entry below).
- Owner's choices, asked: the period applies to all four of those reports;
  the presets are **This month (Month to date), Last month, Year to date**,
  plus Custom From–To; each report **opens on Month to date**, as before.
  Customer Aging, Statement Summary, Salesman Statement and Stock are as of
  now and have no period.
- One period for the four, held on the Reports page, so switching tabs
  keeps it. It is the existing DateRangePicker (Dashboard, Sales) with a
  preset list of its own; "Last month" is new in it. The screen and every
  download follow the period: the CSVs, and Reports → GRV's "Export GRVs"
  Excel (`/api/grv/excel?from=&to=`). Download names carry the dates
  ("sales-leaderboard 2026-01-01 to 2026-11-28.csv", "GRV 01.01.2026 -
  28.11.2026.xlsx"); the Balance Sheet CSV's first row is the period.
- Dating, each by what the report already used: Sales and the Balance
  Sheet by billing date; expenses by their calendar date; purchases by the
  local day of grn_date (a day either side is read and the edges settled on
  this clock, since whether grn_date is a date or an instant was not
  checked); GRVs by created_at, the date every GRV list prints — the
  by-product table counts approved returns raised in the period.
- Labels: the Sales column reads "Month-to-date sales" on Month to date and
  "Sales, Year to date" (or the dates) otherwise. The Balance Sheet keeps
  "Monthly sales/expense" for any single month and says "Sales"/"Expense"
  for longer periods.
- Paged reads (a year passes the 1,000 rows one request returns): the
  Balance Sheet's orders and their lines (the lines were one unpaged
  request, raised 2026-10-12 and now fixed for this screen), purchases in a
  period, and their product names. Purchases without a period still read
  the newest 100 (no caller left on the web, kept for the default).
- A failed load now says so ("Couldn't load this report for the period")
  instead of staying on a skeleton.
- Consequences to know: Purchases used to show the newest 100 receipts and
  GRV every return ever; both now open on this month. A pending return
  older than this month is still on Payments → Returns, or on Reports → GRV
  under a wider period. Payments → Returns' own "Export GRVs" and the
  phone's still download every return. The Reports board (widgets above the
  tabs) is unchanged and stays this month.
- Not checked on screen: the dev server reaches the live database and
  signing in there was not done. TypeScript, lint, production build,
  test:tenancy, test:paging and test:money pass.

2026-11-28 — The same period on the iPhone, iPad and Mac Reports (iOS
commit f7a19e3). Owner: "Yes, do the app".
- A "Period" row above Sales, Balance Sheet, Purchases and GRV, with the
  app's existing DayWindowPicker (the Dashboard's range menu): Month to
  date (opens), Last month, Year to date, Custom… (from / to, Apply). The
  period is held for the session, like the tab.
- `DayWindow.Preset` gained `.lastMonth`, but `allCases` is written out as
  the four the Dashboard and Sales offer, so their menus are unchanged;
  `Preset.reports` is Reports' three.
- Sales by salesman filters the orders already on the device (the app
  holds every order) — no new read. Balance Sheet: orders from local
  midnight on the first day to local midnight after the last, expenses by
  calendar day; this month's figures stay under the cache key the Sales
  widgets board's GP card reads. Purchases: every receipt in the period,
  paged, a day either side read and settled on this clock (as the web);
  it used to be the newest 200. GRV: returns raised in the period, the
  by-product breakdown likewise, and "Export GRVs" sends the period to
  /api/grv/excel. Each period is cached on its own; a period changed while
  a load is on its way does not get the old period's figures.
- Download names and labels as the web (see entry above).
- Checked: iPhone simulator and Mac Catalyst builds, and
  BillingTests/ReportPeriodTests (5 tests: last month's edges, presets
  recognised, the Dashboard's menu unchanged, Monthly labels only for one
  month, dated file names). Not looked at on screen: that needs signing in
  to the live database.

2026-11-30 — Remove a device from Planning → Devices (web commit below,
iOS/Mac commit below). Owner: "remove devices in the devices viewer."
- Web: a bin button at the end of every device row (44×44). It asks in
  the row first ("Remove this device from the list? The routes it
  recorded are kept…", Never mind / Remove). App: swipe left on the row
  (phone, iPad) or right-click (Mac), then the same question in an alert.
  Both optimistic: the row goes at once and comes back in its place if
  the server refuses.
- What "remove" means — my call, the request did not say: only the
  device's row in `tracked_devices` is deleted. Its recorded route
  (`location_points`) is NOT deleted, because routes were decided as kept
  forever (2026-11-27), and deleting them cannot be undone. A device whose
  app is opened again reports in through log_location_points and comes
  back on the list by itself; there is no "block this device". If the
  owner wants the route deleted too, or a removed device kept off the
  list, that is a separate change.
- Admins only: DELETE /api/planning/devices?deviceId= checks the role
  (an admin through the Salesman door is refused, as for reading), and
  RLS gets an "admins remove devices" DELETE policy plus a DELETE grant to
  authenticated (RUN-ME-50). Insert/update stay revoked; anon has nothing.
  Until RUN-ME-50 is run the delete is refused (42501) and both clients
  say so and put the row back.

2026-11-30 — Device locations: all day, and in the background (RUN-ME-51).
Owner: "the location only tracks if the app is open, make it background
location detection. where the location is getting tracked. Like find my,
but we see their path. And change the timing to always instead of 5am to
12pm."
- **Why it stopped when the app was closed.** iOS paused the GPS whenever
  the device stood still (`pausesLocationUpdatesAutomatically = true`),
  and only the significant-change service could start it again. That
  service needs location set to "Always". A device on "While Using" was
  never woken, so its route ended at the first long stop after the app
  went to the back. A background relaunch also recorded nothing when the
  saved sign-in was over 7 days old, because the app waits for the server
  before it opens.
- **What changed in the app (RouteTracker.swift):**
  - "Always": iOS may still pause the GPS when the device stops (battery).
    A 150 m fence is left where it stopped, and leaving it wakes the app,
    even when it was closed, as the significant-change service does
    already. The fence usually fires sooner.
  - "While Using": the GPS is never allowed to pause, and on iOS 17+ a
    `CLBackgroundActivitySession` keeps the app running behind the lock
    screen. This costs more battery. It still stops if the app is swiped
    away or iOS ends it. Nothing in iOS gets around that without "Always".
  - The last signed-in user id is kept (UserDefaults), so a background
    relaunch carries on recording. Points are stamped with the session's
    user by the database anyway. Sign-out clears it, called explicitly
    from handleSignedOut.
  - The permission text (Info.plist) now says: all day while signed in,
    seen by an admin under Planning → Devices. It used to say working
    hours and salesmen only, which stopped being true on 2026-11-27.
- **All day** = `location_tracking_hours()` → 0, 24 (RUN-ME-51; RUN-ME-46
  and 48 changed to match, so a re-run does not bring back 5 am). The
  app's fallback is 0, 24 too. Still only while somebody is signed in.
  Storage roughly doubles over the 5 am to midnight estimate only for
  devices that actually move at night.
- **Which devices need "Always":** each batch and check-in now sends the
  permission (`always`, `when_in_use`, `denied`, `restricted`,
  `not_determined`, plus `+reduced` when Precise Location is off, which
  drops every point at the 200 m accuracy limit). It is stored as
  `tracked_devices.location_access` and shown on Planning → Devices, web
  and app, as one warning line under the device saying what to change in
  Settings on that device. This is the one addition beyond the request: without
  it an admin cannot tell why a device's route has holes. Older builds
  send nothing and the last value is kept. Until RUN-ME-51 is run, both
  clients read the list without the column.
- "App last open" became "Last heard from": background batches update
  last_seen_at too, so the old label was no longer true.
- Not done: the iPads' cellular question (2026-11-27) is still open. iOS
  always shows its location indicator while this records in the
  background. That is by design (rule 10) and cannot be hidden.

## 2026-11-30 — Past invoices with their articles (RUN-ME-52)

2026-11-30 — Old invoices go in as delivered orders paid in full; invoices
already in the app only get their lines — Owner: the ones still being
collected are already in the app, "link those through the invoice number.
The rest would be the orders that are paid. So mark them as paid." Each
paid one gets one confirmed payment + payment_orders link for its total,
dated the invoice date, so balances and aging are unchanged. An in-app
invoice is matched on number plus customer, subtotal within AED 1, or date
within 3 days; its totals are left as they are even when the sheet's lines
add up differently.

2026-11-30 — Old articles are added inactive, stock 0 (owner's choice) —
From the master sheet where present (price NEW PRICE else BILLING PRICE,
cost LANDING COST); otherwise from the invoice with price = last billed and
cost 0, and those lines' unit_cost set to null so GP is not overstated.
Existing articles are not changed. Codes are matched ignoring hyphens and
spaces (GLT-106 = GLT106).

2026-11-30 — Source and dedupe — Invoice spreadsheets and PDFs (text read
with PDFKit). Same number and same subtotal = one invoice (PDF preferred).
Same number and customer within 7 days = a revision, one kept. Same number
on a different date = a copied sheet, kept as its own invoice. A number
already in the app, or above the live series (4720), is stored as
"<n>-OLD" so the next invoice number the app issues is not moved. Customers
are matched on a normalised name, then the folder name; unmatched ones are
added inactive as OLD-nnn. VAT is 5% of the line total. Customer old prices
are derived in SQL from these lines, never overwriting an existing price.
Proven on PGlite with the live customers, articles and orders: all parts
load, a second run adds nothing, imported invoices owe 0.

2026-11-30 — Cost of past invoices with no articles (RUN-ME-53) — 432 in-app
invoices (mostly Jan-Aug 2026) had no lines, so Reports counted their cost as
0 and COGS for 2026 was about a third of the real figure. Their cost is taken
from the cost column of INVOICES (2) in "INVOICE UPDATED 2023.xlsx" and stored
as one line per invoice (sku NOT-ON-FILE, qty 1, price = the invoice subtotal,
no article) because Reports reads COGS from lines only; no report code changed.
The file is kept off GitHub: it carries cost prices.

2026-12-10 — Row security back on for customer_prices, customer_discounts and
push_tokens (RUN-ME-55, run in the billing project by the owner the same day)
— A pg_tables check showed these three with row security OFF, the only public
tables without it (rule 3). Two had been switched off on 2026-09-05 because
they had row security and no policies, so "Use last prices" read nothing; this
time they get the policies the apps actually use. customer_prices: active
staff read, insert and update (the approval upsert runs as the signed-in
caller on web and phone), nobody deletes. customer_discounts: staff read,
manager/admin write (unused since 2026-09-21, kept readable for old phone
builds). push_tokens: own rows only (nothing uses it yet; a future sender must
use the service key on the server). Anon was already refused (RUN-ME-13);
this is the second lock and stops bare logins with no staff row. The policies
use two new helpers, billing_staff_id() / billing_staff_role() (security
definer, active users only, callable by authenticated only), not
current_app_user_id(): the first run failed with that function "does not
exist" (most likely pasted into the Falcon project's SQL editor; not
confirmed), and the file now refuses to run anywhere that is not the billing
database. Proven on PGlite (30 checks incl. wrong-database
refusal) before running. Rejected: policies of `true` for any signed-in user,
as RUN-ME-13 used — that would still let a stray Auth account rewrite prices.

## 2026-12-11 — Goods returns (GRV) show their full details, and print as a return invoice

2026-12-11 — Owner: "add details for the return invoices and returns (GRV)
similar to invoice details, salesman - customer details... everything".
- Read as: an open return (Payments → Returns, Reports → GRV — both open
  `GrvSheet`) now shows what an invoice shows, and a return prints as a
  document shaped like the tax invoice. A GRV is the app's return document
  (the credit note against the customer), so "return invoice" is taken to be
  that print, not a new kind of record.
- In the sheet (`GrvDetails`, data from `fetchGrvDetail` in
  lib/queries/grv.ts): Return — GRV no., date, status, amount credited,
  products value, note, and whether the credit is the agreed amount (VAT
  included) or valued from the products; Customer — name, code, phone,
  address, district, TRN; Salesman & approvals — the customer's salesman and
  number, who raised it and their number, who approved it; Claimed on
  collection — date, amount, receipt no., CN (only when the return was raised
  while collecting); Returned items — SKU, description, qty, value each,
  value, with totals. While the products are being edited the table is left
  out (the editor below is the list).
- The print (`app/api/grv/pdf`, `lib/pdf/grv.ts`): the invoice letterhead
  titled "RETURN INVOICE (GRV)", "Returned By" box with the customer and
  TRN, a box of Cust No / GRV No. / GRV Date / Status / Receipt No., the
  invoice's salesman row (Salesman Name, Salesman No., Raised By, Raised By
  No., Approved By, Credit Note), the products, Products value and Amount
  credited, the amount in words, note, signatures, brand strip. Opened from
  a PDF button on every Returns / Reports → GRV row and in the open return.
  Read through the caller's session, like the Excel export.
- Not split into VAT lines: a return's credit is one agreed figure VAT
  included (or the products' value for older returns), and no stored figure
  says how much of it is VAT, so none is invented.
- Phone / iPad / Mac (iOS commit a38a5ab): the same sections in the open
  return, the PDF button there and on every Returns / Reports → GRV row.
  The app downloads the web's PDF and hands it to the share sheet (as the
  Excel export does) instead of opening a tab; returned items are rows, not
  a five-column table, to fit the phone.

## 2026-12-12 — Product import with "Keep my current stock" failed

Owner: "unable to import sheet with keep my current stock" (toast: "Import
failed", nothing else).

- The toast hid the cause: a reply that was not JSON (a Vercel error page —
  body over 4.5 MB, or the function timing out) or a technical database
  message both fell back to the bare "Import failed". The billing project's
  logs were not reachable from here, so the exact cause was not seen.
- The sheet now goes to `/api/products/import` in batches of 300 rows
  (`components/ui/ImportCsvButton.tsx`). Each batch is a whole import of its
  own SKUs; counts and notes are added up into one toast. If a batch needs
  the admin's "import anyway" (no cost), the yes covers that batch and the
  rest; batches already written stay written.
- The route has `maxDuration = 60`, and anything it throws comes back as JSON.
- A failure now says why: "Import failed: <reason>", with the counts already
  written when it stopped part-way.

## 2026-12-16 — New order (app): typed articles not found; no category chips on the add row

Owner (iPad photo of a new order, "431" typed in the add row, nothing listed):
"the article not showing when typed. also remove the category cards that are
in the new article line".
- Cause: the app's new-order search read `dataCache.articles` first — a copy
  (articles.json) written only when a manager imports or pastes products on
  that device — and the normal sync's list only when that copy was empty.
  Any article added since the last on-device import (e.g. on the web) could
  never be found by typing. A category chip left selected also narrowed the
  search to that category.
- Now the synced list (`sheetsManager`) comes first and the copy is only the
  fallback before the first sync, for articles AND customers, in New order and
  everywhere else with the same pattern (salesman orders, warehouse pick,
  AI scan, salesman catalogue, photo browser).
- The category chip row under the add-article field is removed; typing
  (SKU, description or category) is the way to find an article there. The
  separate article picker sheet and Products keep their chips.
- Web: unchanged — NewOrderSheet already searches the live database and has
  no chips. iPhone / iPad / Mac: one Swift change, iOS commit d704d72.

## 2026-12-17 — Manager deleting an approved invoice: "You don't have permission"

Owner: managers get "not authorized" when deleting an invoice on the website.
Deleting an approved/delivered invoice puts its stock back; the delete and
restore routes wrote `products.stock_on_hand` with the manager's own session,
which the database refuses (every other stock route already uses the server
key). Both routes now write shelf counts with `supabaseAdmin()` after their
role check. Overseas orders still go through `order_warehouse_stock_move`.
The app's OrderTrash swallows the same failed stock write silently (owed:
check whether app deletes leave stock off the shelf).

2026-12-17 — Same screen, follow-up. Owner: "once billed some more items,
the final new item can't be seen".
- The add row and its matches sit under the last line. With several lines
  they were low on the page and the keyboard covered the matches; each line
  added pushed them further down. The old scroll-into-view ran in the same
  update that opened the matches (and before the keyboard rose), so it was
  overridden.
- Now the page scrolls the table's bottom (add row, plus the matches when
  open) into view about a third of a second later — after the keyboard and
  layout settle — when the field is focused, something is typed, the + list
  opens, or a line is added. Removing a line does not move the page.
- Checked on the iPad simulator with 14 lines and a window cut to the
  keyboard's height: focusing the field brought it from off-screen to the
  bottom edge. Not checked on a signed-in device. iOS commit 4297725.
- Web: unchanged (a browser page scrolls a focused field itself).

## 2026-12-18 — Receive stock: the cost becomes the weighted average (RUN-ME-56)

Owner: "when a product of cost 100aed is there, and then new stock has arrived
for 120aed. then which method will be used to calculate the cost?" — then
"make it automatic average" and "Add Receive stock". Before this, an article
had one cost that changed only when somebody typed it; GRN rows reached the
database from outside both apps and moved neither stock nor cost.
- New database function `receive_stock(product, qty, unit_cost, grn_date)`,
  managers/admins only, one transaction with the product row locked: cost =
  (on shelf × cost + qty × unit cost) ÷ (on shelf + qty), to 2 decimals;
  stock goes up by qty; a `purchases` row is written (landing_cost = unit
  cost, total_cost = qty × unit cost), so VAC shows it.
- Shelf at 0, negative or uncounted, or no cost yet: the cost is the unit
  cost. Not for a combo (its stock and cost come from its parts). UAE stock
  only. Shared shelves and combos follow through the RUN-ME-18/43 triggers.
- Sales already made keep the cost they were sold at (RUN-ME-36 snapshot).
- Web: "Receive stock" in the product editor (components/products/
  ReceiveStock.tsx, POST /api/products/receive), with the new stock and cost
  shown before confirming. iPhone/Mac: the same in AddArticleSheet
  (ReceiveStock.swift). Proven on PGlite: 10 @ 100 + 10 @ 120 → 20 @ 110.
- Rejected: a trigger on every purchases insert — nothing says whether the
  stock count was raised before or after, so the average could be wrong.
- Until RUN-ME-56 is run, the button answers "run RUN-ME-56".

## 2026-12-21 — Photo order (app): lines lost or moved after going back to the photos

Owner: "can you check if this is happening for orders that were taken in the
photo orders page and then switched?" (after the New order fixes of 16–17 Dec).
- The hidden add row: same screen, so the 17 Dec scroll already covers it
  (iPad simulator, 14-line photo order: field y 1298 → 878 on focus).
- Found on the way: the order's camera button, then Proceed, rebuilt the order
  from the ticked photos. A line whose product was not in the grid's product
  map was dropped with no message, and so was a line with its quantity
  cleared; the rest were re-sorted by SKU, so the last item added was no
  longer last.
- Now the lines keep their order and price, newly ticked products go at the
  end, and only a product unticked in the grid is removed. A line the grid
  cannot show stays on the order.
- The grid's product map and three warehouse-pick lookups still read the old
  import copy first (missed on 16 Dec); they read the synced list first now.
- iPhone / iPad / Mac, iOS commit 3286cc3. Not checked on a signed-in device.

## 2026-12-23 — Products import: VAC and stock arrival date were not updating

Owner: "The VAC, the dates on the imported documents are not being updated".
Read as the Products sheet's VAC and Stock Arrival Date columns.
- The import read each cell as Excel displays it. A real Excel date displays
  as US "11/15/26", which the day-first reader refused without a word, and
  5 Nov ("11/5/26") was saved as 11 May. A CSV's "2026-11-05" went the same way.
- "1,234.50" and "AED 14.50" were not numbers to it: VAC was skipped, and
  Price, Cost and Stock were written as 0.
- Now a real date cell gives its date and a number cell its value
  (lib/sheetValues.ts, lib/spreadsheet.ts, so every web import). CSV text stays
  as typed, day first. Codes with leading zeros keep them.
- A cell that cannot be read keeps the value held, and the toast names it.
- The Products export had the VAC, VAC China, Stock Arrival Date and Stock
  Holding Days headings but left them blank. It now writes what was entered or
  imported; blank still means worked out from purchases, because writing the
  worked-out figure would pin it on the next upload.
- Expenses import: same dates (day first) and amounts ("5,000" was saved as 0).
- Dates already saved wrong are not repaired: nothing marks which they are.
  Importing the sheet again corrects them.
- `npm run test:sheets`. Not checked on a signed-in session.

## 2026-12-23 — Brand name on products (RUN-ME-57)

Owner: "Add an option for brand name for the products".
- New column `products.brand` (text, optional), readable by all staff, also
  added to `products_safe`, which the app reads. Free text with the brands
  already in use offered, exactly as Category works; no separate brands table.
- Web and iPhone/iPad/Mac: a Brand name box under Category in the product
  editor and detail sheet, a Brand column in Adjust view, shown beside the
  category on tiles, found by the product search, and a Brand column in the
  products import, sample sheet and export, and in the backup. A blank cell
  in an import keeps the brand already held.
- Not on invoices or other PDFs, and not a filter or a report grouping: not
  asked for.
- Until RUN-ME-57 is run both apps work as before; a brand typed then is not
  stored and the save says so.
- Fixed on the way (app): editing a cell in the Articles data grid saved the
  product with a blank category and cleared its VAC / arrival / holding
  figures, because the grid left them out of what it wrote. They are kept now.

2026-12-23 — Follow-up. Owner: "place it beside the category option". Category
and Brand name share one row in the product editor and detail sheet, web and
app. Their hints are shorter ("Pick or type") so they fit half a phone's width.

## 2026-12-25 — GRN dates, first in first out, and the Extra section (RUN-ME-58)

Owner: "a product has 60pcs [received on january], same product has new stock
incoming on december, what happens. FIFO + how is this multiple GRN recorded?
Both the dates should be shown and fixed to the equations".
- Every arrival is its own GRN (a `purchases` row: date, quantity, cost).
  Oldest stock is taken as sold first, so what is left is the newest GRNs.
- What is left of each GRN is worked out from the stock count, never stored
  (lib/grn.ts; app: GrnBatches.swift). A sale, return or corrected count moves
  it by itself — Rejected: a per-batch quantity on each GRN, which every sale,
  edit, return and stock count in two apps would have to keep right.
- Stock arrival days = average age by pieces left: (30 × 349 + 40 × 20) ÷ 70
  = 161. Before, the typed date won outright, else the latest GRN. The product
  editor and detail sheet list each GRN and show the sum.
- The typed "Stock arrival date" is now called GRN date. It dates the stock no
  GRN covers (the 60 already there). Receiving stock never changes it. A GRN
  from outside the apps dated on or before it is not counted; one entered in
  the apps always is (`purchases.received_at` tells them apart).
- Cost stays the weighted average of 18 Dec; only quantities and dates are
  first in, first out. Confirmed by the owner the same day: "Keep the average"
  — Rejected: FIFO cost (January pieces at 100, December ones at 120).
- An import with "add to stock" is now a GRN too (`receive_stock_many`): the
  sheet's GRN Date and Cost belong to the arriving stock, the old stock keeps
  its date, the cost averages. Before, the sheet's date and cost replaced both.
  "Keep" and "replace" are unchanged. One arrival per shared shelf, as before.
- Extra (closed by default): supplier, COO, RMB cost, ctn qty, CBM, weight, HS
  code. One set per product, not per GRN (owner). RMB cost IS the old VAC
  (China), renamed and moved; no second column (owner). CBM and weight are
  taken as per carton — an assumption, said on the labels.
- Managers and admins only, like cost: no SELECT grant on `products`, blank for
  staff in `products_safe`.
- COO: RUN-ME-58 fills UAE where the description has "cleanser", China
  elsewhere, and lists what it marked UAE. New products start as China.
- In the import, sample and Excel/CSV export. Old headings (VAC China, Stock
  Arrival Date / Days) are still read. Not columns in Adjust view, and a
  recorded GRN cannot be edited or deleted: not asked for.
- Both apps work before RUN-ME-58 is run: Extra details are then not stored and
  the save says so.
- Checked: SQL on PGlite, `npm run test:grn`, the import route on made-up rows,
  the web screens on made-up data, app tests on iPhone and a Mac build. Not
  checked on a signed-in session.

## 2026-12-25 — Product details filled from the stock workbook (RUN-ME-58-WITH-product-details)

Owner: "i want you to include the other/extra details of this product to the
sql, compared with the SKU", with the stock workbook of 09.05.2026 and the
app's product export.

- One file to run: RUN-ME-58 unchanged, then the details. Local only and
  gitignored: supplier names and RMB costs, and the repository is public.
- Matched on SKU against the export: every SKU in the sheet is in the app (five
  differ only in capitals). Not filled: products the sheet does not list.
- Fills supplier, COO, RMB cost, ctn qty, CBM, weight, HS code and GRN date
  only where the app has nothing. Stock, cost and price are not touched.
- 0 in the sheet means blank. A SKU listed twice takes its first row.
- Left out as errors: 37 GRN dates later than the sheet itself, and the CBM and
  weight of TTS5020. One ctn qty typed as "]" is taken from the older tab.
- Supplier labels are kept as written, also where the year looks dragged down.
- Checked on PGlite with the full export: every value, nothing overwritten, a
  second run changes nothing. Not run on the live database.
- Brand names added to the same file (owner, same day: "Add brand names"), from
  the sheet's second BRAND NAME column, all in capitals so one brand is not
  listed twice. Only where the app has no brand; four products whose brand read
  "yes" (the Active value, typed one column over) are corrected. GENERIC and
  GENERAL are kept as written. Running it after the first version adds only the
  brands — checked on PGlite.

## 2026-12-25 — "Stock in other countries" hidden from products

The overseas warehouses section is no longer shown when a product is opened,
nor the overseas count in the products list (its totals are not read either),
on the web and in the iPhone/Mac app — Owner: "remove the multiple warehouse
section from the products (don't delete it, just keep it hidden - might need
it later)", then "hide the overseas count in the products list too". To
bring both back, set `SHOW_COUNTRY_STOCK` to true in
components/products/CountryStock.tsx and `CountryStockSection.isShown` to true
in the app's Billing/CountryStock.swift. The figures, the API and the
database are untouched, and so is "Stock from" on orders — Rejected: deleting the code; hiding overseas
stock on orders too (not asked for, and existing overseas orders need it).

## 2026-12-25 — E-commerce tab: Amazon and noon (RUN-ME-59)

Owner: "make an E-commerce Tab. Products go to amazon/noon seller and FBA …
the products billed here are removed from the stock. Sales are not added until
the end of the month or whenever the manager does it … Two main: Amazon and
noon (use their brand theme for creating the whole page) and then a sub
category for each."

- A line is billed first (the stock leaves), sold later (it goes on an invoice
  at what the marketplace paid). Until then it is in no sales figure. Nothing
  has a price when it is billed: "the prices received changes almost every
  order".
- Adding sales makes one normal numbered invoice to Amazon or noon, from the
  lines whose amount is known (owner). So Sales, Dashboard, Reports and GP
  count it with no change to them, and it shows as owed until a payment is
  logged — Rejected: a separate sales figure every report would have to add.
- The amount received is before VAT; VAT is added on top (owner): 119.00
  received is 119.00 of sales and 5.95 VAT.
- The amount is for the whole line, not per piece: that is what a statement
  gives. A line whose amount does not divide evenly is split on the invoice so
  its total is exact to the fil.
- Cost is taken when the line is billed, so GP is against the cost of the piece
  that left, not the month-end one.
- Fewer sold than billed: type the pieces sold. The rest stays waiting. Pieces
  that came back go on the shelf with "Put back in stock".
- Undo moves the invoice to the Trash and its lines wait again; no stock moves,
  as none moved when it was made. Deleting or un-approving that invoice in
  Orders does put stock back, as for any order; those lines then read "Stock
  returned" rather than being billed twice.
- One Import reads all three sheets. A row with a Line No (the month's export)
  brings back an amount; any other row bills a product. All or nothing: one bad
  row and nothing is imported. Rows that look billed already are asked about.
- The samples use articles that do not exist, so uploading one unedited cannot
  take stock.
- Invoice date: the month's last day, or today while the month is running.
- Managers and admins only, in the database as well as on the page: the table
  takes no direct writes from anyone, and nobody else can read it.
- noon's own-warehouse tab is called FBN, noon's name for what Amazon calls
  FBA (our reading; the owner wrote "FBA").
- Brand theme: colours only, as tokens under `[data-marketplace]`; the names
  are set as text. No logo is copied. In the Mac app the page wears the colours
  and the sidebar keeps the app's; on the web the menu changes too.
- Amazon and noon must be in Customers to be invoiced; not created here.
- Checked: the SQL on PGlite (51 checks), `npm run test:ecommerce`,
  `test:tenancy`, a production build, the web screens on made-up data in both
  themes and on a phone width, app tests and builds. Not checked on a signed-in
  session.
