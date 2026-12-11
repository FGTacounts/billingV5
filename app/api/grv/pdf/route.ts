import { NextRequest, NextResponse } from "next/server";
import { getAppUser } from "@/lib/auth";
import { supabaseCaller } from "@/lib/supabase/server";
import { fetchGrvDetail } from "@/lib/queries/grv";
import { buildGrvPdf } from "@/lib/pdf/grv";
import { t } from "@/lib/i18n";

export const runtime = "nodejs";

// One goods return as a return invoice PDF (lib/pdf/grv.ts). Read through the
// caller's own session, so it prints only a return that person can already
// open in Payments → Returns or Reports → GRV.
export async function GET(req: NextRequest) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: t("common.unauthorized") }, { status: 401 });

  const grvId = req.nextUrl.searchParams.get("grvId");
  if (!grvId) return NextResponse.json({ error: t("grvExcel.notFound") }, { status: 400 });

  const grv = await fetchGrvDetail(supabaseCaller(), grvId);
  if (!grv) return NextResponse.json({ error: t("grvExcel.notFound") }, { status: 404 });

  const bytes = await buildGrvPdf(grv);
  const fileName = `${grv.label} ${grv.customer.name}`.replace(/[^\w .-]+/g, "").trim() || "GRV";
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${fileName}.pdf"`,
    },
  });
}
