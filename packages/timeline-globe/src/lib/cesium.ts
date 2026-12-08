// CesiumJS is loaded from a CDN the first time it is needed. That way the
// package has no Cesium dependency, and no bundler setup is needed for Cesium's
// workers and assets. Pass `cesiumUrl` to the component to self-host Cesium.
//
// The Cesium packages below are only used for their types (they are
// devDependencies): the real library is the global `Cesium` object the script
// creates.
import type * as CesiumEngine from "@cesium/engine";
import type * as CesiumWidgets from "@cesium/widgets";

/** Everything the global `Cesium` object offers: the engine plus the Viewer widget. */
export type CesiumApi = typeof CesiumEngine & typeof CesiumWidgets;

declare global {
  interface Window {
    Cesium?: CesiumApi;
  }
}

export const CESIUM_URL =
  "https://cesium.com/downloads/cesiumjs/releases/1.122/Build/Cesium";

/** Pending and finished downloads, by address, so Cesium is only added once. */
const loadsByAddress = new Map<string, Promise<CesiumApi>>();

/** Resolves with the global `Cesium` once its script and widget CSS have loaded. */
export function loadCesium(baseUrl: string = CESIUM_URL): Promise<CesiumApi> {
  if (window.Cesium) {
    return Promise.resolve(window.Cesium);
  }

  const pendingLoad = loadsByAddress.get(baseUrl);
  if (pendingLoad) {
    return pendingLoad;
  }

  const load = new Promise<CesiumApi>((resolve, reject) => {
    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = `${baseUrl}/Widgets/widgets.css`;

    const script = document.createElement("script");
    script.src = `${baseUrl}/Cesium.js`;
    script.onload = () => resolve(window.Cesium!);
    script.onerror = () => {
      loadsByAddress.delete(baseUrl); // allow a retry
      script.remove();
      reject(new Error(`Could not load Cesium from ${baseUrl}`));
    };

    document.head.append(stylesheet, script);
  });

  loadsByAddress.set(baseUrl, load);
  return load;
}
