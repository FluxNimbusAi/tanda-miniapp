import TryOpenGraphImage from "@/app/(protected)/try/opengraph-image";

export const runtime = "nodejs";

export function GET() {
  return TryOpenGraphImage();
}
