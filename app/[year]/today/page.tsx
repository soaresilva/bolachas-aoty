import type { Metadata } from "next";
import { YearPage, yearMetadata } from "@/components/YearPage";

export async function generateMetadata({ params }: PageProps<"/[year]/today">): Promise<Metadata> {
  return yearMetadata(params, "today");
}

export default function Page({ params }: PageProps<"/[year]/today">) {
  return <YearPage params={params} view="today" />;
}
