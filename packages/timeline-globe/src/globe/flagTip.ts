// The box with the value, beside the flag.
//
// The box is plain HTML: a Cesium label is drawn at a low resolution on phones.
// It is moved to the flag's place on the screen whenever the globe is redrawn.
import type { Viewer } from "@cesium/widgets";
import type { CesiumApi } from "../lib/cesium";
import type { LatLon } from "./coordinates";

/** The box sits this many pixels right of, and above, the flag's pole. */
const OFFSET_X = 22;
const OFFSET_Y = 26;

/** Moves the box to the flag, or hides it when the flag is on the far side of the globe. */
export function positionFlagTip(
  cesium: CesiumApi,
  viewer: Viewer,
  tip: HTMLElement,
  flagPosition: LatLon
): void {
  const [latitude, longitude] = flagPosition;
  const flagPoint = cesium.Cartesian3.fromDegrees(longitude, latitude);
  const screenPoint = cesium.SceneTransforms.worldToWindowCoordinates(
    viewer.scene,
    flagPoint
  );

  // The flag is on the far side of the globe when the camera is below the flat
  // plane that touches the globe at the flag. (The globe is treated as a sphere.)
  const isFacingCamera =
    cesium.Cartesian3.dot(viewer.camera.positionWC, flagPoint) >
    cesium.Cartesian3.dot(flagPoint, flagPoint);

  if (!screenPoint || !isFacingCamera) {
    tip.style.display = "none";
    return;
  }

  tip.style.display = "";
  const left = screenPoint.x + OFFSET_X;
  const top = screenPoint.y - OFFSET_Y - tip.offsetHeight;
  tip.style.transform = `translate(${left}px, ${top}px)`;
}
