'use client';

import 'leaflet/dist/leaflet.css';

import { ArrowUpRight, LocateFixed, MapPin } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

type StudioMapCardProps = {
  salonName: string;
  address: string;
  mapEmbedUrl?: string | null;
  mapsSearchUrl: string;
};

type LatLngTuple = [number, number];

// TIEN SALON — Jl. Raya Cibodas, Rajapolah, Tasikmalaya (verified Google Maps & OSM coordinates)
const DEFAULT_COORDS: LatLngTuple = [-7.2257772, 108.1898656];
const DEFAULT_ZOOM = 17;

const geocodeCache = new Map<string, LatLngTuple>();

function parseCoordsFromEmbedUrl(url?: string | null): LatLngTuple | null {
  if (!url) return null;
  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
  ];
  for (const re of patterns) {
    const match = url.match(re);
    if (match?.[1] && match[2]) {
      const lat = Number.parseFloat(match[1]);
      const lng = Number.parseFloat(match[2]);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180
      ) {
        return [lat, lng];
      }
    }
  }
  return null;
}

function buildPopupNode(salonName: string, address: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'contact-map__popup';

  const title = document.createElement('strong');
  title.textContent = salonName;
  wrap.appendChild(title);

  const addr = document.createElement('span');
  addr.textContent = address;
  wrap.appendChild(addr);

  return wrap;
}

export function StudioMapCard({
  salonName,
  address,
  mapEmbedUrl,
  mapsSearchUrl,
}: StudioMapCardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<import('leaflet').Map | null>(null);
  const coordsRef = useRef<LatLngTuple>(parseCoordsFromEmbedUrl(mapEmbedUrl) ?? DEFAULT_COORDS);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const el = containerRef.current;
    if (!el) return undefined;

    const explicitCoords = parseCoordsFromEmbedUrl(mapEmbedUrl);
    const cachedCoords = geocodeCache.get(address);
    const initialCoords = explicitCoords ?? cachedCoords ?? DEFAULT_COORDS;
    coordsRef.current = initialCoords;

    let marker: import('leaflet').Marker | null = null;

    void import('leaflet').then((L) => {
      if (!active || !containerRef.current) return;

      const map = L.map(containerRef.current, {
        center: initialCoords,
        zoom: DEFAULT_ZOOM,
        scrollWheelZoom: false,
        zoomControl: true,
        attributionControl: true,
      });

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);

      const pinIcon = L.divIcon({
        className: 'contact-map__pin-wrapper',
        html: '<div class="contact-map__pin"><span class="contact-map__pin-ring"></span><span class="contact-map__pin-dot"></span></div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14],
      });

      marker = L.marker(initialCoords, { icon: pinIcon })
        .addTo(map)
        .bindPopup(buildPopupNode(salonName, address), {
          closeButton: false,
          maxWidth: 240,
        });

      mapRef.current = map;
      setMapReady(true);

      // Geocode custom non-default studio addresses dynamically via Nominatim
      const lowerAddr = address.toLowerCase();
      const isDefaultLocation =
        lowerAddr.includes('rajapolah') ||
        lowerAddr.includes('cibodas') ||
        lowerAddr.includes('tasikmalaya');
      if (!explicitCoords && !cachedCoords && !isDefaultLocation && address.trim()) {
        fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(address)}`,
          { signal: controller.signal, headers: { accept: 'application/json' } },
        )
          .then((res) => (res.ok ? res.json() : []))
          .then((rows: Array<{ lat?: string; lon?: string }>) => {
            if (!active || !rows[0]?.lat || !rows[0]?.lon) return;
            const lat = Number.parseFloat(rows[0].lat);
            const lng = Number.parseFloat(rows[0].lon);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
            const resolved: LatLngTuple = [lat, lng];
            geocodeCache.set(address, resolved);
            coordsRef.current = resolved;
            map.setView(resolved, DEFAULT_ZOOM, { animate: false });
            marker?.setLatLng(resolved);
          })
          .catch(() => {
            /* keep default coordinates */
          });
      }
    });

    return () => {
      active = false;
      controller.abort();
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      setMapReady(false);
    };
  }, [address, mapEmbedUrl, salonName]);

  const handleRecenter = () => {
    mapRef.current?.flyTo(coordsRef.current, DEFAULT_ZOOM, { duration: 0.45 });
  };

  return (
    <div className="contact-map">
      <div className="contact-map__head">
        <span className="contact-map__label">
          <MapPin size={14} aria-hidden="true" />
          <span>Peta Lokasi</span>
        </span>
        <div className="contact-map__actions">
          <button
            type="button"
            className="contact-map__toggle"
            onClick={handleRecenter}
            disabled={!mapReady}
          >
            <LocateFixed size={13} aria-hidden="true" />
            <span>Pusatkan</span>
          </button>
          <a
            href={mapsSearchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="contact-map__ext"
          >
            <span>Google Maps</span>
            <ArrowUpRight size={13} aria-hidden="true" />
          </a>
        </div>
      </div>

      <div className="contact-map__viewport" aria-label={`Peta interaktif lokasi ${salonName}`}>
        <div ref={containerRef} className="contact-map__leaflet" />
      </div>

      <div className="contact-map__caption">
        <strong>{salonName}</strong>
        <span>{address}</span>
      </div>
    </div>
  );
}
