import { redirect } from "next/navigation";
import { getAppUser } from "@/lib/auth";
import EcommerceView from "@/components/ecommerce/EcommerceView";
import { dubaiToday, isChannel, isMarketplace, isMonthKey } from "@/lib/ecommerce";

export const dynamic = "force-dynamic";

// Managers only (owner, 2026-12-25). The address holds the marketplace, tab
// and month, so a refresh stays where it was.
export default async function EcommercePage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const user = await getAppUser();
  if (!user) return null;
  if (user.role !== "manager" && user.role !== "admin") redirect("/dashboard");
  const { marketplace, channel, month } = searchParams;
  return (
    <EcommerceView
      user={user}
      start={{
        marketplace: isMarketplace(marketplace) ? marketplace : "amazon",
        channel: isChannel(channel) ? channel : "seller",
        month: isMonthKey(month) ? month : dubaiToday().slice(0, 7),
      }}
    />
  );
}
