import type { Expense, Template } from './types';

export const templateExpenseId = (templateId: string) => `tpl_${templateId}`;

export interface SyncPlan {
  create: Template[];
  update: { id: string; patch: Partial<Pick<Expense, 'name' | 'amount' | 'icon' | 'order'>> }[];
  remove: string[];
}

/**
 * Bring a period's template-based expenses in line with the templates of its payout.
 * Paid or hand-edited expenses keep their name/amount (only the order follows the template), and stay in the
 * period when their template is deleted or moved to the other payout.
 * Templates the user removed from this period are not re-added.
 */
export function planTemplateSync(templates: Template[], expenses: Expense[], removedTemplateIds: string[]): SyncPlan {
  const plan: SyncPlan = { create: [], update: [], remove: [] };
  const removed = new Set(removedTemplateIds);
  const byTemplate = new Map<string, Expense>();
  for (const e of expenses) if (e.templateId) byTemplate.set(e.templateId, e);
  const templateIds = new Set(templates.map((t) => t.id));

  for (const t of templates) {
    if (removed.has(t.id)) continue;
    const e = byTemplate.get(t.id);
    if (!e) {
      plan.create.push(t);
      continue;
    }
    const frozen = e.paid || e.custom;
    const patch: SyncPlan['update'][number]['patch'] = {};
    if (e.order !== t.order) patch.order = t.order;
    if (!frozen) {
      if (e.name !== t.name) patch.name = t.name;
      if (e.amount !== t.amount) patch.amount = t.amount;
      if (e.icon !== t.icon) patch.icon = t.icon;
    }
    if (Object.keys(patch).length) plan.update.push({ id: e.id, patch });
  }

  for (const e of expenses) {
    if (e.templateId && !templateIds.has(e.templateId) && !e.paid && !e.custom) plan.remove.push(e.id);
  }
  return plan;
}
