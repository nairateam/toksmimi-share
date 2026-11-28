import type { Metadata, Viewport } from "next";
import { RegisterServiceWorker } from "@/components/register-sw";
import "./globals.css";

export const metadata: Metadata = {
  title: "Toksmimi Products",
  description: "Turn product photos from WhatsApp into draft listings on Toksmimi Foods.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Toksmimi", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#1F5B3A", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB">
      <body className="font-sans antialiased">
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
