import React, { useEffect, useRef, useState } from "react";
import { Polyline } from "react-native-maps";
import { useOfflineState } from "../offline";
import { roadsNear, Road } from "../offlineMaps";
import { haversine } from "../utils/geo";
import { colors } from "../theme";
import type { LatLng } from "../types";

// Look this far around you, and re-look after moving this far.
const RADIUS_M = 2500;
const REFRESH_MOVE_M = 400;

// With no connection, the map underneath may be blank: draw the roads saved
// for offline (see offlineMaps.ts) around you instead. Goes inside a
// <MapView>; draws nothing while online.
export default function OfflineRoads({ center }: { center: LatLng | null }) {
  const { offline } = useOfflineState();
  const [roads, setRoads] = useState<Road[]>([]);
  const lastAt = useRef<LatLng | null>(null);

  useEffect(() => {
    if (!offline || !center) return;
    if (lastAt.current && haversine(lastAt.current, center) < REFRESH_MOVE_M) return;
    lastAt.current = center;
    let cancelled = false;
    roadsNear(center, RADIUS_M).then((r) => {
      if (!cancelled) setRoads(r);
    });
    return () => {
      cancelled = true;
    };
  }, [offline, center?.lat, center?.lng]);

  useEffect(() => {
    if (!offline) {
      setRoads([]);
      lastAt.current = null;
    }
  }, [offline]);

  if (!offline || roads.length === 0) return null;
  return (
    <>
      {roads.map((r, i) => {
        const coords = [];
        for (let k = 0; k + 1 < r.p.length; k += 2) coords.push({ latitude: r.p[k], longitude: r.p[k + 1] });
        return (
          <Polyline
            key={i}
            coordinates={coords}
            strokeColor={r.c === "major" ? colors.cyan : r.c === "minor" ? colors.textSecondary : colors.textMuted}
            strokeWidth={r.c === "major" ? 3 : r.c === "minor" ? 2 : 1}
            zIndex={-1}
          />
        );
      })}
    </>
  );
}
