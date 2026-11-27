import {
  Briefcase, Car, CircleDollarSign, Coffee, Gamepad2, Gift, GraduationCap, HeartPulse, Home, Laptop,
  Plane, PlusCircle, Repeat, ShoppingBag, ShoppingCart, Smartphone, Tag, TrendingUp, Utensils, Wrench,
  PawPrint, Baby, Dumbbell, Shirt, Receipt, type LucideIcon,
} from 'lucide-react'

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  tag: Tag,
  briefcase: Briefcase,
  laptop: Laptop,
  'trending-up': TrendingUp,
  'plus-circle': PlusCircle,
  home: Home,
  utensils: Utensils,
  car: Car,
  'heart-pulse': HeartPulse,
  'graduation-cap': GraduationCap,
  'gamepad-2': Gamepad2,
  'shopping-bag': ShoppingBag,
  'shopping-cart': ShoppingCart,
  repeat: Repeat,
  plane: Plane,
  gift: Gift,
  coffee: Coffee,
  smartphone: Smartphone,
  wrench: Wrench,
  'paw-print': PawPrint,
  baby: Baby,
  dumbbell: Dumbbell,
  shirt: Shirt,
  receipt: Receipt,
  dollar: CircleDollarSign,
}

export function CategoryIcon({ name, className }: { name?: string | null; className?: string }) {
  const Icon = (name && CATEGORY_ICONS[name]) || Tag
  return <Icon className={className} />
}
