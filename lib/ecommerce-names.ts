import { t } from "@/lib/i18n";
import { FULFILLED_NAME, MARKETPLACE_NAME, type Channel, type Marketplace } from "@/lib/ecommerce";

export function channelName(marketplace: Marketplace, channel: Channel): string {
  return channel === "seller" ? t("ecommerce.seller") : FULFILLED_NAME[marketplace];
}

/** "Amazon FBA", "noon Seller". */
export function pageName(p: { marketplace: Marketplace; channel: Channel }): string {
  return `${MARKETPLACE_NAME[p.marketplace]} ${channelName(p.marketplace, p.channel)}`;
}

/** "December 2026". */
export function monthName(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

/** "5 Dec 26" */
export function shortDate(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "2-digit" });
}
