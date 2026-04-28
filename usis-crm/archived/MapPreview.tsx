import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Fix Leaflet's default marker icon issue
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

export interface MapPreviewProps {
  name?: string;
  addressLine1?: string;
  city?: string;
  state?: string;
  zip?: string;
  height?: number | string;
}

const DEFAULT_CENTER: [number, number] = [39.8283, -98.5795]; // USA center fallback

const buildQuery = (p: MapPreviewProps) => {
  const parts = [p.addressLine1, p.city, p.state, p.zip].filter(Boolean);
  return parts.join(', ');
};

const cacheKeyFor = (query: string) => `geo:${query.toLowerCase()}`;

const MapPreview: React.FC<MapPreviewProps> = (props) => {
  const { name, addressLine1, city, state, zip, height = 260 } = props;
  const [position, setPosition] = useState<[number, number] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useMemo(() => buildQuery({ addressLine1, city, state, zip }), [addressLine1, city, state, zip]);

  useEffect(() => {
    setError(null);
    if (!query) {
      setPosition(null);
      return;
    }

    // Try cache first
    const key = cacheKeyFor(query);
    const cached = localStorage.getItem(key);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed.lat === 'number' && typeof parsed.lon === 'number') {
          setPosition([parsed.lat, parsed.lon]);
          return;
        }
      } catch {}
    }

    // Geocode with Nominatim (OpenStreetMap)
    const controller = new AbortController();
    const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`;
    fetch(url, {
      signal: controller.signal,
      headers: {
        // Nominatim usage policy: identify your application via User-Agent or Referer
        'Accept': 'application/json',
      },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Geocode failed: ${res.status}`);
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          const lat = parseFloat(data[0].lat);
          const lon = parseFloat(data[0].lon);
          setPosition([lat, lon]);
          localStorage.setItem(key, JSON.stringify({ lat, lon }));
        } else {
          setError('Location not found');
        }
      })
      .catch((e) => {
        // Network blocked or rate-limited; degrade gracefully
        setError(e.message || 'Geocoding error');
      });

    return () => controller.abort();
  }, [query]);

  if (!query) {
    return (
      <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8, border: '1px solid #eee', color: '#888' }}>
        No location provided
      </div>
    );
  }

  return (
    <div style={{ height, borderRadius: 8, overflow: 'hidden', border: '1px solid #eee' }}>
      <MapContainer center={position || DEFAULT_CENTER} zoom={position ? 12 : 4} style={{ height: '100%' }} scrollWheelZoom={false}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {position && (
          <Marker position={position}>
            <Popup>
              <div>
                <strong>{name || 'Project'}</strong>
                <div>{query}</div>
              </div>
            </Popup>
          </Marker>
        )}
      </MapContainer>
      {error && (
        <div style={{ position: 'absolute', bottom: 8, left: 8, background: 'rgba(255,255,255,0.9)', padding: '4px 8px', borderRadius: 4, color: '#d32f2f', border: '1px solid #f1c7c7' }}>
          {error}
        </div>
      )}
    </div>
  );
};

export default MapPreview;
