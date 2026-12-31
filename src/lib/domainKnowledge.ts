/** Offline reference shelf. Links are references, not live searches or financial advice. */
export const SPECIALIST_NAME = "PriscillA";
export const SPECIALIST_KIND = "finance" as const;
export interface KnowledgeCard { section: string; topic: string; tags: string; text: string; source: string }
export const KNOWLEDGE_REVIEWED = "2026-12-31";
export const DOMAIN_CARDS: KnowledgeCard[] = [
  {
    "topic": "Compare the total delivered cost",
    "tags": "bargain cheap deal coupon discount shipping tax fees return compare total price",
    "text": "Add the item price, shipping, tax, fees and the cost of returning it before you call something a bargain. A low sticker price with paid shipping or a restocking fee is often not the cheapest choice. Check the exact model, size and condition.",
    "source": "https://consumer.ftc.gov/articles/online-shopping",
    "section": "bargains"
  },
  {
    "topic": "Unit price and package size",
    "tags": "unit price per ounce pound count bulk size compare grocery cost",
    "text": "Divide the total price by the number of ounces, pounds, count or uses. Bigger packages are not always cheaper per unit, and a coupon can change the answer. Compare the same quality and quantity.",
    "source": "https://www.consumerfinance.gov/consumer-tools/",
    "section": "bargains"
  },
  {
    "topic": "Used goods and marketplace checks",
    "tags": "used secondhand resale marketplace seller condition warranty receipt scam",
    "text": "On resale marketplaces, check the seller's history, ask for clear photos of the actual item and serial number, use a payment method with buyer protection, and avoid off-platform payment requests. Meet in a safe public place for local sales.",
    "source": "https://consumer.ftc.gov/articles/how-avoid-scam",
    "section": "bargains"
  },
  {
    "topic": "Realistic money-making plans",
    "tags": "money making income side job service sell earn profit effort time risk",
    "text": "A realistic income plan names the customer, the work, the cost, the time and the risk. Start with skills and assets you already have. Test small before spending money. Income is not the same as profit: subtract materials, fees, shipping, taxes and your time.",
    "source": "https://www.irs.gov/businesses/small-businesses-self-employed",
    "section": "income"
  },
  {
    "topic": "The math of growing $1 into $100",
    "tags": "dollar hundred grow double flip resale profit margin compound math",
    "text": "Growing $1 into $100 needs either repeated small gains or higher-value work. Simple math: doubling $1 seven times reaches $128 ($1, $2, $4, $8, $16, $32, $64, $128) before fees, taxes and losses. Flipping at a 20% margin needs about 26 profitable turns. No method is guaranteed. Treat fast-rich promises as a warning sign and never borrow money you cannot repay.",
    "source": "https://www.consumerfinance.gov/consumer-tools/",
    "section": "income"
  },
  {
    "topic": "Pricing your own work",
    "tags": "price pricing hourly rate quote cost materials labor value profit",
    "text": "Start with your real cost (materials, tools, fees, taxes) and add a margin for your time and risk. Check what comparable sellers charge. It is fine to start lower to win early reviews, but do not price below cost on purpose without a clear reason.",
    "source": "https://www.sba.gov/business-guide",
    "section": "income"
  },
  {
    "topic": "Investing basics",
    "tags": "invest investing stock bond fund diversification risk horizon savings",
    "text": "Investing puts money at risk for a possible future return. Diversified funds hold many assets, which reduces single-company risk but not market risk. Match the risk to your time horizon and to money you can afford to lose. Keep emergency savings separate and pay high-interest debt first.",
    "source": "https://www.investor.gov/introduction-investing",
    "section": "investing"
  },
  {
    "topic": "Fees, taxes and inflation",
    "tags": "fees expense ratio tax inflation return compound real return",
    "text": "Fees, taxes and inflation reduce what you keep. A fund's expense ratio is an annual cost taken from the fund. Compare the total cost, not only past returns. Past performance does not predict future results.",
    "source": "https://www.investor.gov/introduction-investing/investing-basics",
    "section": "investing"
  },
  {
    "topic": "Investment fraud warning signs",
    "tags": "scam fraud guaranteed returns crypto pressure wire gift card investment",
    "text": "Warning signs include promised high returns with little or no risk, pressure to act fast, payment by gift card, wire or crypto, and unregistered sellers. Check registration and disciplinary history with your securities regulator before you send money. PriscillA never guarantees an investment result.",
    "source": "https://www.investor.gov/protect-your-investments/fraud",
    "section": "investing"
  },
  {
    "topic": "Bank card approval rule",
    "tags": "bank card debit credit purchase approval permission manage subscription",
    "text": "PriscillA prepares a card action proposal and waits. Nothing is bought, renewed, canceled or paid until the owner taps Approve. PriscillA has no bank connection and never moves money. The owner completes the action in the bank's or merchant's own app.",
    "source": "https://www.consumerfinance.gov/consumer-tools/credit-cards/",
    "section": "banking"
  },
  {
    "topic": "Never share card secrets",
    "tags": "pin otp password one-time code card number cvv stolen fraud",
    "text": "Never share a card PIN, bank password or one-time verification code with anyone who contacts you, even if they claim to be from your bank. Banks do not ask for codes. If a card or code is exposed, contact the bank by the number on the back of the card.",
    "source": "https://consumer.ftc.gov/articles/how-avoid-scam",
    "section": "banking"
  },
  {
    "topic": "Disputes, chargebacks and fraud",
    "tags": "dispute chargeback unauthorized charge refund fraud report bank",
    "text": "Report unauthorized charges to the card issuer or bank quickly. Keep receipts and messages, and send a written dispute if asked. Dispute rules and time limits differ by card type and issuer; check your bank's current terms.",
    "source": "https://www.consumerfinance.gov/consumer-tools/credit-cards/",
    "section": "banking"
  },
  {
    "topic": "APR, credit and debt",
    "tags": "apr interest credit report score minimum payment debt loan",
    "text": "APR is the yearly cost of credit, including interest and some fees. Minimum payments stretch debt over a long time. Review your credit report for errors at AnnualCreditReport.com. A loan or balance transfer can help only after you compare total cost and the payments.",
    "source": "https://www.consumerfinance.gov/consumer-tools/credit-reports-and-scores/",
    "section": "banking"
  },
  {
    "topic": "Google Play publishing checklist",
    "tags": "google play publish app game developer account console store listing",
    "text": "To start on Google Play: create a Play Console developer account, pay the one-time registration fee shown in Play Console, complete app content and data-safety forms, provide a privacy policy, target the required Android API level, and meet testing and review requirements. New personal developer accounts must run a closed test before production. Check the current rules in Play Console because they change.",
    "source": "https://play.google.com/console/about/",
    "section": "publishing"
  },
  {
    "topic": "Pricing apps and games",
    "tags": "price pricing app game free paid in-app purchase subscription monetization ad",
    "text": "Pick a simple model first: paid download, free with ads, in-app purchases or subscription. Each has trade-offs in reviews, refunds and support. Test a price only after you know your goal and your store's fee. Never copy another app's art, name or assets.",
    "source": "https://support.google.com/googleplay/android-developer/",
    "section": "publishing"
  },
  {
    "topic": "Sales, refunds and support",
    "tags": "sales marketing refund support review update customer website",
    "text": "Clear screenshots, honest descriptions and quick support reduce refunds and bad reviews. Publish a privacy policy and a contact method. Keep promises small and test purchases, links and downloads before a launch. Store refund rules and fees can change; check current policy pages.",
    "source": "https://support.google.com/googleplay/android-developer/",
    "section": "publishing"
  }
];
export function relevantDomainKnowledge(question: string, count=3): string {
  const tokens = [...new Set((question.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []))];
  const ranked = DOMAIN_CARDS.map(card => {
    const haystack = (card.topic + " " + card.tags).toLowerCase();
    return {card, score: tokens.filter(token => haystack.includes(token)).length};
  }).filter(item => item.score>0).sort((a,b)=>b.score-a.score).slice(0,count);
  return ranked.length ? "\nOffline specialist notes (check up-to-date official guidance before action):\n" +
    ranked.map(({card}) => card.topic + ": " + card.text + " Reference: " + card.source).join("\n") : "";
}
/** Gross profit margin as a percent. NaN for invalid input. */
export function profitMargin(revenue: number, cost: number): number {
  if (!Number.isFinite(revenue) || !Number.isFinite(cost) || revenue <= 0 || cost < 0) return NaN;
  return ((revenue - cost) / revenue) * 100;
}
/** Units needed to cover fixed costs, rounded up. NaN for invalid input or a non-positive margin per unit. */
export function breakEvenUnits(fixedCost: number, pricePerUnit: number, variableCostPerUnit: number): number {
  if (![fixedCost, pricePerUnit, variableCostPerUnit].every(Number.isFinite)) return NaN;
  if (fixedCost < 0 || pricePerUnit <= 0 || variableCostPerUnit < 0) return NaN;
  const margin = pricePerUnit - variableCostPerUnit;
  if (margin <= 0) return NaN;
  return Math.ceil(fixedCost / margin);
}
/** Monthly amount needed to reach a savings target. NaN for invalid input. */
export function savingsMonthly(target: number, current: number, months: number): number {
  if (![target, current, months].every(Number.isFinite) || target < 0 || current < 0 || months <= 0) return NaN;
  if (current >= target) return 0;
  return (target - current) / months;
}
/** Price for one unit. NaN for invalid input. */
export function unitPrice(totalPrice: number, quantity: number): number {
  if (!Number.isFinite(totalPrice) || !Number.isFinite(quantity) || totalPrice < 0 || quantity <= 0) return NaN;
  return totalPrice / quantity;
}
/** Simple annual-compounding estimate. Not a promise or a prediction. NaN for invalid input. */
export function futureValue(principal: number, annualRatePercent: number, years: number): number {
  if (![principal, annualRatePercent, years].every(Number.isFinite) || principal < 0 || years < 0 || annualRatePercent <= -100) return NaN;
  return principal * Math.pow(1 + annualRatePercent / 100, years);
}

