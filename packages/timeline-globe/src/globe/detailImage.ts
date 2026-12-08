// The sharper image of just the visible area, shown once the user has zoomed in.
import type { ImageryLayer } from "@cesium/engine";
import type { Viewer } from "@cesium/widgets";
import type { MutableRefObject } from "react";
import type { CesiumApi } from "../lib/cesium";
import { loadFrame } from "../lib/frameCache";
import type { Palette } from "../lib/palette";
import type { BoundingBox } from "../lib/types";
import { computeDetailArea } from "./detailArea";
import {
  NEARLY_TRANSPARENT,
  createDisplayUrl,
  waitUntilRendered,
} from "./layers";

/** Below this camera height (in meters) a sharper image is requested. */
const DETAIL_MAX_CAMERA_HEIGHT = 9e6;

/** The camera must rest this long before the sharper image is requested. */
const DETAIL_DELAY_MS = 700;

/** The props the detail image depends on. They are read when needed, so they are always the newest. */
interface DetailImageSettings {
  opacity: number;
  palette: Palette;
  legendName: string;
  /** The URL of the same frame for just an area (null: no sharper image exists). */
  buildDetailUrl: (
    boundingBox: BoundingBox,
    width: number,
    height: number
  ) => string | null;
}

interface DetailImageOptions {
  cesium: CesiumApi;
  viewer: Viewer;
  /** The layer that shows the whole-globe frame. It is hidden while the detail image is on top. */
  frameLayerRef: MutableRefObject<ImageryLayer | null>;
  /** The layer that shows the detail image, when there is one. */
  detailLayerRef: MutableRefObject<ImageryLayer | null>;
  getSettings: () => DetailImageSettings;
}

/**
 * Loads a sharper image of the visible area once the camera has stopped, and
 * shows it over the whole-globe frame. It is removed again when the camera
 * moves.
 */
export function createDetailImageLoader(options: DetailImageOptions) {
  const { cesium, viewer, frameLayerRef, detailLayerRef, getSettings } =
    options;

  let delayTimer: ReturnType<typeof setTimeout> | undefined;

  // Changes whenever a request is cancelled, so that late answers are ignored.
  let latestRequestId = 0;

  /** Removes the detail image and cancels a request that is still waiting. */
  const clearDetailImage = () => {
    latestRequestId++;
    clearTimeout(delayTimer);
    if (viewer.isDestroyed()) {
      return;
    }

    if (detailLayerRef.current) {
      viewer.imageryLayers.remove(detailLayerRef.current);
      detailLayerRef.current = null;
    }
    if (frameLayerRef.current) {
      frameLayerRef.current.alpha = getSettings().opacity;
    }
    viewer.scene.requestRender();
  };

  /** Requests and shows the sharper image. Does nothing when it is not needed. */
  const showDetailImage = async (requestId: number) => {
    const isZoomedOut =
      viewer.camera.positionCartographic.height > DETAIL_MAX_CAMERA_HEIGHT;
    if (viewer.isDestroyed() || isZoomedOut) {
      return;
    }

    const detailArea = computeDetailArea(viewer.camera.computeViewRectangle());
    if (!detailArea) {
      return;
    }
    const settings = getSettings();
    const detailUrl = settings.buildDetailUrl(
      detailArea.boundingBox,
      detailArea.width,
      detailArea.height
    );
    if (!detailUrl) {
      return;
    }

    try {
      const frame = await loadFrame(detailUrl);
      const displayUrl = await createDisplayUrl(
        frame,
        settings.palette,
        settings.legendName
      );
      const provider = await cesium.SingleTileImageryProvider.fromUrl(
        displayUrl,
        { rectangle: cesium.Rectangle.fromDegrees(...detailArea.boundingBox) }
      );
      if (displayUrl !== frame.objectUrl) {
        URL.revokeObjectURL(displayUrl);
      }
      if (requestId !== latestRequestId || viewer.isDestroyed()) {
        return; // the camera moved again
      }

      // Same as for a new frame: add the layer, wait until it is drawn, then switch.
      const detailLayer = viewer.imageryLayers.addImageryProvider(provider);
      detailLayer.alpha = NEARLY_TRANSPARENT;
      await waitUntilRendered(viewer);
      if (requestId !== latestRequestId || viewer.isDestroyed()) {
        viewer.imageryLayers.remove(detailLayer);
        return;
      }

      detailLayer.alpha = getSettings().opacity;
      if (frameLayerRef.current) {
        frameLayerRef.current.alpha = NEARLY_TRANSPARENT;
      }
      detailLayerRef.current = detailLayer;
      viewer.scene.requestRender();
    } catch {
      // No detail image for this area: the coarse image stays.
    }
  };

  /** Requests the sharper image once the camera has stopped moving. */
  const scheduleDetailImage = () => {
    clearDetailImage();
    const requestId = latestRequestId;
    delayTimer = setTimeout(() => showDetailImage(requestId), DETAIL_DELAY_MS);
  };

  return { scheduleDetailImage, clearDetailImage };
}
