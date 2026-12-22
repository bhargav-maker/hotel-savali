import { Languages } from 'lucide-react';
import { useI18n } from '../../lib/i18n';

export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const { lang, toggleLang, t } = useI18n();
  return (
    <button
      type="button"
      onClick={toggleLang}
      className="btn btn-secondary btn-sm"
      aria-label={lang === 'mr' ? 'Switch language to English' : 'मराठी भाषा निवडा'}
      title={lang === 'mr' ? 'Switch to English' : 'मराठीत पहा'}
    >
      <Languages size={16} aria-hidden="true" />
      <span>{compact ? (lang === 'mr' ? 'EN' : 'मराठी') : t.langSwitchLabel}</span>
    </button>
  );
}
