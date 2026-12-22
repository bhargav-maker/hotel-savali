import { useI18n } from '../../lib/i18n';

export function VegEmblem({ title }: { title?: string }) {
  return <span className="veg-emblem" title={title ?? '100% Pure Veg'} aria-label="Pure Veg" />;
}

export function PureVegPill() {
  const { t } = useI18n();
  return (
    <span className="pill pill-veg">
      <VegEmblem title={t.pureVegBadge} />
      <span>{t.pureVegBadge}</span>
    </span>
  );
}
