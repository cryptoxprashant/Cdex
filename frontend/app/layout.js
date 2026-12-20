import "./globals.css";

export const metadata = {
  title: "THE CDEX | Decentralized Exchange Intelligence",
  description: "Multi-chain token discovery, liquidity markets and on-chain project intelligence across ten networks."
};

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}