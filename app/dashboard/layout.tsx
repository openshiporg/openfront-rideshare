import type { Metadata } from "next";
import { connection } from "next/server";
import { ThemeProvider } from "next-themes";
import { getFleetBrand } from "@/features/dashboard/lib/fleetBrand";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// The staff side is titled with the fleet's own name, as the rider app is.
export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const brand = await getFleetBrand();
  const name = brand?.name || "Rideshare";
  return { title: `${name} · Fleet staff`, description: `Dispatch, drivers and payments for ${name}.`, robots: { index: false, follow: false } };
}

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
      <Toaster />
    </ThemeProvider>
  );
}
