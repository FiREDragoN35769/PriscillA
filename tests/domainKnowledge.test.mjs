import test from 'node:test';
import assert from 'node:assert/strict';
import {
  breakEvenUnits, canExecuteCardAction, createCardActionProposal, decideCardAction,
  futureValue, profitMargin, relevantDomainKnowledge, savingsMonthly, unitPrice,
  DOMAIN_CARDS, SPECIALIST_NAME,
} from '../src/lib/domainKnowledge.ts';

test('bargain and pricing math uses expected units', () => {
  assert.equal(profitMargin(100, 60), 40);
  assert.equal(profitMargin(0, 60), NaN);
  assert.equal(profitMargin(100, -1), NaN);
  assert.equal(breakEvenUnits(500, 20, 8), 42);
  assert.equal(breakEvenUnits(0, 20, 8), 0);
  assert.equal(breakEvenUnits(500, 8, 8), NaN);
  assert.equal(breakEvenUnits(-5, 20, 8), NaN);
  assert.equal(savingsMonthly(1000, 100, 12), 75);
  assert.equal(savingsMonthly(1000, 1200, 12), 0);
  assert.equal(savingsMonthly(1000, 100, 0), NaN);
  assert.equal(unitPrice(12, 24), 0.5);
  assert.equal(unitPrice(12, 0), NaN);
  assert.equal(unitPrice(-1, 2), NaN);
  assert.ok(Math.abs(futureValue(100, 10, 2) - 121) < 1e-9);
  assert.equal(futureValue(100, 10, -1), NaN);
});

test('card actions wait for explicit owner approval and never execute while pending or declined', () => {
  assert.equal(SPECIALIST_NAME, 'PriscillA');
  const pending = createCardActionProposal({ merchant: 'Power bill', amount: 84.5, cardNickname: 'blue debit', purpose: 'monthly bill', now: 1000 });
  assert.equal(pending.status, 'pending');
  assert.equal(pending.amount, 84.5);
  assert.equal(canExecuteCardAction(pending), false);
  const approved = decideCardAction(pending, true);
  assert.equal(approved.status, 'approved');
  assert.equal(canExecuteCardAction(approved), true);
  const declined = decideCardAction(pending, false);
  assert.equal(declined.status, 'declined');
  assert.equal(canExecuteCardAction(declined), false);
  assert.equal(canExecuteCardAction(null), false);
  assert.throws(() => createCardActionProposal({ merchant: '', amount: 5, cardNickname: 'blue' }), /merchant/i);
  assert.throws(() => createCardActionProposal({ merchant: 'Shop', amount: 0, cardNickname: 'blue' }), /positive amount/i);
  assert.throws(() => createCardActionProposal({ merchant: 'Shop', amount: 5, cardNickname: '' }), /card nickname/i);
  assert.equal(pending.status, 'pending', 'creating a decision must not mutate the pending proposal');
});

test('specialist references return matched, source-labelled cards across all duties', () => {
  assert.ok(DOMAIN_CARDS.length >= 10);
  for (const section of ['bargains', 'income', 'investing', 'banking', 'publishing']) {
    assert.ok(DOMAIN_CARDS.some(card => card.section === section), 'missing section ' + section);
  }
  assert.match(relevantDomainKnowledge('google play publish app'), /https:\/\//);
  assert.match(relevantDomainKnowledge('bargain coupon shipping'), /https:\/\//);
  assert.ok(DOMAIN_CARDS.some(card => /no method is guaranteed|never guarantees|not a promise/i.test(card.text)), 'cards should state limits');
  assert.equal(relevantDomainKnowledge('xyzyzyzznomatch'), '');
  assert.ok(DOMAIN_CARDS.every(card => card.source.startsWith('https://')));
});
