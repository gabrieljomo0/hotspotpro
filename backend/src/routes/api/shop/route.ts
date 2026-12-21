import { NextResponse } from "next/server";
import { publicShop } from "@/server/shop";

// Public: GET the Shop's items for sale (only when the super admin has the Shop switched on).
export async function GET() {
  return NextResponse.json(publicShop());
}
