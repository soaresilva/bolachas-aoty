import type { Metadata } from "next";
import { YearPage, yearMetadata } from "@/components/YearPage";

export async function generateMetadata({ params }: PageProps<"/[year]">): Promise<Metadata> {
  return yearMetadata(params, "then");
}

export default function Page({ params }: PageProps<"/[year]">) {
  return <YearPage params={params} view="then" />;
}
