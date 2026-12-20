import { Link } from 'react-router-dom';
import Icon from './Icon';

const Brand = ({ compact = false }: { compact?: boolean }) => (
  <Link to="/dashboard" className="flex items-center gap-2.5 focus:outline-none">
    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
      <Icon name="egg" className="h-5 w-5" strokeWidth={2} />
    </span>
    {!compact && (
      <span className="leading-tight">
        <span className="block text-base font-bold tracking-tight text-slate-900 dark:text-white">
          EggTrack
        </span>
        <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-600 dark:text-emerald-400">
          Poultry Ops
        </span>
      </span>
    )}
  </Link>
);

export default Brand;
