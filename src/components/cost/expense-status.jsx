import { Badge } from "@/components/ui/badge";

const TONES = { SUBMITTED: ["amber", "Awaiting approval"], APPROVED: ["green", "Approved"], REJECTED: ["red", "Rejected"], WITHDRAWN: ["slate", "Withdrawn"] };

export function ExpenseStatus({ status, auto }) {
  const [tone, label] = TONES[status] || ["slate", status];
  return <Badge tone={tone}>{label}{auto ? " (auto)" : ""}</Badge>;
}
