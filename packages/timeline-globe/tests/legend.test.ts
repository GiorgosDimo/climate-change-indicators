import { afterEach, describe, expect, it, vi } from "vitest";
import {
  decodeColorToValue,
  loadLegend,
  parseGibsColormap,
  registerLegend,
} from "../src/lib/legend";

// A GIBS colormap: one ColorMap for "No Data" and one with the data legend.
const COLORMAP_XML = `<ColorMaps>
  <ColorMap title="No Data"><Entries><ColorMapEntry rgb="0,0,0" transparent="true" nodata="true"/></Entries></ColorMap>
  <ColorMap title="Sea Surface Temperature" units="°C"><Entries>
    <ColorMapEntry rgb="0,0,255" transparent="false" sourceValue="[-INF,0.00)" value="[-INF,0.00)"/>
    <ColorMapEntry rgb="0,255,0" transparent="false" sourceValue="[10.00,20.00)" value="[10.00,20.00)"/>
    <ColorMapEntry rgb="255,0,0" transparent="false" sourceValue="[20.00,+INF)" value="[20.00,+INF)"/>
    <ColorMapEntry rgb="9,9,9" transparent="true" value="[5,6)"/>
  </Entries></ColorMap></ColorMaps>`;

describe("parseGibsColormap", () => {
  const legend = parseGibsColormap(COLORMAP_XML);

  it("uses the data legend, not the No Data map, and skips transparent entries", () => {
    expect(legend.units).toBe("°C");
    expect(legend.bins).toHaveLength(3);
  });

  it("turns ranges into a value, treating open ends as their finite bound", () => {
    expect(legend.bins.map((bin) => bin.value)).toEqual([0, 15, 20]);
  });

  it("prefers the display-unit `value` over the raw `sourceValue`", () => {
    const methaneLegend = parseGibsColormap(
      '<ColorMaps><ColorMap units="ppbv"><ColorMapEntry rgb="1,2,3" sourceValue="[1.9e-06,2e-06)" value="[1900,2000)"/></ColorMap></ColorMaps>'
    );
    expect(methaneLegend.bins[0].value).toBe(1950);
  });

  it("copes with an empty document", () => {
    expect(parseGibsColormap("<x/>").bins).toEqual([]);
  });
});

describe("decodeColorToValue", () => {
  const legend = parseGibsColormap(COLORMAP_XML);

  it("returns the value of the nearest legend color", () => {
    expect(decodeColorToValue(legend, 0, 250, 3)).toBe(15);
  });

  it("returns null when no legend color is close", () => {
    expect(decodeColorToValue(legend, 128, 128, 128)).toBeNull();
  });
});

describe("loadLegend", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns a registered legend without fetching anything", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    registerLegend("my-legend", { units: "K", bins: [] });

    await expect(loadLegend("my-legend")).resolves.toEqual({
      units: "K",
      bins: [],
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails clearly when a colormap is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 404 }))
    );
    await expect(loadLegend("Missing_Map")).rejects.toThrow("404");
  });
});
