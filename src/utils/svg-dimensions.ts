export function getSvgDimensions(svgCode: string) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgCode, 'image/svg+xml');
  const svg = doc.documentElement;

  const parseValue = (value: string | null) => {
    if (!value || !/^\d+(?:\.\d+)?(?:px)?$/.test(value.trim())) return Number.NaN;
    return Number.parseFloat(value);
  };

  let width = parseValue(svg.getAttribute('width'));
  let height = parseValue(svg.getAttribute('height'));

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    const viewBox = svg.getAttribute('viewBox');
    if (viewBox) {
      const parts = viewBox
        .split(/[\s,]+/)
        .map((part) => Number.parseFloat(part))
        .filter((part) => Number.isFinite(part));

      if (parts.length === 4) {
        width = parts[2];
        height = parts[3];
      }
    }
  }

  return {
    width: Number.isFinite(width) && width > 0 ? Math.max(1, Math.round(width)) : 1200,
    height: Number.isFinite(height) && height > 0 ? Math.max(1, Math.round(height)) : 800,
  };
}
