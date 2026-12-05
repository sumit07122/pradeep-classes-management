export interface PortalFeeInstruction {
  hasDue: boolean;
  headline: string;
  instructionText: string;
}

export function buildPortalFeeInstructions(params: {
  totalDue: number;
  instituteName: string;
  institutePhone?: string | null;
}): PortalFeeInstruction {
  const safeDue = Math.max(0, Number.isFinite(params.totalDue) ? params.totalDue : 0);
  const contact = params.institutePhone?.trim() || "+91 81261 80408";

  if (safeDue <= 0) {
    return {
      hasDue: false,
      headline: "All dues cleared — no pending balance",
      instructionText: `Your fee account with ${params.instituteName} is up to date. You can download any past receipt below.`,
    };
  }

  return {
    hasDue: true,
    headline: `Pending Balance: ₹${safeDue.toLocaleString("en-IN")}`,
    instructionText: `Pay via Cash, Bank Transfer, or UPI at the ${params.instituteName} front desk, or contact ${contact} with your Admission ID to confirm UPI payment and generate your official receipt.`,
  };
}
