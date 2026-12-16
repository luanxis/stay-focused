import type { LucideIcon, LucideProps } from 'lucide-react';

export interface AppIconProps extends LucideProps {
  icon: LucideIcon;
}

/**
 * Single icon standard for the app: light stroke (1.75) and color inherited
 * from context via currentColor, matching the monochromatic palette tokens.
 * Icons are decorative (every button keeps a text label).
 */
export function AppIcon({ icon: Icon, size = 18, strokeWidth = 1.75, ...props }: AppIconProps) {
  return (
    <Icon
      size={size}
      strokeWidth={strokeWidth}
      aria-hidden="true"
      focusable="false"
      {...props}
    />
  );
}
