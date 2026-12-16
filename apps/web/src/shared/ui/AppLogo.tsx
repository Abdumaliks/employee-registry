import { COLOR_PRIMARY } from './theme-tokens.ts';

/** Знак приложения: карточка сотрудника. Векторный, без внешних файлов. */
export function AppLogo({ size = 32 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: size / 4,
        background: COLOR_PRIMARY,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flex: 'none',
      }}
    >
      <svg
        width={size * 0.56}
        height={size * 0.56}
        viewBox="0 0 24 24"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
      >
        <rect x="5" y="3" width="14" height="18" rx="2" />
        <circle cx="12" cy="10" r="3" />
        <path d="M8 17c1-2 2.5-3 4-3s3 1 4 3" />
      </svg>
    </span>
  );
}
