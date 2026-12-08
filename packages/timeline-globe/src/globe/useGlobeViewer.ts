import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { Viewer } from "@cesium/widgets";
import { loadCesium, type CesiumApi } from "../lib/cesium";

// Zoom limits: the camera's height above the ground, in meters.
export const MIN_CAMERA_HEIGHT = 3e6; // closest zoom, about tile level 4
export const MAX_CAMERA_HEIGHT = 4e7;

/** What a camera flight needs to know: where to, and how long it takes. */
type FlightOptions = Parameters<Viewer["camera"]["flyTo"]>[0];

/** Creates the viewer inside a container, without Cesium's own widgets. */
function createViewer(
  cesium: CesiumApi,
  container: HTMLElement,
  isFlyingRef: { current: boolean }
): Viewer {
  cesium.Ion.defaultAccessToken = "";

  // Render only when something changes (not 60 times a second), with no
  // widgets and no default imagery from Cesium Ion.
  const viewer = new cesium.Viewer(container, {
    baseLayer: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    animation: false,
    timeline: false,
    fullscreenButton: false,
    selectionIndicator: false,
    infoBox: false,
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
  });

  // Cesium's default for a double click: track the entity under the pointer.
  viewer.screenSpaceEventHandler.removeInputAction(
    cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK
  );

  // A camera flight does not wake a scene that only renders on change.
  viewer.clock.onTick.addEventListener(() => {
    if (isFlyingRef.current) {
      viewer.scene.requestRender();
    }
  });

  const cameraController = viewer.scene.screenSpaceCameraController;
  cameraController.minimumZoomDistance = MIN_CAMERA_HEIGHT;
  cameraController.maximumZoomDistance = MAX_CAMERA_HEIGHT;

  // Cesium's own low-resolution Natural Earth II map: a few KB of tiles, so no
  // external map server is needed.
  cesium.TileMapServiceImageryProvider.fromUrl(
    cesium.buildModuleUrl("Assets/Textures/NaturalEarthII")
  ).then((baseMap) => {
    if (viewer.isDestroyed()) {
      return; // React strict mode mounts twice in development
    }
    viewer.imageryLayers.addImageryProvider(baseMap, 0);
    viewer.scene.requestRender();
  });

  return viewer;
}

/**
 * Loads Cesium and creates the viewer in the container. Both are null until
 * Cesium has loaded. The viewer is destroyed when the component goes away.
 *
 * Also returns `flyTo`, which flies the camera and keeps the scene rendering
 * until it has arrived.
 */
export function useGlobeViewer(
  containerRef: RefObject<HTMLElement>,
  cesiumUrl?: string
) {
  const [globe, setGlobe] = useState<{
    cesium: CesiumApi;
    viewer: Viewer;
  } | null>(null);
  const [loadError, setLoadError] = useState("");
  const isFlyingRef = useRef(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    let viewer: Viewer | undefined;
    let isUnmounted = false;

    loadCesium(cesiumUrl)
      .then((cesium) => {
        if (!isUnmounted) {
          viewer = createViewer(cesium, container, isFlyingRef);
          setGlobe({ cesium, viewer });
        }
      })
      .catch((error: Error) => setLoadError(error.message));

    return () => {
      isUnmounted = true;
      viewer?.destroy();
      setGlobe(null);
    };
    // The viewer is created once.
  }, []);

  const flyTo = useCallback(
    (options: FlightOptions) => {
      if (!globe) {
        return;
      }
      const stopFlying = () => {
        isFlyingRef.current = false;
      };
      globe.viewer.camera.flyTo({
        ...options,
        complete: stopFlying,
        cancel: stopFlying,
      });
      // Set after flyTo: starting a flight cancels the previous one, which resets the flag.
      isFlyingRef.current = true;
    },
    [globe]
  );

  return {
    cesium: globe?.cesium ?? null,
    viewer: globe?.viewer ?? null,
    loadError,
    flyTo,
  };
}
