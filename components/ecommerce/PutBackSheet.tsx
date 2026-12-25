"use client";

import { useState } from "react";
import Sheet from "@/components/ui/Sheet";
import Button from "@/components/ui/Button";
import { Label, TextInput } from "@/components/ui/Field";
import { friendlyError } from "@/lib/errors";
import { t } from "@/lib/i18n";
import { putBack } from "@/lib/queries/ecommerce";
import type { EcommerceLine } from "@/lib/ecommerce";
import { toast } from "@/lib/toast";

// Returned, never sold, or billed by mistake: the pieces go back on the shelf.
export default function PutBackSheet({
  line,
  onClose,
  onDone,
}: {
  line: EcommerceLine;
  onClose: () => void;
  onDone: () => void;
}) {
  const [qty, setQty] = useState(String(line.qty));
  const [busy, setBusy] = useState(false);

  async function save() {
    const n = Number(qty);
    if (!Number.isInteger(n) || n < 1 || n > line.qty) {
      return void toast.error(t("ecommerce.putBackInvalid", { max: line.qty }));
    }
    setBusy(true);
    try {
      await putBack(line.id, n);
      toast.success(t("ecommerce.putBackDone", { sku: line.sku, count: n }));
      onDone();
    } catch (e) {
      toast.error(friendlyError(e, t("ecommerce.failed")));
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("ecommerce.putBackFor", { sku: line.sku })}
      footer={
        <>
          <Button tier="plain" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button tier="primary" className="mp-cta" onClick={save} disabled={busy}>
            {busy ? t("common.saving") : t("ecommerce.putBack")}
          </Button>
        </>
      }
    >
      <p className="text-subhead text-secondary">{line.description}</p>
      <Label>{t("ecommerce.putBackQty")}</Label>
      <TextInput
        autoFocus
        inputMode="numeric"
        value={qty}
        aria-label={t("ecommerce.putBackQty")}
        onChange={(e) => setQty(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && save()}
        className="tabular-nums max-w-[160px]"
      />
    </Sheet>
  );
}
