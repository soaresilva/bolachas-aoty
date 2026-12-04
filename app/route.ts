import { NextResponse } from "next/server";
import { homeYear } from "@/lib/config";
import { getPublishedYears } from "@/lib/public";

// The site root: the newest published list. A temporary redirect read per
// request, so publishing a year moves the front door at once.
export async function GET(request: Request) {
  const year = homeYear(await getPublishedYears());
  return NextResponse.redirect(new URL(`/${year}`, request.url), 307);
}
