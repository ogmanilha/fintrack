import type { CategoryType } from '@prisma/client';

export const DEFAULT_CATEGORIES: { name: string; type: CategoryType; color: string; icon: string }[] = [
  { name: 'Salário', type: 'INCOME', color: '#10b981', icon: 'briefcase' },
  { name: 'Freelance', type: 'INCOME', color: '#14b8a6', icon: 'laptop' },
  { name: 'Investimentos', type: 'INCOME', color: '#22c55e', icon: 'trending-up' },
  { name: 'Outras receitas', type: 'INCOME', color: '#84cc16', icon: 'plus-circle' },
  { name: 'Moradia', type: 'EXPENSE', color: '#6366f1', icon: 'home' },
  { name: 'Alimentação', type: 'EXPENSE', color: '#f97316', icon: 'utensils' },
  { name: 'Transporte', type: 'EXPENSE', color: '#0ea5e9', icon: 'car' },
  { name: 'Saúde', type: 'EXPENSE', color: '#ef4444', icon: 'heart-pulse' },
  { name: 'Educação', type: 'EXPENSE', color: '#8b5cf6', icon: 'graduation-cap' },
  { name: 'Lazer', type: 'EXPENSE', color: '#ec4899', icon: 'gamepad-2' },
  { name: 'Compras', type: 'EXPENSE', color: '#f59e0b', icon: 'shopping-bag' },
  { name: 'Assinaturas', type: 'EXPENSE', color: '#a855f7', icon: 'repeat' },
  { name: 'Outras despesas', type: 'EXPENSE', color: '#64748b', icon: 'tag' },
];
