import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  Check,
  CircleUserRound,
  ClipboardList,
  Dumbbell,
  GraduationCap,
  Heart,
  House,
  Image,
  LayoutGrid,
  LogOut,
  Mail,
  Menu,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Shirt,
  ShoppingCart,
  Sofa,
  Sparkles,
  Star,
  ToyBrick,
  User,
  Headphones,
  X,
} from 'lucide-react'

/*
 * Every icon in the app goes through this map, named after the Figma icon layers
 * ("24 / basic / heart" -> heart). The Figma SVGs could not be exported (see README), so these
 * are Lucide stand-ins of the same shape. To use the originals, turn the exported SVGs into
 * components with SVGR and point the entries at them (README, "Swapping in the Figma icons").
 */
const ICONS = {
  'arrow-left': ArrowLeft,
  'arrow-right': ArrowRight,
  bell: Bell,
  cart: ShoppingCart,
  check: Check,
  clipboard: ClipboardList,
  close: X,
  heart: Heart,
  home: House,
  image: Image,
  items: LayoutGrid,
  logout: LogOut,
  mail: Mail,
  menu: Menu,
  minus: Minus,
  plus: Plus,
  profile: CircleUserRound,
  search: Search,
  shield: ShieldCheck,
  star: Star,
  user: User,
  // Category tiles
  electronics: Headphones,
  fashion: Shirt,
  'home-living': Sofa,
  beauty: Sparkles,
  sports: Dumbbell,
  'toys-kids': ToyBrick,
  school: GraduationCap,
  books: BookOpen,
}

/**
 * <Icon name="cart" size={24} />. Decorative by default (hidden from screen readers);
 * pass `label` when the icon is the only content of a control.
 */
export function Icon({ name, size = 24, strokeWidth = 1.75, label, className, fill = 'none' }) {
  const Glyph = ICONS[name]
  if (!Glyph) throw new Error(`Unknown icon "${name}"`)
  return (
    <Glyph
      size={size}
      width={size}
      height={size}
      strokeWidth={strokeWidth}
      fill={fill}
      className={className}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      focusable="false"
    />
  )
}