export type CardActionStatus = "pending" | "approved" | "declined";
export type CardActionProposal = {
  id: string;
  merchant: string;
  amount: number;
  cardNickname: string;
  purpose: string;
  status: CardActionStatus;
  createdAt: number;
};
export type CardActionInput = { merchant: string; amount: number; cardNickname: string; purpose?: string; now?: number };
/** A card action always starts pending. It cannot run until the owner approves it. */
export function createCardActionProposal(input: CardActionInput): CardActionProposal {
  const merchant = String(input?.merchant ?? "").trim();
  const cardNickname = String(input?.cardNickname ?? "").trim();
  const amount = Number(input?.amount);
  if (!merchant) throw new Error("Enter the merchant or bill name.");
  if (!cardNickname) throw new Error("Enter a card nickname. Do not enter full card numbers or security codes.");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter a positive amount.");
  const now = Number.isFinite(input?.now) ? Number(input.now) : Date.now();
  const random = Math.random().toString(36).slice(2, 10);
  return {
    id: "card-" + now + "-" + random,
    merchant,
    amount: Math.round(amount * 100) / 100,
    cardNickname,
    purpose: String(input?.purpose ?? "").trim(),
    status: "pending",
    createdAt: now,
  };
}
/** Records the owner's explicit decision. */
export function decideCardAction(proposal: CardActionProposal, approved: boolean): CardActionProposal {
  return { ...proposal, status: approved ? "approved" : "declined" };
}
/** True only after explicit owner approval. Pending and declined actions are never executable. */
export function canExecuteCardAction(proposal: CardActionProposal | null | undefined): boolean {
  return Boolean(proposal && proposal.status === "approved");
}
