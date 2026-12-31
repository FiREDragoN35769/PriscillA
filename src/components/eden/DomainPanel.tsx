import { useEffect, useState } from "react";
import {
  DOMAIN_CARDS, SPECIALIST_NAME, breakEvenUnits, canExecuteCardAction, createCardActionProposal,
  decideCardAction, futureValue, profitMargin, savingsMonthly, unitPrice,
  type CardActionProposal,
} from "@/lib/domainKnowledge";

const CARD_STORE_KEY = "priscilla-card-actions-v1";
const FINANCE_SECTIONS = ["bargains", "income", "investing", "banking", "publishing"];

function loadProposals(): CardActionProposal[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CARD_STORE_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter((item): item is CardActionProposal => Boolean(item && typeof item.id === "string" && typeof item.merchant === "string" && Number.isFinite(item.amount) && typeof item.cardNickname === "string" && (item.status === "pending" || item.status === "approved" || item.status === "declined")));
  } catch { return []; }
}

/** Offline finance calculators and an approval-gated card action list; nothing reaches a bank. */
export function DomainPanel({ section = "all" }: { section?: string }) {
  const showFinance = section === "all" || FINANCE_SECTIONS.includes(section);
  const [revenue, setRevenue] = useState("100");
  const [cost, setCost] = useState("60");
  const [fixedCost, setFixedCost] = useState("500");
  const [pricePerUnit, setPricePerUnit] = useState("20");
  const [variableCost, setVariableCost] = useState("8");
  const [target, setTarget] = useState("1000");
  const [current, setCurrent] = useState("100");
  const [months, setMonths] = useState("12");
  const [totalPrice, setTotalPrice] = useState("12");
  const [quantity, setQuantity] = useState("24");
  const [principal, setPrincipal] = useState("100");
  const [rate, setRate] = useState("7");
  const [years, setYears] = useState("10");
  const [proposals, setProposals] = useState<CardActionProposal[]>(loadProposals);
  const [merchant, setMerchant] = useState("");
  const [amount, setAmount] = useState("");
  const [cardNickname, setCardNickname] = useState("");
  const [purpose, setPurpose] = useState("");
  const [cardNote, setCardNote] = useState("");

  useEffect(() => {
    try { localStorage.setItem(CARD_STORE_KEY, JSON.stringify(proposals.slice(-50))); } catch { /* storage unavailable */ }
  }, [proposals]);

  const num = (value: string) => Number(value);
  const margin = profitMargin(num(revenue), num(cost));
  const units = breakEvenUnits(num(fixedCost), num(pricePerUnit), num(variableCost));
  const monthly = savingsMonthly(num(target), num(current), num(months));
  const perUnit = unitPrice(num(totalPrice), num(quantity));
  const compounded = futureValue(num(principal), num(rate), num(years));

  const fields = (items: { label: string; value: string; change: (value: string) => void }[]) =>
    <div className="mt-2 grid grid-cols-2 gap-2">
      {items.map(field => <label key={field.label} className="min-w-0 text-xs">{field.label}
        <input type="number" step="any" value={field.value} onChange={e => field.change(e.target.value)}
          className="mt-1 w-full rounded border border-amber-700 bg-zinc-950 p-2 text-amber-100" />
      </label>)}
    </div>;

  const shown = (value: number, suffix: string, digits = 2) =>
    Number.isFinite(value) ? value.toFixed(digits) + suffix : "Invalid input";

  const addProposal = () => {
    try {
      const proposal = createCardActionProposal({ merchant, amount: num(amount), cardNickname, purpose });
      setProposals(previous => [...previous, proposal]);
      setMerchant(""); setAmount(""); setCardNickname(""); setPurpose("");
      setCardNote("Saved as pending. Nothing was sent. Tap Approve only if you want to mark it approved.");
    } catch (error) {
      setCardNote(error instanceof Error ? error.message : String(error));
    }
  };
  const decide = (id: string, approved: boolean) => {
    setProposals(previous => previous.map(item => item.id === id ? decideCardAction(item, approved) : item));
    setCardNote(approved ? "Marked approved locally. Nothing was sent to a bank or merchant. Complete it yourself in your bank's app." : "Marked declined. Nothing was sent.");
  };
  const executeLocal = (proposal: CardActionProposal) => {
    if (!canExecuteCardAction(proposal)) return;
    setCardNote("Approved locally only. " + proposal.cardNickname + " was not charged. PriscillA has no bank connection and sent nothing.");
  };

  return <section aria-label={SPECIALIST_NAME + " finance tools"} className="space-y-3 p-3 text-sm text-amber-100">
    <h2 className="text-lg font-semibold text-amber-300">{SPECIALIST_NAME} Finance Tools</h2>
    {showFinance && <>
      <p className="text-xs text-amber-200">Bargain checks, pricing math, savings goals and an approval list for card actions. These are local estimates. No result is guaranteed and nothing is bought, sold or transferred.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded border border-amber-800 bg-black/70 p-3">
          <strong className="text-amber-200">Profit margin</strong>
          {fields([
            { label: "Revenue ($)", value: revenue, change: setRevenue },
            { label: "Cost ($)", value: cost, change: setCost },
          ])}
          <p role="status" className="mt-3 font-semibold text-amber-300">{shown(margin, "%", 1)}</p>
          <p className="mt-1 text-xs text-amber-200">Profit divided by revenue. Subtract fees, shipping and taxes from the real number.</p>
        </div>
        <div className="rounded border border-amber-800 bg-black/70 p-3">
          <strong className="text-amber-200">Break-even units</strong>
          {fields([
            { label: "Fixed cost ($)", value: fixedCost, change: setFixedCost },
            { label: "Price per unit ($)", value: pricePerUnit, change: setPricePerUnit },
            { label: "Cost per unit ($)", value: variableCost, change: setVariableCost },
          ])}
          <p role="status" className="mt-3 font-semibold text-amber-300">{shown(units, " units", 0)}</p>
          <p className="mt-1 text-xs text-amber-200">Units to cover fixed costs, rounded up. Invalid when price is not above unit cost.</p>
        </div>
        <div className="rounded border border-amber-800 bg-black/70 p-3">
          <strong className="text-amber-200">Savings goal</strong>
          {fields([
            { label: "Target ($)", value: target, change: setTarget },
            { label: "Saved so far ($)", value: current, change: setCurrent },
            { label: "Months", value: months, change: setMonths },
          ])}
          <p role="status" className="mt-3 font-semibold text-amber-300">{shown(monthly, " / month")}</p>
          <p className="mt-1 text-xs text-amber-200">Simple set-aside amount before interest or interest charges.</p>
        </div>
        <div className="rounded border border-amber-800 bg-black/70 p-3">
          <strong className="text-amber-200">Unit price</strong>
          {fields([
            { label: "Total price ($)", value: totalPrice, change: setTotalPrice },
            { label: "Quantity (oz, count, uses)", value: quantity, change: setQuantity },
          ])}
          <p role="status" className="mt-3 font-semibold text-amber-300">{shown(perUnit, " each")}</p>
          <p className="mt-1 text-xs text-amber-200">Use the delivered total, including shipping and tax, for a fair comparison.</p>
        </div>
        <div className="rounded border border-amber-800 bg-black/70 p-3 sm:col-span-2">
          <strong className="text-amber-200">Compound growth estimate</strong>
          {fields([
            { label: "Starting amount ($)", value: principal, change: setPrincipal },
            { label: "Annual rate (%)", value: rate, change: setRate },
            { label: "Years", value: years, change: setYears },
          ])}
          <p role="status" className="mt-3 font-semibold text-amber-300">{shown(compounded, "", 2) === "Invalid input" ? "Invalid input" : "$" + compounded.toFixed(2)}</p>
          <p className="mt-1 text-xs text-amber-200">Annual compounding estimate only. Real returns vary and can be negative. This is not a promise or a prediction.</p>
        </div>
      </div>

      <div className="rounded border border-amber-800 bg-black/70 p-3">
        <strong className="text-amber-200">Card actions waiting for your approval</strong>
        <p className="mt-1 text-xs text-amber-200">Nothing is sent to any bank, card or payment service. PriscillA has no bank connection. Add a nickname only. Never enter a full card number, PIN or security code. An action stays pending until you tap Approve.</p>
        <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
          <label className="min-w-0">Merchant or bill
            <input value={merchant} onChange={e => setMerchant(e.target.value)} placeholder="Example: power bill"
              className="mt-1 w-full rounded border border-amber-700 bg-zinc-950 p-2 text-amber-100" />
          </label>
          <label className="min-w-0">Amount ($)
            <input type="number" step="0.01" min="0" value={amount} onChange={e => setAmount(e.target.value)}
              className="mt-1 w-full rounded border border-amber-700 bg-zinc-950 p-2 text-amber-100" />
          </label>
          <label className="min-w-0">Card nickname
            <input value={cardNickname} onChange={e => setCardNickname(e.target.value)} placeholder="Example: blue debit"
              className="mt-1 w-full rounded border border-amber-700 bg-zinc-950 p-2 text-amber-100" />
          </label>
          <label className="min-w-0">Purpose
            <input value={purpose} onChange={e => setPurpose(e.target.value)} placeholder="Optional note"
              className="mt-1 w-full rounded border border-amber-700 bg-zinc-950 p-2 text-amber-100" />
          </label>
        </div>
        <button type="button" onClick={addProposal} className="mt-2 rounded border border-amber-500 px-3 py-2 text-xs">Add pending proposal</button>
        {cardNote && <p role="status" className="mt-2 rounded border border-amber-800 p-2 text-xs text-amber-300">{cardNote}</p>}
        <div className="mt-3 space-y-2">
          {proposals.length === 0 && <p className="text-xs text-amber-300">No card actions yet.</p>}
          {proposals.map(proposal => <div key={proposal.id} className="rounded border border-amber-900 bg-zinc-950/70 p-2 text-xs">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold text-amber-200">{proposal.merchant}</span>
              <span>${proposal.amount.toFixed(2)} · {proposal.cardNickname}</span>
            </div>
            {proposal.purpose && <p className="mt-1 text-amber-300">{proposal.purpose}</p>}
            <p className="mt-1">Status: <b>{proposal.status}</b></p>
            <div className="mt-1 flex flex-wrap gap-2">
              {proposal.status === "pending" && <>
                <button type="button" onClick={() => decide(proposal.id, true)} className="rounded border border-amber-400 px-2 py-1">Approve</button>
                <button type="button" onClick={() => decide(proposal.id, false)} className="rounded border border-amber-700 px-2 py-1">Decline</button>
              </>}
              <button type="button" disabled={!canExecuteCardAction(proposal)} onClick={() => executeLocal(proposal)}
                className="rounded border border-amber-600 px-2 py-1 disabled:opacity-40">Execute (local only)</button>
            </div>
          </div>)}
        </div>
      </div>
    </>}
    <h3 className="font-semibold text-amber-300">Offline reference shelf</h3>
    <div className="grid gap-2">
      {DOMAIN_CARDS.filter(card => section === "all" || section === card.section).map(card => <details key={card.topic} className="rounded border border-amber-900 bg-black/70 p-2">
        <summary className="cursor-pointer font-medium text-amber-100">{card.topic}</summary>
        <p className="mt-2 text-xs leading-relaxed">{card.text}</p>
        <a className="mt-2 block break-all text-xs text-teal-300 underline" href={card.source} target="_blank" rel="noopener noreferrer">Official reference (opens online)</a>
      </details>)}
    </div>
    <p className="text-xs text-amber-400">Notes and estimates are local planning aids, not live prices, approvals, inspections, investment advice or bank controls. Verify official and current terms before acting. PriscillA is not a licensed financial, tax or legal adviser.</p>
  </section>;
}
