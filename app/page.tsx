"use client";

import { useEffect, useMemo, useState } from "react";
import { TimelineGlobe, loadCatalog, type Catalog } from "timeline-globe";
import "timeline-globe/style.css";
import { GIBS_CATALOG, extendCatalogEndDates } from "./gibs";
import {
  findNewerEndDates,
  loadStoredUpdates,
  saveStoredUpdates,
} from "./updates";

/** How long the notice stays on screen. */
const NOTICE_DURATION_MS = 8000;

/** Whether the address asks for another catalog: ?catalog=<url of a JSON file>. */
const getCatalogUrlFromAddress = () =>
  new URLSearchParams(window.location.search).get("catalog");

/**
 * The demo app: the NASA GIBS catalog (or another one from ?catalog=<url>),
 * and a check for months that were published since the last visit.
 */
export default function Home() {
  const [customCatalog, setCustomCatalog] = useState<Catalog | null>(null);
  const [newEndDates, setNewEndDates] = useState<Record<string, string>>({});
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  // ?catalog=<url> replaces the built-in GIBS catalog with one from a JSON file.
  useEffect(() => {
    const catalogUrl = getCatalogUrlFromAddress();
    if (!catalogUrl) {
      return;
    }
    loadCatalog(catalogUrl)
      .then(setCustomCatalog)
      .catch((error: Error) =>
        setNoticeMessage(`Could not load the catalog: ${error.message}`)
      );
  }, []);

  // Every time the app opens, look for months published since the last visit.
  // This is only done for the built-in catalog.
  useEffect(() => {
    if (getCatalogUrlFromAddress()) {
      return;
    }

    const storedUpdates = loadStoredUpdates();
    setNewEndDates(storedUpdates.ends);

    findNewerEndDates(GIBS_CATALOG.indicators, storedUpdates.ends).then(
      (foundEndDates) => {
        const foundIds = Object.keys(foundEndDates);
        if (foundIds.length === 0) {
          return;
        }

        const allEndDates = { ...storedUpdates.ends, ...foundEndDates };
        saveStoredUpdates({ ends: allEndDates });
        setNewEndDates(allEndDates);

        const names = foundIds.map(
          (id) => GIBS_CATALOG.indicators.find((i) => i.id === id)!.name
        );
        setNoticeMessage(`New data available: ${names.join(", ")}`);
      }
    );
  }, []);

  // The notice disappears by itself.
  useEffect(() => {
    if (!noticeMessage) {
      return;
    }
    const timer = setTimeout(() => setNoticeMessage(null), NOTICE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [noticeMessage]);

  const catalog = useMemo(
    () => customCatalog ?? extendCatalogEndDates(GIBS_CATALOG, newEndDates),
    [customCatalog, newEndDates]
  );
  useEffect(() => {
    document.title = catalog.title;
  }, [catalog.title]);

  return (
    <main className="app-root">
      {/* A new key remounts the viewer, so it starts on the first dataset of the loaded catalog. */}
      <TimelineGlobe
        key={customCatalog ? "custom" : "default"}
        catalog={catalog}
      />

      {noticeMessage && (
        <div className="snack" role="status">
          <span>{noticeMessage}</span>
          <button aria-label="Close" onClick={() => setNoticeMessage(null)}>
            ×
          </button>
        </div>
      )}
    </main>
  );
}
