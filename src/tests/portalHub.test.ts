import { buildPortalFeeInstructions } from "../utils/portalHubHelpers";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

const dueInfo = buildPortalFeeInstructions({
  totalDue: 18300,
  instituteName: "Pradeep Classes",
  institutePhone: "+91 81261 80408",
});
assert(dueInfo.hasDue === true, "Positive totalDue must flag hasDue=true");
assert(dueInfo.headline.includes("18,300"), "Headline must format due amount cleanly");
assert(dueInfo.instructionText.includes("+91 81261 80408"), "Instructions must include institute contact");

const settledInfo = buildPortalFeeInstructions({
  totalDue: 0,
  instituteName: "Pradeep Classes",
});
assert(settledInfo.hasDue === false, "Zero due must flag hasDue=false");
assert(settledInfo.headline.toLowerCase().includes("cleared") || settledInfo.headline.toLowerCase().includes("no pending"), "Zero due headline must confirm cleared dues");

console.log("All Portal Hub helper tests passed");
