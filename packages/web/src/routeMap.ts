import { MAP_ZONE_COLOURS, type RouteColouring } from "@turbo/core";
import {
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

setWorkerUrl(workerUrl);

export function showRouteMap(
  container: HTMLElement,
  colouring: RouteColouring,
  theme: "dark" | "light",
  plainColour: string,
): () => void {
  const map = new MapLibreMap({
    container,
    style: `https://tiles.openfreemap.org/styles/${theme === "light" ? "positron" : "dark"}`,
    ...(colouring.bounds ? { bounds: colouring.bounds } : {}),
    fitBoundsOptions: { padding: 24, animate: false },
    cooperativeGestures: true,
    attributionControl: false,
    dragRotate: false,
    touchPitch: false,
  });
  map.addControl(new NavigationControl({ showCompass: false }));
  map.on("load", () => {
    map.addSource("route", {
      type: "geojson",
      data: {
        type: "FeatureCollection",
        features: colouring.stretches.map((s) => ({
          type: "Feature",
          properties: {
            colour:
              s.zone === null
                ? plainColour
                : (MAP_ZONE_COLOURS[s.zone] ?? plainColour),
          },
          geometry: { type: "LineString", coordinates: s.points },
        })),
      },
    });
    map.addLayer({
      id: "route",
      type: "line",
      source: "route",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": ["get", "colour"], "line-width": 5 },
    });
  });
  return () => map.remove();
}
