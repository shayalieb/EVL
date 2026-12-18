// Real-world footprints for icons that are far smaller than the default icon size (a DI box is about 8 inches
// across). Returned in the scene's own units so a plot in metres or inches gets the same physical size.
const PER_FOOT = { ft: 1, m: 0.3048, in: 12 };

export function defaultRealSize(icon, unit = 'ft') {
  const size = icon?.defaultSizeFt;
  if (!size) return {};
  const factor = PER_FOOT[unit] ?? 1;
  return { realWidth: Math.round(size.w * factor * 1000) / 1000, realDepth: Math.round(size.d * factor * 1000) / 1000 };
}
