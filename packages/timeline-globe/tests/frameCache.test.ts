import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Painting a GeoTIFF needs a canvas, so it is replaced here.
const { convertGeoTiffToPng } = vi.hoisted(() => ({
  convertGeoTiffToPng: vi.fn(
    async () => new Blob(["png"], { type: "image/png" })
  ),
}));
vi.mock("../src/lib/geotiff", () => ({ convertGeoTiffToPng }));

import { loadFrame } from "../src/lib/frameCache";
import { registerLegend } from "../src/lib/legend";

/** An answer that looks like an image. */
const imageResponse = () =>
  new Response("x", { headers: { "content-type": "image/png" } });

beforeEach(() => {
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: vi.fn(() => "blob:frame"),
      revokeObjectURL: vi.fn(),
    })
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("loadFrame", () => {
  it("loads a frame once and reuses it", async () => {
    const fetchMock = vi.fn(async () => imageResponse());
    vi.stubGlobal("fetch", fetchMock);

    await Promise.all([loadFrame("http://t/once"), loadFrame("http://t/once")]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("drops the least recently used frame, not the oldest one added", async () => {
    const fetchMock = vi.fn(async () => imageResponse());
    vi.stubGlobal("fetch", fetchMock);

    for (let index = 0; index < 40; index++) {
      await loadFrame(`http://t/lru${index}`);
    }
    await loadFrame("http://t/lru0"); // use the oldest one again
    await loadFrame("http://t/lru-new"); // over capacity: lru1 goes, lru0 stays

    const fetchesBefore = fetchMock.mock.calls.length;
    await loadFrame("http://t/lru0");
    expect(fetchMock.mock.calls.length).toBe(fetchesBefore); // still cached
    await loadFrame("http://t/lru1");
    expect(fetchMock.mock.calls.length).toBe(fetchesBefore + 1); // was dropped
  });

  it("does not revoke a dropped frame straight away (it may still be loading)", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => imageResponse())
    );
    const revokeObjectUrl = URL.revokeObjectURL as ReturnType<typeof vi.fn>;
    revokeObjectUrl.mockClear();

    for (let index = 0; index < 42; index++) {
      await loadFrame(`http://t/rev${index}`);
    }
    expect(revokeObjectUrl).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(31_000);
    expect(revokeObjectUrl).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("rejects an answer that is not an image, and lets the next call retry", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response("<xml/>", {
          status: 200,
          headers: { "content-type": "text/xml" },
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(loadFrame("http://t/bad")).rejects.toThrow("no frame");
    await expect(loadFrame("http://t/bad")).rejects.toThrow("no frame");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("loadFrame with a GeoTIFF", () => {
  beforeEach(() => convertGeoTiffToPng.mockClear());

  it("fetches the file without the fragment and returns it painted as an image", async () => {
    registerLegend("tif-legend", {
      units: "K",
      bins: [{ r: 0, g: 0, b: 0, value: 1 }],
    });
    const fetchMock = vi.fn(async () => new Response(new ArrayBuffer(8)));
    vi.stubGlobal("fetch", fetchMock);

    const frame = await loadFrame("https://h.org/a.tif#tif=tif-legend&w=1440");

    expect(fetchMock).toHaveBeenCalledWith("https://h.org/a.tif");
    expect(convertGeoTiffToPng).toHaveBeenCalledWith(
      expect.any(ArrayBuffer),
      expect.objectContaining({ units: "K" }),
      1440
    );
    expect(frame.blob.type).toBe("image/png");
  });

  it("fails like any missing frame when the file is not found", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("no", { status: 404 }))
    );

    await expect(
      loadFrame("https://h.org/missing.tif#tif=tif-legend&w=1440")
    ).rejects.toThrow(/no frame \(404\)/);
    expect(convertGeoTiffToPng).not.toHaveBeenCalled();
  });
});
