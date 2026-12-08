"use client";

import { useEffect, useRef, useState } from "react";
import type {
  Cartesian2,
  Entity,
  ImageryLayer,
  ScreenSpaceEventHandler,
} from "@cesium/engine";
import { loadFrame, type LoadedFrame } from "../lib/frameCache";
import { loadLegend, type Legend } from "../lib/legend";
import type { Palette } from "../lib/palette";
import type { BoundingBox } from "../lib/types";
import {
  normalizeLongitude,
  radiansToDegrees,
  type LatLon,
} from "./coordinates";
import { createDetailImageLoader } from "./detailImage";
import { FLAG_HEIGHT, FLAG_ICON_URL, FLAG_WIDTH } from "./flagIcon";
import { positionFlagTip } from "./flagTip";
import {
  NEARLY_TRANSPARENT,
  createDisplayUrl,
  waitUntilRendered,
} from "./layers";
import { readPixel, type PixelReading } from "./pixelReader";
import type { FlagSample, HoverReading, PointerPosition } from "./types";
import {
  MAX_CAMERA_HEIGHT,
  MIN_CAMERA_HEIGHT,
  useGlobeViewer,
} from "./useGlobeViewer";

interface GlobeViewProps {
  /** Image of the current frame, covering the whole globe. */
  frameUrl: string | null;
  /** The URL of the same frame for just the zoomed-in area (null: no sharper image exists). */
  buildDetailUrl: (
    boundingBox: BoundingBox,
    width: number,
    height: number
  ) => string | null;
  /** Name of the legend of the current layer, used to read values. */
  legendName: string;
  formatValueText: (value: number, legendUnits: string) => string;
  /** Opacity of the layer over the map. */
  opacity: number;
  palette: Palette;
  /** Tilt the globe towards the north pole. */
  tiltToNorthPole: boolean;
  onHoverChange: (reading: HoverReading | null) => void;
  /** Read values on hover or tap, and plant flags. Off: plain panning. */
  readValuesEnabled: boolean;
  /** The flagged pixel. */
  flagPosition: LatLon | null;
  /** The user clicked or tapped: plant the flag on this pixel. */
  onFlagPlaced: (pixelCenter: LatLon) => void;
  /** The flagged pixel's value, once for every new frame. */
  onFlagSample: (sample: FlagSample) => void;
  /** When this changes a new series starts, so the flagged pixel is read again. */
  seriesKey: string;
  /** Where CesiumJS is loaded from. The Cesium CDN when left out. */
  cesiumUrl?: string;
}

/** Text shown beside the flag. */
interface FlagReading {
  valueText: string;
  coordinatesText: string;
}

/** A zoom button press changes the camera height by this factor. */
const ZOOM_STEP_FACTOR = 0.6;
const ZOOM_ANIMATION_SECONDS = 0.45;

/** Camera positions of the two starting views. */
const WORLD_VIEW = { longitude: 0, latitude: 20, height: 2.4e7 };
const NORTH_POLE_VIEW = { longitude: 0, latitude: 90, height: 1.4e7 };
const STARTING_FLIGHT_SECONDS = 1.2;

/**
 * Things that are set up once the viewer exists, and used by the effects of
 * the component. Until the viewer exists they do nothing.
 */
interface GlobeActions {
  /** Requests a sharper image of the visible area once the camera has rested. */
  scheduleDetailImage: () => void;
  clearDetailImage: () => void;
  /** Resolves when a few frames have been drawn, so a new layer is really on screen. */
  waitUntilRendered: () => Promise<void>;
  /** The image URL to show: the original, or a repainted copy when a palette is chosen. */
  getDisplayUrl: (frame: LoadedFrame) => Promise<string>;
  /** Reads the hovered pixel and the flagged pixel again from the frame on screen. */
  refreshReadings: () => void;
  /** Moves the flag's value box to the flag's place on the screen. */
  positionFlagTip: () => void;
}

