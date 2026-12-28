import { Icon } from '../../assets/ikons/MapIcons';

export default function IconButton({
  icon,
  tooltip,
  tooltipId,
  disabled = false,
  onClick,
  scale = 0.8,
  color = 'var(--color-text)',
  className = '',
  alignEnd = false,
  ariaLabel,
}) {
  const hasTooltip = Boolean(tooltip && tooltipId);
  const btnClasses = [
    'btn-icon',
    !hasTooltip && alignEnd ? 'layout-end' : '',
    className,
  ].filter(Boolean).join(' ');

  const button = (
    <button
      type="button"
      className={btnClasses}
      disabled={disabled}
      aria-label={ariaLabel ?? tooltip}
      onClick={onClick}
    >
      <Icon name={icon} scale={scale} color={color} />
    </button>
  );

  if (!hasTooltip) return button;

  return (
    <span
      className={alignEnd ? 'icon-btn-wrap layout-end' : 'icon-btn-wrap'}
      data-tooltip-id={tooltipId}
      data-tooltip-content={tooltip}
    >
      {button}
    </span>
  );
}
