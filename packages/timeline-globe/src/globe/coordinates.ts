/** [latitude, longitude] in degrees. */
export type LatLon = [latitude: number, longitude: number];

export function radiansToDegrees(radians: number): number {
  return (radians * 180) / Math.PI;
}

/** A longitude brought into -180..180, so 190 becomes -170. */
export function normalizeLongitude(degrees: number): number {
  return ((((degrees + 180) % 360) + 360) % 360) - 180;
}
