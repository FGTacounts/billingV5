"use client";

import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import Sheet from "@/components/ui/Sheet";
import Button from "@/components/ui/Button";
import PageFooterActions from "@/components/ui/PageFooterActions";
import { friendlyError } from "@/lib/errors";
import { t } from "@/lib/i18n";
import type { ShortShelf } from "@/lib/ecommerce";
import { importSheet, sheetUrl, SheetRefused, wasAsked, type Page } from "@/lib/queries/ecommerce";
import { parseSpreadsheetFile } from "@/lib/spreadsheet";
import { toast } from "@/lib/toast";
import { ShortNotice } from "./BillSheet";

interface Answers {
  repeats?: "skip" | "bill";
  allowShort?: boolean;
}
type Rows = Record<string, string>[];

const ACTION = "flex items-center gap-1.5 min-h-[44px] text-caption font-semibold text-secondary hover:text-accent disabled:opacity-50";

// Import, the month's export and the two samples. One Import reads all three
// sheets: a row with a Line No brings back an amount, any other row bills.
export default function SheetFiles({
  page,
  month,
  name,
  onImported,
}: {
  page: Page;
  month: string;
  name: string;
  onImported: (month?: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<{ message: string; list: string[] } | null>(null);
  // The server asked something: the same rows go again with the answer.
  const [short, setShort] = useState<{ rows: Rows; answers: Answers; list: ShortShelf[] } | null>(null);
  const [repeats, setRepeats] = useState<{ rows: Rows; repeats: number; of: number } | null>(null);

  async function send(rows: Rows, answers: Answers) {
    setBusy(true);
    setShort(null);
    setRepeats(null);
    try {
      const r = await importSheet(page, rows, answers);
      if (wasAsked(r)) {
        if ("short" in r) setShort({ rows, answers, list: r.short });
        else setRepeats({ rows, repeats: r.repeats, of: r.rows });
        return;
      }
      const said = [
        r.billed + r.received > 0
          ? t("ecommerce.imported", { billed: r.billed, received: r.received })
          : t("ecommerce.importNothing"),
      ];
      if (r.skipped > 0) said.push(t("ecommerce.importSkipped", { count: r.skipped }));
      if (r.closed > 0) said.push(t("ecommerce.importClosed", { count: r.closed }));
      toast.success(said.join(" "));
      onImported(r.month ?? undefined);
    } catch (e) {
      if (e instanceof SheetRefused) setProblems({ message: e.message, list: e.problems });
      else toast.error(friendlyError(e, t("ui.importFailed")));
    } finally {
      setBusy(false);
    }
  }

  async function pick(file: File) {
    setBusy(true);
    try {
      const rows = await parseSpreadsheetFile(file);
      if (rows.length === 0) toast.error(t("ui.noRowsInFile"));
      else await send(rows, {});
    } catch (e) {
      toast.error(friendlyError(e, t("ui.importFailed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageFooterActions note={t("ecommerce.filesNote")}>
        <input
          ref={input}
          type="file"
          aria-hidden
          tabIndex={-1}
          accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) pick(file);
          }}
        />
        <button onClick={() => input.current?.click()} disabled={busy} className={ACTION}>
          <Upload size={14} /> {busy ? t("ecommerce.importing") : t("ecommerce.import")}
        </button>
        <a href={sheetUrl("month", page, month)} className={ACTION}>
          <Download size={14} /> {t("ecommerce.export")}
        </a>
        <a href={sheetUrl("daily", page, month)} className={ACTION}>
          <Download size={14} /> {t("ecommerce.sampleDaily")}
        </a>
        <a href={sheetUrl("orders", page, month)} className={ACTION}>
          <Download size={14} /> {t("ecommerce.sampleOrders")}
        </a>
      </PageFooterActions>

      {problems && (
        <Sheet
          open
          onClose={() => setProblems(null)}
          title={t("ecommerce.importRefusedTitle")}
          footer={<Button onClick={() => setProblems(null)}>{t("common.close")}</Button>}
        >
          <p className="text-subhead text-secondary">{problems.message}</p>
          <ul role="alert" className="mt-3 space-y-1.5">
            {problems.list.map((p) => (
              <li key={p} className="text-subhead tabular-nums">
                {p}
              </li>
            ))}
          </ul>
        </Sheet>
      )}

      {repeats && (
        <Sheet
          open
          onClose={() => setRepeats(null)}
          title={t("ecommerce.repeatsTitle")}
          footer={
            <>
              <Button onClick={() => send(repeats.rows, { repeats: "bill" })}>{t("ecommerce.repeatsBill")}</Button>
              <Button tier="primary" className="mp-cta" onClick={() => send(repeats.rows, { repeats: "skip" })}>
                {t("ecommerce.repeatsSkip")}
              </Button>
            </>
          }
        >
          <p className="text-subhead text-secondary tabular-nums">
            {t("ecommerce.repeatsBody", { repeats: repeats.repeats, rows: repeats.of })}
          </p>
        </Sheet>
      )}

      {short && (
        <Sheet
          open
          onClose={() => setShort(null)}
          title={t("ecommerce.billTitle", { page: name })}
          footer={
            <>
              <Button tier="plain" onClick={() => setShort(null)}>
                {t("common.cancel")}
              </Button>
              <Button
                tier="primary"
                className="mp-cta"
                onClick={() => send(short.rows, { ...short.answers, allowShort: true })}
              >
                {t("ecommerce.billAnyway")}
              </Button>
            </>
          }
        >
          <ShortNotice short={short.list} />
        </Sheet>
      )}
    </>
  );
}
