/** Size of the flag on the globe, in pixels. */
export const FLAG_WIDTH = 34;
export const FLAG_HEIGHT = 44;

/**
 * The flag as an SVG image. It is drawn at 4 times its display size, so it
 * stays sharp on high-resolution screens. The foot of the pole is at the
 * bottom center of the image.
 */
export const FLAG_ICON_URL =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="136" height="176" viewBox="0 0 34 44">' +
      // shadow on the ground
      '<ellipse cx="17" cy="42.4" rx="5.5" ry="1.6" fill="#000" opacity=".35"/>' +
      // pole
      '<rect x="15.8" y="3.5" width="2.4" height="38.5" rx="1.2" fill="#111" stroke="#fff" stroke-width="1"/>' +
      '<circle cx="17" cy="3.6" r="2.6" fill="#111" stroke="#fff" stroke-width="1"/>' +
      // cloth
      '<path d="M18.4 5.5C23.4 2.6 27 8.4 33 5.5V18C27 20.9 23.4 15.1 18.4 18Z" fill="#111" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/></svg>'
  );