const NO_ACTIONS: GlobeActions = {
  scheduleDetailImage: () => {},
  clearDetailImage: () => {},
  waitUntilRendered: async () => {},
  getDisplayUrl: async (frame) => frame.objectUrl,
  refreshReadings: () => {},
  positionFlagTip: () => {},
};

/**
 * The 3D globe: shows the current frame as a layer over a base map, reads
 * values from it, and marks the flagged pixel.
 */
export default function GlobeView(props: GlobeViewProps) {
  const {
    frameUrl,
    legendName,
    opacity,
    palette,
    tiltToNorthPole,
    onHoverChange,
    readValuesEnabled,
    flagPosition,
    seriesKey,
    cesiumUrl,
  } = props;

  const containerRef = useRef<HTMLDivElement>(null);
  const flagTipRef = useRef<HTMLDivElement>(null);
  const { cesium, viewer, loadError, flyTo } = useGlobeViewer(
    containerRef,
    cesiumUrl
  );

  const [flagReading, setFlagReading] = useState<FlagReading | null>(null);

  // Cesium objects are changed directly, without rendering, so they live in refs.
  const frameLayerRef = useRef<ImageryLayer | null>(null);
  const detailLayerRef = useRef<ImageryLayer | null>(null);
  const flagEntityRef = useRef<Entity | null>(null);

  // What is on screen, for reading values from.
  const frameImageRef = useRef<ImageBitmap | null>(null);
  const frameImageUrlRef = useRef("");
  const frameImageLegendNameRef = useRef(""); // the legend the image belongs to
  const loadedLegendRef = useRef<Legend | null>(null);
  const loadedLegendNameRef = useRef("");
  const lastPointerRef = useRef<PointerPosition | null>(null);

  // Cesium's event handlers live longer than one render, so they read the
  // newest props from here.
  const latestProps = useRef(props);
  latestProps.current = props;

  const actions = useRef<GlobeActions>(NO_ACTIONS);

  const paletteKey = `${palette.id}${palette.low}${palette.high}`;
  const flagLatitude = flagPosition?.[0];
  const flagLongitude = flagPosition?.[1];

  // ---- Wire up reading, hovering and the detail image -------------------------

  useEffect(() => {
    if (!cesium || !viewer) {
      return;
    }

    // -- The image to show for a frame

    const getDisplayUrl = (frame: LoadedFrame) =>
      createDisplayUrl(
        frame,
        latestProps.current.palette,
        latestProps.current.legendName
      );

    // -- The sharper image of the visible area

    const { scheduleDetailImage, clearDetailImage } = createDetailImageLoader({
      cesium,
      viewer,
      frameLayerRef,
      detailLayerRef,
      getSettings: () => latestProps.current,
    });

    const removeMoveStartListener = viewer.camera.moveStart.addEventListener(
      () => {
        clearDetailImage();
        lastPointerRef.current = null;
        latestProps.current.onHoverChange(null);
      }
    );
    const removeMoveEndListener =
      viewer.camera.moveEnd.addEventListener(scheduleDetailImage);

    // -- Reading values

    /** Reads the pixel of the frame on screen. Null until image and legend match. */
    const readValueAt = (
      latitude: number,
      longitude: number
    ): PixelReading | null => {
      const image = frameImageRef.current;
      const legend = loadedLegendRef.current;
      const imageMatchesLegend =
        loadedLegendNameRef.current === frameImageLegendNameRef.current;
      if (!image || !legend || !imageMatchesLegend) {
        return null;
      }
      return readPixel(image, legend, latitude, longitude);
    };

    const toValueText = (reading: PixelReading): string => {
      if (reading.value === null) {
        return "No data";
      }
      return latestProps.current.formatValueText(reading.value, reading.units);
    };

    /** Shows the value under the pointer. Runs again for every new frame. */
    const readHoveredPixel = (pointer: PointerPosition) => {
      const reading = readValueAt(pointer.latitude, pointer.longitude);
      if (reading) {
        latestProps.current.onHoverChange({
          ...pointer,
          valueText: toValueText(reading),
        });
      }
    };

    /** Reads the flagged pixel. It is read for every new frame, whatever the pointer does. */
    const readFlaggedPixel = () => {
      const position = latestProps.current.flagPosition;
      const reading = position && readValueAt(position[0], position[1]);
      if (!position || !reading) {
        return;
      }

      const valueText = toValueText(reading);
      const coordinatesText = `${position[0].toFixed(2)}°, ${position[1].toFixed(2)}°`;
      setFlagReading((previous) =>
        previous?.valueText === valueText &&
        previous.coordinatesText === coordinatesText
          ? previous // unchanged: avoid a render
          : { valueText, coordinatesText }
      );

      // The series is keyed by the flag itself: the pixel grid differs
      // between layers, the flag does not.
      latestProps.current.onFlagSample({
        value: reading.value,
        frameUrl: frameImageUrlRef.current,
        flagPosition: [position[0], position[1]],
      });
    };

    // -- The flag's value box

    const updateFlagTip = () => {
      const tip = flagTipRef.current;
      const position = latestProps.current.flagPosition;
      if (tip && position) {
        positionFlagTip(cesium, viewer, tip, position);
      }
    };
    const removePostRenderListener =
      viewer.scene.postRender.addEventListener(updateFlagTip);

    actions.current = {
      scheduleDetailImage,
      clearDetailImage,
      waitUntilRendered: () => waitUntilRendered(viewer),
      getDisplayUrl,
      refreshReadings: () => {
        if (lastPointerRef.current) {
          readHoveredPixel(lastPointerRef.current);
        }
        readFlaggedPixel();
      },
      positionFlagTip: updateFlagTip,
    };

    // -- Pointer: hover on desktop, tap on touch screens

    const updatePointer = (screenPosition: Cartesian2) => {
      if (!latestProps.current.readValuesEnabled) {
        return;
      }

      const surfacePoint = viewer.camera.pickEllipsoid(
        screenPosition,
        viewer.scene.globe.ellipsoid
      );
      if (!surfacePoint) {
        // The pointer is over space, not over the globe.
        lastPointerRef.current = null;
        latestProps.current.onHoverChange(null);
        return;
      }

      const position = cesium.Cartographic.fromCartesian(surfacePoint);
      lastPointerRef.current = {
        screenX: screenPosition.x,
        screenY: screenPosition.y,
        latitude: radiansToDegrees(position.latitude),
        longitude: normalizeLongitude(radiansToDegrees(position.longitude)),
      };
      readHoveredPixel(lastPointerRef.current);
    };

    const pointerHandler = new cesium.ScreenSpaceEventHandler(
      viewer.scene.canvas
    );
    pointerHandler.setInputAction(
      (movement: ScreenSpaceEventHandler.MotionEvent) =>
        updatePointer(movement.endPosition),
      cesium.ScreenSpaceEventType.MOUSE_MOVE
    );
    pointerHandler.setInputAction(
      (click: ScreenSpaceEventHandler.PositionedEvent) => {
        updatePointer(click.position);

        const clicked = lastPointerRef.current;
        if (clicked && latestProps.current.readValuesEnabled) {
          // The flag goes to the center of the pixel that was clicked.
          const pixelCenter =
            readValueAt(clicked.latitude, clicked.longitude)?.pixelCenter ??
            ([clicked.latitude, clicked.longitude] as LatLon);
          latestProps.current.onFlagPlaced(pixelCenter);

          // The flag has its own value box, so the hover tooltip steps aside.
          lastPointerRef.current = null;
          latestProps.current.onHoverChange(null);
        }
      },
      cesium.ScreenSpaceEventType.LEFT_CLICK
    );

    return () => {
      clearDetailImage(); // also cancels a request that is still waiting
      removeMoveStartListener();
      removeMoveEndListener();
      removePostRenderListener();
      pointerHandler.destroy();
      actions.current = NO_ACTIONS;
      // The layers and the flag belonged to the viewer that is going away.
      frameLayerRef.current = null;
      detailLayerRef.current = null;
      flagEntityRef.current = null;
    };
  }, [cesium, viewer]);

  // ---- Show a new frame ----------------------------------------------------

  // The new layer is added almost transparent, drawn for a few frames, and then
  // swapped for the old one in a single step. (Fading it in over the old layer
  // would stack two translucent layers and flash darker.)
  useEffect(() => {
    if (!cesium || !viewer || !frameUrl) {
      return;
    }

    let isStale = false; // set when the frame changes before this one is shown

    loadFrame(frameUrl)
      .then(async (frame) => {
        const displayUrl = await actions.current.getDisplayUrl(frame);
        const provider =
          await cesium.SingleTileImageryProvider.fromUrl(displayUrl);
        if (displayUrl !== frame.objectUrl) {
          URL.revokeObjectURL(displayUrl);
        }
        // Values are read from the original colors, not the repainted ones.
        const image = await createImageBitmap(frame.blob, {
          premultiplyAlpha: "none",
        });

        if (isStale || viewer.isDestroyed()) {
          image.close();
          return;
        }

        actions.current.clearDetailImage();
        const newLayer = viewer.imageryLayers.addImageryProvider(provider);
        newLayer.alpha = NEARLY_TRANSPARENT;
        await actions.current.waitUntilRendered();

        if (isStale || viewer.isDestroyed()) {
          if (!viewer.isDestroyed()) {
            viewer.imageryLayers.remove(newLayer);
          }
          image.close();
          return;
        }

        // Swap the layers, and keep the image to read values from.
        newLayer.alpha = latestProps.current.opacity;
        if (frameLayerRef.current) {
          viewer.imageryLayers.remove(frameLayerRef.current);
        }
        frameLayerRef.current = newLayer;
        frameImageRef.current?.close();
        frameImageRef.current = image;
        frameImageUrlRef.current = frameUrl;
        frameImageLegendNameRef.current = latestProps.current.legendName;

        actions.current.refreshReadings();
        viewer.scene.requestRender();
        actions.current.scheduleDetailImage();
      })
      .catch(() => {}); // a frame that cannot be loaded keeps the old one on screen

    return () => {
      isStale = true;
    };
  }, [frameUrl, paletteKey, cesium, viewer]);

  // ---- React to changed props ------------------------------------------------

  // A new opacity. While the detail image is on top, the frame layer stays hidden.
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) {
      return;
    }
    if (frameLayerRef.current) {
      frameLayerRef.current.alpha = detailLayerRef.current
        ? NEARLY_TRANSPARENT
        : opacity;
    }
    if (detailLayerRef.current) {
      detailLayerRef.current.alpha = opacity;
    }
    viewer.scene.requestRender();
  }, [opacity, viewer]);

  // A new layer: load its legend, so values can be read from it.
  useEffect(() => {
    let isStale = false;
    loadedLegendRef.current = null;
    loadedLegendNameRef.current = "";

    loadLegend(legendName)
      .then((legend) => {
        if (!isStale) {
          loadedLegendRef.current = legend;
          loadedLegendNameRef.current = legendName;
          actions.current.refreshReadings();
        }
      })
      .catch(() => {}); // without a legend no values can be read

    return () => {
      isStale = true;
    };
  }, [legendName]);

  // Reading values was switched off: remove the tooltip.
  useEffect(() => {
    if (!readValuesEnabled) {
      lastPointerRef.current = null;
      onHoverChange(null);
    }
  }, [readValuesEnabled, onHoverChange]);

  // A new series (another layer or time step) reads the flagged pixel again,
  // so that the frame on screen counts as its first point.
  useEffect(() => {
    actions.current.refreshReadings();
  }, [seriesKey]);

  // The flag was removed or moved: update its value box.
  useEffect(() => {
    if (!flagPosition) {
      setFlagReading(null);
    }
    actions.current.positionFlagTip();
  }, [flagReading, flagLatitude, flagLongitude, viewer]);

  // Put the flag on the globe, and read its pixel right away so that a paused frame already counts.
  useEffect(() => {
    if (!cesium || !viewer || viewer.isDestroyed()) {
      return;
    }

    if (flagLatitude === undefined || flagLongitude === undefined) {
      if (flagEntityRef.current) {
        flagEntityRef.current.show = false;
      }
    } else {
      const position = cesium.Cartesian3.fromDegrees(
        flagLongitude,
        flagLatitude
      );
      if (flagEntityRef.current) {
        flagEntityRef.current.position = new cesium.ConstantPositionProperty(
          position
        );
        flagEntityRef.current.show = true;
      } else {
        flagEntityRef.current = viewer.entities.add({
          position,
          billboard: {
            image: FLAG_ICON_URL,
            width: FLAG_WIDTH,
            height: FLAG_HEIGHT,
            verticalOrigin: cesium.VerticalOrigin.BOTTOM,
          },
        });
      }
      actions.current.refreshReadings();
    }
    viewer.scene.requestRender();
  }, [flagLatitude, flagLongitude, cesium, viewer]);

  // Fly to the world view, or to the north pole for datasets that live there.
  useEffect(() => {
    if (!cesium) {
      return;
    }
    const view = tiltToNorthPole ? NORTH_POLE_VIEW : WORLD_VIEW;
    flyTo({
      destination: cesium.Cartesian3.fromDegrees(
        view.longitude,
        view.latitude,
        view.height
      ),
      orientation: { heading: 0, pitch: -cesium.Math.PI_OVER_TWO, roll: 0 },
      duration: STARTING_FLIGHT_SECONDS,
    });
  }, [tiltToNorthPole, cesium, flyTo]);

  // ---- Zoom buttons ----------------------------------------------------------

  /** Glides to a new camera height. (zoomIn and zoomOut would jump there in one frame.) */
  const zoom = (heightFactor: number) => {
    if (!cesium || !viewer) {
      return;
    }

    const camera = viewer.camera;
    const currentHeight = camera.positionCartographic.height;
    const newHeight = Math.min(
      MAX_CAMERA_HEIGHT,
      Math.max(MIN_CAMERA_HEIGHT, currentHeight * heightFactor)
    );
    if (newHeight === currentHeight) {
      return;
    }

    // Move along the viewing direction, like Cesium's own zoom does.
    const movement = cesium.Cartesian3.multiplyByScalar(
      camera.direction,
      currentHeight - newHeight,
      new cesium.Cartesian3()
    );
    flyTo({
      destination: cesium.Cartesian3.add(
        camera.position,
        movement,
        new cesium.Cartesian3()
      ),
      orientation: {
        heading: camera.heading,
        pitch: camera.pitch,
        roll: camera.roll,
      },
      duration: ZOOM_ANIMATION_SECONDS,
      easingFunction: cesium.EasingFunction.QUADRATIC_OUT,
    });
  };

  return (
    <div className="tg-globe">
      {loadError && (
        <p className="tg-err" style={{ position: "absolute", margin: 16 }}>
          {loadError}
        </p>
      )}

      <div
        ref={containerRef}
        className={`tg-globe-view${readValuesEnabled ? "" : " tg-grab"}`}
        onMouseLeave={() => {
          lastPointerRef.current = null;
          onHoverChange(null);
        }}
      />

      {flagPosition && flagReading && (
        <div
          ref={flagTipRef}
          className="tg-panel tg-tip tg-flagtip"
          style={{ display: "none" }}
        >
          <b>{flagReading.valueText}</b>
          <span className="tg-cap tg-muted">{flagReading.coordinatesText}</span>
        </div>
      )}

      <div className="tg-tools">
        <button
          className="tg-fab"
          aria-label="Zoom in"
          onClick={() => zoom(ZOOM_STEP_FACTOR)}
        >
          +
        </button>
        <button
          className="tg-fab"
          aria-label="Zoom out"
          onClick={() => zoom(1 / ZOOM_STEP_FACTOR)}
        >
          −
        </button>
      </div>
    </div>
  );
}
