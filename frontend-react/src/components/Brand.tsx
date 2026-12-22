import { Link } from 'react-router-dom';
import Icon from './Icon';

const Brand = ({
  compact = false,
  inheritColor = false,
}: {
  compact?: boolean;
  inheritColor?: boolean;
}) => (
  <Link to="/dashboard" className="flex items-center gap-2.5 focus:outline-none">
    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
      <Icon name="egg" className="h-5 w-5" strokeWidth={2} />
    </span>
    {!compact && (
      <span className="leading-tight">
        <span
          className={`block text-base font-bold tracking-tight ${
            inheritColor ? 'text-app-sidebar-text' : 'text-slate-900 dark:text-white'
          }`}
        >
          EggTrack
        </span>
        <span
          className={`block text-[10px] font-semibold uppercase tracking-[0.18em] ${
            inheritColor ? 'text-app-sidebar-text opacity-65' : 'text-brand-600 dark:text-brand-400'
          }`}
        >
          Poultry Ops
        </span>
      </span>
    )}
  </Link>
);

export default Brand;
