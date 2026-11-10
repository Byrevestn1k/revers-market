// Shared by the admin panel and contextual controls on public pages.
export const actionRegistry: Record<string, { permission: string; actions: Record<string, string> }> = {
  users: { permission: 'users.restrict', actions: { restrict: 'Тимчасово заблокувати', unrestrict: 'Розблокувати' } },
  products: { permission: 'products.moderate', actions: { hide: 'Приховати', restore: 'Відновити' } },
  requests: { permission: 'requests.moderate', actions: { hide: 'Приховати', restore: 'Відновити' } },
  moderation: { permission: 'moderation.decide', actions: { under_review: 'Взяти на розгляд', resolved: 'Завершити розгляд', dismissed: 'Відхилити скаргу', open: 'Повернути до черги' } },
};
export const reasonLabels: Record<string,string> = { policy_violation: 'Порушення правил', spam: 'Спам', fraud_risk: 'Ризик шахрайства', review_completed: 'Перевірку завершено', mistake_corrected: 'Виправлення помилкового рішення', insufficient_evidence: 'Недостатньо доказів' };
