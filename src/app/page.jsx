import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { Button } from "@/components/ui/button";
import { Search, Receipt, PiggyBank, Building2, ShieldCheck, FileSpreadsheet } from "lucide-react";

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/orgs");
  const features = [
    { icon: FileSpreadsheet, t: "One view of spend", d: "Import transactions, suppliers, subscriptions and budgets. Original currency and amount are kept next to the converted value." },
    { icon: Search, t: "Evidence-based findings", d: "Duplicate payments, unused licences, price increases and invoice mismatches, each with the records that support it." },
    { icon: PiggyBank, t: "Savings you can verify", d: "Estimated savings stay estimates until finance verifies them against real spend." },
    { icon: Receipt, t: "Procurement and expenses", d: "Purchase orders, three-way invoice matching, expense claims with receipts and approval rules." },
    { icon: Building2, t: "Department accountability", d: "Budgets, alerts and cost reports per department and project, with data scoped to each manager." },
    { icon: ShieldCheck, t: "Secure by design", d: "Strict organization isolation, granular roles, two-factor sign-in and an append-only, hash-chained audit trail." },
  ];
  return (
    <div className="min-h-screen bg-background">
      <header className="bg-navy text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <div className="flex items-center gap-2 font-semibold"><span className="grid size-8 place-items-center rounded-lg bg-champagne text-navy">C</span> CostIQ</div>
          <div className="flex gap-2">
            <Button variant="ghost" className="text-white hover:bg-white/10 hover:text-white" asChild><Link href="/login">Sign in</Link></Button>
            <Button asChild><Link href="/register">Get started</Link></Button>
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-6 pb-16 pt-10">
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">Find where company money leaks, and prove what you saved.</h1>
          <p className="mt-4 max-w-2xl text-lg text-white/80">CostIQ is a cost intelligence workspace for finance, procurement and department leaders.</p>
          <div className="mt-8 flex gap-3">
            <Button size="lg" asChild><Link href="/register">Create your organization</Link></Button>
            <Button size="lg" variant="outline" className="border-champagne bg-transparent text-champagne hover:bg-white/10 hover:text-champagne" asChild><Link href="/login">Sign in</Link></Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-16">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.t} className="rounded-xl border bg-white p-5">
              <f.icon className="size-5 text-primary" />
              <h3 className="mt-3 font-semibold text-foreground">{f.t}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.d}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
