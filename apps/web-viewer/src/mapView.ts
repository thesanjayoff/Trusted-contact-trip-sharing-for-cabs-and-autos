import L from "leaflet";
import { tileUrlTemplate } from "./api.js";

export class MapView {
  private map: L.Map;
  private marker: L.Marker | null = null;
  private trail: L.Polyline;

  constructor(containerId: string) {
    this.map = L.map(containerId, { attributionControl: true, zoomControl: true }).setView(
      [13.0827, 80.2707],
      12
    );
    L.tileLayer(tileUrlTemplate(), {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(this.map);
    this.trail = L.polyline([], { color: "#2563eb", weight: 3, opacity: 0.7 }).addTo(this.map);
  }

  update(lat: number, lon: number, trail: { lat: number; lon: number }[]) {
    const latLng: L.LatLngExpression = [lat, lon];
    if (!this.marker) {
      this.marker = L.marker(latLng).addTo(this.map);
      this.map.setView(latLng, 15);
    } else {
      this.marker.setLatLng(latLng);
    }
    if (trail.length > 1) {
      this.trail.setLatLngs(trail.map((p) => [p.lat, p.lon] as L.LatLngExpression));
    }
  }

  panTo(lat: number, lon: number) {
    this.map.panTo([lat, lon]);
  }

  destroy() {
    this.map.remove();
  }
}
