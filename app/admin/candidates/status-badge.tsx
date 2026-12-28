import { Badge } from "@/components/admin/badge";
import { SIGNIN_FLAG_LABELS, type SigninFlag } from "@/lib/candidates/signins";

// Blocked wins over expired; no expiry date counts as active.
export function CandidateStatusBadge({ isBlocked, isExpired }: { isBlocked: boolean; isExpired: boolean }) {
  if (isBlocked) return <Badge tone="danger">Blocked</Badge>;
  if (isExpired) return <Badge tone="warning">Expired</Badge>;
  return <Badge tone="success">Active</Badge>;
}

// Amber the first times; red once flagged again after several warnings.
export function SigninFlagBadge({ flag }: { flag: SigninFlag }) {
  if (!flag) return null;
  return <Badge tone={flag === "again" ? "danger" : "warning"}>{SIGNIN_FLAG_LABELS[flag]}</Badge>;
}
