// The production SVGs contain a self-contained transparent PNG. Using the image
// directly makes the artwork texture identical to the icon, without SVG decoding.
export function equipmentArtwork(icon, references = {}) {
  const markup = references[icon?.reference] || icon?.svg;
  return markup?.match(/data:image\/png;base64,[A-Za-z0-9+/=]+/)?.[0] || null;
}

// Side and top-down views use the actual geometry for accurate depth and orientation.
export function showsIllustratedEquipment(style, view) {
  return style === 'artwork' && (view === 'audience' || view === 'angle');
}

export function artworkDimensions(bounds, aspect, item) {
  const height = Math.max(bounds.max.y - bounds.min.y, 0.1);
  const footprint = Math.max(item.width, item.depth, 0.1);
  // Keep the illustration in proportion and avoid expanding its visual footprint
  // beyond the item being represented, even for unusually resized equipment.
  const width = Math.min(Math.max(height * aspect, footprint * 0.9), footprint * 1.35);
  return { width, height: width / aspect, base: bounds.min.y };
}
