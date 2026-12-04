/** CAT-004 Download the catalogue import template (CSV, Excel-friendly with BOM). */
import { toCsv } from "@bookdemics/core";
import { CATALOGUE_TEMPLATE_EXAMPLE, CATALOGUE_TEMPLATE_HEADERS } from "@bookdemics/db";
import { errorResponse } from "@/lib/http";
import { requireStaff } from "@/lib/authz";

export async function GET() {
  try {
    await requireStaff("catalogue");
  } catch (err) {
    return errorResponse(err);
  }
  const body = "﻿" + toCsv([[...CATALOGUE_TEMPLATE_HEADERS], [...CATALOGUE_TEMPLATE_EXAMPLE]]);
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="bookdemics-catalogue-template.csv"',
      "cache-control": "no-store",
    },
  });
}
