import "./globals.css";
import { Toaster } from "sonner";

export const metadata = {
  title: { default: "CostIQ", template: "%s · CostIQ" },
  description: "Cost intelligence and spend control for finance teams.",
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#0f172a" };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        {children}
        <Toaster richColors position="top-right" closeButton />
      </body>
    </html>
  );
}
