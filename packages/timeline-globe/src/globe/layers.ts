// Helpers for putting a frame on the globe as an imagery layer.
import type { Viewer } from "@cesium/widgets";
import type { LoadedFrame } from "../lib/frameCache";
import { loadLegend } from "../lib/legend";
import { recolorImage, type Palette } from "../lib/palette";

/**
 * Opacity of a layer that is loading, or hidden behind the detail image.
 * Not 0: Cesium does not draw layers at opacity 0, so they would never load.
 */
export const NEARLY_TRANSPARENT = 0.01;

/** A new layer is on screen once this many frames have been drawn... */
const REQUIRED_RENDERED_FRAMES = 3;
/** ...but a layer that never finishes loading must not block forever. */
const GIVE_UP_AFTER_FRAMES = 40;

/**
 * The image URL to show for a frame: the original, or a repainted copy when
 * the user picked a palette. A repainted copy is a new object URL.
 */
export async function createDisplayUrl(
  frame: LoadedFrame,
  palette: Palette,
  legendName: string
): Promise<string> {
  if (palette.id === "original") {
    return frame.objectUrl;
  }

  const [legend, image] = await Promise.all([
    loadLegend(legendName),
    createImageBitmap(frame.blob, { premultiplyAlpha: "none" }),
  ]);
  const repainted = await recolorImage(image, legend, palette);
  image.close();
  return URL.createObjectURL(repainted);
}

/**
 * Resolves when a new layer is really on screen, which takes a few rendered
 * frames. Waiting for them lets the old layer be removed without a flash.
 */
export function waitUntilRendered(viewer: Viewer): Promise<void> {
  return new Promise((resolve) => {
    let renderedFrames = 0;

    const stopListening = viewer.scene.postRender.addEventListener(() => {
      viewer.scene.requestRender();
      renderedFrames++;

      const isDrawn =
        renderedFrames >= REQUIRED_RENDERED_FRAMES &&
        viewer.scene.globe.tilesLoaded;
      if (isDrawn || renderedFrames > GIVE_UP_AFTER_FRAMES) {
        stopListening();
        resolve();
      }
    });
    viewer.scene.requestRender();
  });
}
