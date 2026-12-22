import { ImageResponse } from "next/og";
import { OG_SIZE, OgHome } from "@/components/OgCard";

export const alt = "Clarp: is it a larp? Check any Clanker v5 token before you buy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(<OgHome />, { ...size });
}
