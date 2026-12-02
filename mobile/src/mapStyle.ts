// Google Maps JSON style for the Tron Legacy x Need for Speed look: a
// near-black basemap, muted road fills, and glowing cyan strokes on the
// road network (so streets read like a lit-up grid instead of a normal
// map). Points of interest and transit are turned off entirely -- on a
// racing app the road network IS the UI, and a map cluttered with
// restaurant/shop pins fights the HUD instead of supporting it.
//
// Passed to <MapView customMapStyle={tronMapStyle} /> (Google provider
// only -- this is Google's map-style JSON format, not a react-native-maps
// concept). Typed loosely (not the library's stricter MapStyleElement[])
// so this plain JSON literal doesn't have to satisfy every optional
// string-literal union in that type.
// The original Tron look, kept as-is.
const TRON_STYLE: any[] = [
  { elementType: "geometry", stylers: [{ color: "#05070c" }] },
  { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#7d93ab" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#05070c" }] },
  {
    featureType: "administrative",
    elementType: "geometry",
    stylers: [{ color: "#1c2b38" }, { weight: 1 }],
  },
  {
    featureType: "administrative.land_parcel",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "administrative.country",
    elementType: "labels.text.fill",
    stylers: [{ color: "#526279" }],
  },
  {
    featureType: "administrative.locality",
    elementType: "labels.text.fill",
    stylers: [{ color: "#7d93ab" }],
  },
  {
    featureType: "landscape",
    elementType: "geometry",
    stylers: [{ color: "#080e16" }],
  },
  {
    featureType: "poi",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "poi.park",
    elementType: "geometry",
    stylers: [{ color: "#0a1a16" }],
  },
  {
    featureType: "road",
    elementType: "geometry",
    stylers: [{ color: "#101c28" }],
  },
  {
    featureType: "road",
    elementType: "geometry.stroke",
    stylers: [{ color: "#173241" }],
  },
  {
    featureType: "road",
    elementType: "labels.text.fill",
    stylers: [{ color: "#526279" }],
  },
  {
    featureType: "road.arterial",
    elementType: "geometry",
    stylers: [{ color: "#132330" }],
  },
  {
    featureType: "road.highway",
    elementType: "geometry",
    stylers: [{ color: "#16293a" }],
  },
  {
    featureType: "road.highway",
    elementType: "geometry.stroke",
    stylers: [{ color: "#2ce8f5" }, { weight: 1.1 }],
  },
  {
    featureType: "road.highway",
    elementType: "labels.text.fill",
    stylers: [{ color: "#2ce8f5" }],
  },
  {
    featureType: "road.highway",
    elementType: "labels.text.stroke",
    stylers: [{ color: "#05070c" }],
  },
  {
    featureType: "road.local",
    elementType: "geometry.stroke",
    stylers: [{ color: "#1c3444" }],
  },
  {
    featureType: "transit",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "water",
    elementType: "geometry",
    stylers: [{ color: "#020407" }],
  },
  {
    featureType: "water",
    elementType: "labels.text.fill",
    stylers: [{ color: "#4d7dff" }],
  },
];

// Agent (007): black and greys only -- quiet, no colour at all.
const AGENT_STYLE: any[] = [
  { elementType: "geometry", stylers: [{ color: "#0a0a0a" }] },
  { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#9b9b9b" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0a0a0a" }] },
  {
    featureType: "administrative",
    elementType: "geometry",
    stylers: [{ color: "#2a2a2a" }, { weight: 1 }],
  },
  {
    featureType: "administrative.land_parcel",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "administrative.country",
    elementType: "labels.text.fill",
    stylers: [{ color: "#6a6a6a" }],
  },
  {
    featureType: "administrative.locality",
    elementType: "labels.text.fill",
    stylers: [{ color: "#9b9b9b" }],
  },
  {
    featureType: "landscape",
    elementType: "geometry",
    stylers: [{ color: "#111111" }],
  },
  {
    featureType: "poi",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "poi.park",
    elementType: "geometry",
    stylers: [{ color: "#151815" }],
  },
  {
    featureType: "road",
    elementType: "geometry",
    stylers: [{ color: "#1d1d1d" }],
  },
  {
    featureType: "road",
    elementType: "geometry.stroke",
    stylers: [{ color: "#2e2e2e" }],
  },
  {
    featureType: "road",
    elementType: "labels.text.fill",
    stylers: [{ color: "#6a6a6a" }],
  },
  {
    featureType: "road.arterial",
    elementType: "geometry",
    stylers: [{ color: "#222222" }],
  },
  {
    featureType: "road.highway",
    elementType: "geometry",
    stylers: [{ color: "#2a2a2a" }],
  },
  {
    featureType: "road.highway",
    elementType: "geometry.stroke",
    stylers: [{ color: "#8f8f8f" }, { weight: 1.1 }],
  },
  {
    featureType: "road.highway",
    elementType: "labels.text.fill",
    stylers: [{ color: "#8f8f8f" }],
  },
  {
    featureType: "road.highway",
    elementType: "labels.text.stroke",
    stylers: [{ color: "#0a0a0a" }],
  },
  {
    featureType: "road.local",
    elementType: "geometry.stroke",
    stylers: [{ color: "#262626" }],
  },
  {
    featureType: "transit",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "water",
    elementType: "geometry",
    stylers: [{ color: "#050505" }],
  },
  {
    featureType: "water",
    elementType: "labels.text.fill",
    stylers: [{ color: "#6e6e6e" }],
  },
];

// Offroad: dusty earth tones, sand-lit highways, murky water.
const OFFROAD_STYLE: any[] = [
  { elementType: "geometry", stylers: [{ color: "#1c140c" }] },
  { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#bba486" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#1c140c" }] },
  {
    featureType: "administrative",
    elementType: "geometry",
    stylers: [{ color: "#4a3826" }, { weight: 1 }],
  },
  {
    featureType: "administrative.land_parcel",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "administrative.country",
    elementType: "labels.text.fill",
    stylers: [{ color: "#8a765c" }],
  },
  {
    featureType: "administrative.locality",
    elementType: "labels.text.fill",
    stylers: [{ color: "#bba486" }],
  },
  {
    featureType: "landscape",
    elementType: "geometry",
    stylers: [{ color: "#2a1f14" }],
  },
  {
    featureType: "poi",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "poi.park",
    elementType: "geometry",
    stylers: [{ color: "#2b2a17" }],
  },
  {
    featureType: "road",
    elementType: "geometry",
    stylers: [{ color: "#3a2c1c" }],
  },
  {
    featureType: "road",
    elementType: "geometry.stroke",
    stylers: [{ color: "#5a4128" }],
  },
  {
    featureType: "road",
    elementType: "labels.text.fill",
    stylers: [{ color: "#8a765c" }],
  },
  {
    featureType: "road.arterial",
    elementType: "geometry",
    stylers: [{ color: "#45331f" }],
  },
  {
    featureType: "road.highway",
    elementType: "geometry",
    stylers: [{ color: "#553d24" }],
  },
  {
    featureType: "road.highway",
    elementType: "geometry.stroke",
    stylers: [{ color: "#e3ac5f" }, { weight: 1.1 }],
  },
  {
    featureType: "road.highway",
    elementType: "labels.text.fill",
    stylers: [{ color: "#e3ac5f" }],
  },
  {
    featureType: "road.highway",
    elementType: "labels.text.stroke",
    stylers: [{ color: "#1c140c" }],
  },
  {
    featureType: "road.local",
    elementType: "geometry.stroke",
    stylers: [{ color: "#4d3a25" }],
  },
  {
    featureType: "transit",
    stylers: [{ visibility: "off" }],
  },
  {
    featureType: "water",
    elementType: "geometry",
    stylers: [{ color: "#14191a" }],
  },
  {
    featureType: "water",
    elementType: "labels.text.fill",
    stylers: [{ color: "#8f9c5c" }],
  },
];

// Every map uses this array; applyMapTheme() below fills it with the style
// of the look in use (applyTheme calls it before any map exists).
export const tronMapStyle: any[] = [...TRON_STYLE];

export function applyMapTheme(name: "tron" | "agent" | "offroad") {
  const style = name === "agent" ? AGENT_STYLE : name === "offroad" ? OFFROAD_STYLE : TRON_STYLE;
  tronMapStyle.length = 0;
  tronMapStyle.push(...style);
}
