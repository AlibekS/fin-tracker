import { describe, expect, it } from 'vitest';
import { planTemplateSync } from './sync';
import type { Expense, Template } from './types';

const tpl = (id: string, amount: number, order = 0): Template => ({ id, name: id, amount, icon: 'wallet', kind: 'avans', order });
const exp = (templateId: string | null, amount: number, extra: Partial<Expense> = {}): Expense => ({
  id: templateId ? `tpl_${templateId}` : 'one',
  name: templateId ?? 'one',
  amount,
  icon: 'wallet',
  templateId,
  custom: false,
  order: 0,
  paid: false,
  paidAt: null,
  ...extra,
});

describe('planTemplateSync', () => {
  it('creates missing, updates changed, removes deleted unpaid', () => {
    const plan = planTemplateSync([tpl('a', 100), tpl('b', 200)], [exp('a', 50), exp('gone', 10), exp(null, 5)], []);
    expect(plan.create.map((t) => t.id)).toEqual(['b']);
    expect(plan.update).toEqual([{ id: 'tpl_a', patch: { amount: 100 } }]);
    expect(plan.remove).toEqual(['tpl_gone']);
  });

  it('keeps paid and custom expenses as they are', () => {
    const plan = planTemplateSync(
      [tpl('a', 100), tpl('b', 100)],
      [exp('a', 50, { paid: true }), exp('b', 70, { custom: true }), exp('gone', 1, { paid: true })],
      [],
    );
    expect(plan).toEqual({ create: [], update: [], remove: [] });
  });

  it('keeps a hand-edited expense when its template is deleted or moved to the other payout', () => {
    expect(planTemplateSync([], [exp('gone', 1, { custom: true })], []).remove).toEqual([]);
  });

  it('does not re-add templates removed from the period', () => {
    expect(planTemplateSync([tpl('a', 100)], [], ['a']).create).toEqual([]);
  });
});
