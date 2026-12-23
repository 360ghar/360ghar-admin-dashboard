import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import type { Row } from './api'
export default function Map({ items }: { items: Row[] }) {
  const points = items.filter((r) => r.lat != null && r.lng != null)
  if (!points.length)
    return <p>No mappable localities on this page. Locations require at least three geocoded listings.</p>
  return (
    <MapContainer
      bounds={points.map((r) => [Number(r.lat), Number(r.lng)])}
      maxZoom={12}
      className="z-0 h-72 rounded-xl"
      scrollWheelZoom={false}
    >
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution="&copy; OpenStreetMap contributors"
      />
      {points.map((r) => (
        <CircleMarker
          key={JSON.stringify([r.city, r.locality])}
          center={[Number(r.lat), Number(r.lng)]}
          radius={6 + Math.min(24, Math.sqrt(r.enquiries ?? 0))}
          pathOptions={{ color: '#0d9488', fillOpacity: 0.45 }}
        >
          <Popup>
            {r.city} · {r.locality} · {r.listings} listings · {r.enquiries} enquiries
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  )
}
