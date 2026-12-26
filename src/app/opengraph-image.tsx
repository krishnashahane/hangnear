import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "hangnear: things to do around you";
export default function Image() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 90, background: "#141311", color: "#f5eee7" }}>
      <svg width="150" height="150" viewBox="0 0 48 48"><path d="M11 6v36M11 29c0-7 4-10.500 9-10.500s8.500 3.500 8.500 10V42" fill="none" stroke="#f5eee7" strokeWidth="8.500" strokeLinecap="round" /><circle cx="40" cy="13" r="5.800" fill="#ffb020" /></svg>
      <div style={{ fontSize: 110, marginTop: 20 }}>hangnear</div>
      <div style={{ fontSize: 42, color: "#c5bcb3" }}>Things to do around you in Pune, Mumbai, Bengaluru and Delhi</div>
    </div>, size);
}
