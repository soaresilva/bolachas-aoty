import { shareCard, size } from "@/components/ShareCard";

export { size };
export const contentType = "image/png";
export const alt = "Favorite albums of the year as seen today, by Bolachas";

export default function Image({ params }: { params: Promise<{ year: string }> }) {
  return shareCard(params, "today");
}
