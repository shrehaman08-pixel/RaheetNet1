import { useEffect, useRef } from 'react';
import type { DeliveryOrder, HazardZone, Vehicle, Warehouse } from '../../types/domain';

interface TacticalMapAndTableProps {
  mapsBrowserKey: string;
  warehouses: Warehouse[];
  vehicles: Vehicle[];
  hazards: HazardZone[];
  orders: DeliveryOrder[];
}

interface GoogleMapsGlobal {
  maps?: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => unknown;
    Marker: new (opts: Record<string, unknown>) => unknown;
    Circle: new (opts: Record<string, unknown>) => unknown;
    Polyline: new (opts: Record<string, unknown>) => unknown;
  };
}

// Bounding box covering Coastal Andhra Pradesh (Machilipatnam to Srikakulam)
const BOUNDS = {
  minLat: 16.05,
  maxLat: 18.45,
  minLng: 80.45,
  maxLng: 84.1,
};

function projectToSvg(lat: number, lng: number): { x: number; y: number } {
  const width = 640;
  const height = 340;
  const x = ((lng - BOUNDS.minLng) / (BOUNDS.maxLng - BOUNDS.minLng)) * (width - 60) + 30;
  const y =
    height - (((lat - BOUNDS.minLat) / (BOUNDS.maxLat - BOUNDS.minLat)) * (height - 50) + 25);
  return { x: Math.round(x), y: Math.round(y) };
}

/**
 * Displays Google Maps JavaScript API when a referrer-restricted browser key is present,
 * a clear SVG tactical fallback in Demo Mode, and a full accessible text table equivalent.
 */
export function TacticalMapAndTable({
  mapsBrowserKey,
  warehouses,
  vehicles,
  hazards,
  orders,
}: TacticalMapAndTableProps) {
  const mapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!mapsBrowserKey || !mapRef.current) return;

    const renderGoogleMap = () => {
      const g = (window as unknown as { google?: GoogleMapsGlobal }).google;
      if (!g?.maps || !mapRef.current) return;

      const map = new g.maps.Map(mapRef.current, {
        center: { lat: 17.0, lng: 82.0 },
        zoom: 7,
      });

      for (const wh of warehouses) {
        new g.maps.Marker({ position: wh.coordinates, map, title: `Warehouse: ${wh.name}` });
      }
      for (const v of vehicles) {
        new g.maps.Marker({
          position: v.coordinates,
          map,
          title: `Vehicle: ${v.callSign} (${v.status})`,
        });
      }
      for (const h of hazards) {
        if (!h.active) continue;
        new g.maps.Circle({
          map,
          center: h.center,
          radius: h.radiusKm * 1000,
          fillColor: h.severity === 'extreme' ? '#dc2626' : '#d97706',
          fillOpacity: 0.25,
          strokeColor: '#991b1b',
          strokeWeight: 2,
        });
      }
      for (const o of orders) {
        if (o.route?.waypoints.length) {
          new g.maps.Polyline({
            map,
            path: o.route.waypoints,
            strokeColor: o.status === 'DISPATCHED' ? '#047857' : '#b45309',
            strokeWeight: 4,
          });
        }
      }
    };

    const gExisting = (window as unknown as { google?: GoogleMapsGlobal }).google;
    if (gExisting?.maps) {
      renderGoogleMap();
      return;
    }

    const scriptId = 'rahatnet-gmaps-js';
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(mapsBrowserKey)}`;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', renderGoogleMap);
    return () => {
      script?.removeEventListener('load', renderGoogleMap);
    };
  }, [mapsBrowserKey, warehouses, vehicles, hazards, orders]);

  return (
    <section id="map-section" className="card" aria-labelledby="map-heading">
      <div className="card-title">
        <h2 id="map-heading" style={{ margin: 0, fontSize: '1.15rem' }}>
          3. Tactical Relief Map &amp; Accessible Text Table
        </h2>
        <span className="badge badge-info">
          <span aria-hidden="true">🗺</span>
          <span>{mapsBrowserKey ? 'Google Maps JS Live' : 'Demo Tactical SVG Map'}</span>
        </span>
      </div>

      <p className="helper-text">
        Visual corridor map paired with an exact text table equivalent below for keyboard and screen
        reader accessibility.
      </p>

      {mapsBrowserKey ? (
        <div
          ref={mapRef}
          className="map-frame"
          role="region"
          aria-label="Google Maps disaster response view showing warehouses, vehicles, hazards, and active routes"
        />
      ) : (
        <div className="map-frame" style={{ backgroundColor: '#f8fafc', padding: '0.5rem' }}>
          <svg
            viewBox="0 0 640 340"
            style={{ width: '100%', height: 'auto', display: 'block' }}
            role="img"
            aria-labelledby="svg-map-title svg-map-desc"
          >
            <title id="svg-map-title">Cyclone Vayu-26 Coastal Relief Network Map</title>
            <desc id="svg-map-desc">
              Shows 3 regional relief depots, fleet vehicles, active cyclone hazard zones, and safe
              or disrupted delivery routes. Full data is provided in the accessible table below.
            </desc>

            <rect x="0" y="0" width="640" height="340" fill="#f0f9ff" />
            {/* Bay of Bengal shoreline approximation */}
            <path
              d="M 110 340 Q 220 270 300 225 T 480 120 L 640 60 L 640 340 Z"
              fill="#bae6fd"
              opacity="0.65"
            />
            <text x="485" y="295" fill="#0369a1" fontSize="13" fontWeight="700">
              Bay of Bengal
            </text>

            {/* Active Hazard Zones */}
            {hazards
              .filter((h) => h.active)
              .map((h) => {
                const pt = projectToSvg(h.center.lat, h.center.lng);
                const r = Math.max(16, Math.min(36, h.radiusKm * 1.4));
                return (
                  <g key={h.id}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={r}
                      fill={h.severity === 'extreme' ? '#fecaca' : '#fde68a'}
                      fillOpacity="0.65"
                      stroke={h.severity === 'extreme' ? '#991b1b' : '#92400e'}
                      strokeWidth="2"
                      strokeDasharray="4 3"
                    />
                    <text
                      x={pt.x}
                      y={pt.y + 4}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill="#7f1d1d"
                    >
                      ⚠ {h.floodDepthCm}cm
                    </text>
                  </g>
                );
              })}

            {/* Active Order Routes */}
            {orders.map((order) => {
              if (!order.route || order.route.waypoints.length < 2) return null;
              const pointsAttr = order.route.waypoints
                .map((wp) => {
                  const p = projectToSvg(wp.lat, wp.lng);
                  return `${p.x},${p.y}`;
                })
                .join(' ');
              const destPt = projectToSvg(order.destination.lat, order.destination.lng);
              return (
                <g key={order.id}>
                  <polyline
                    points={pointsAttr}
                    fill="none"
                    stroke={order.status === 'DISPATCHED' ? '#065f46' : '#92400e'}
                    strokeWidth="4"
                  />
                  <circle
                    cx={destPt.x}
                    cy={destPt.y}
                    r="7"
                    fill="#991b1b"
                    stroke="#fff"
                    strokeWidth="2"
                  />
                  <text
                    x={destPt.x + 10}
                    y={destPt.y + 4}
                    fontSize="11"
                    fontWeight="700"
                    fill="#0f172a"
                  >
                    SOS: {order.locationName}
                  </text>
                </g>
              );
            })}

            {/* Warehouses */}
            {warehouses.map((wh) => {
              const p = projectToSvg(wh.coordinates.lat, wh.coordinates.lng);
              return (
                <g key={wh.id}>
                  <rect
                    x={p.x - 8}
                    y={p.y - 8}
                    width="16"
                    height="16"
                    rx="3"
                    fill="#0f4c81"
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  <text
                    x={p.x}
                    y={p.y + 4}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="700"
                    fill="#fff"
                  >
                    W
                  </text>
                  <text x={p.x - 10} y={p.y - 12} fontSize="11" fontWeight="700" fill="#0f172a">
                    {wh.locationName}
                  </text>
                </g>
              );
            })}

            {/* Vehicles */}
            {vehicles.map((v) => {
              const p = projectToSvg(v.coordinates.lat, v.coordinates.lng);
              const fill =
                v.status === 'broken_down'
                  ? '#991b1b'
                  : v.status === 'dispatched'
                    ? '#0284c7'
                    : '#065f46';
              return (
                <g key={v.id}>
                  <circle
                    cx={p.x + 12}
                    cy={p.y + 10}
                    r="6"
                    fill={fill}
                    stroke="#fff"
                    strokeWidth="1.5"
                  />
                </g>
              );
            })}
          </svg>
        </div>
      )}

      <h3 style={{ margin: '1rem 0 0.5rem', fontSize: '1rem' }}>
        Text Table Equivalent (Hazards, Active Routes &amp; Depots)
      </h3>
      <div
        className="table-scroll"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        role="region"
        aria-label="Scrollable map text equivalent table"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Entity</th>
              <th scope="col">Category</th>
              <th scope="col">Coordinates</th>
              <th scope="col">Status</th>
              <th scope="col">Operational Details</th>
            </tr>
          </thead>
          <tbody>
            {hazards.map((h) => (
              <tr key={h.id}>
                <td>{h.name}</td>
                <td>Hazard Zone</td>
                <td>
                  {h.center.lat.toFixed(3)}, {h.center.lng.toFixed(3)}
                </td>
                <td>
                  <span
                    className={h.severity === 'extreme' ? 'badge badge-danger' : 'badge badge-warn'}
                  >
                    <span aria-hidden="true">⚠</span>
                    <span>{h.severity.toUpperCase()}</span>
                  </span>
                </td>
                <td>
                  Flood {h.floodDepthCm} cm, Wind {h.windSpeedKmh} km/h, Radius {h.radiusKm} km
                </td>
              </tr>
            ))}
            {orders.map((o) => (
              <tr key={`route-${o.id}`}>
                <td>{o.route ? o.route.name : `SOS -> ${o.locationName}`}</td>
                <td>Delivery Route</td>
                <td>
                  {o.destination.lat.toFixed(3)}, {o.destination.lng.toFixed(3)}
                </td>
                <td>
                  <span
                    className={
                      o.status === 'ESCALATED_NO_SAFE_ROUTE'
                        ? 'badge badge-escalate'
                        : o.status === 'AWAITING_APPROVAL'
                          ? 'badge badge-warn'
                          : 'badge badge-ok'
                    }
                  >
                    <span aria-hidden="true">
                      {o.status === 'ESCALATED_NO_SAFE_ROUTE' ? '⛔' : '🧭'}
                    </span>
                    <span>{o.status}</span>
                  </span>
                </td>
                <td>
                  {o.route
                    ? `${o.route.distanceKm} km, ${o.route.durationMinutes} min, Vehicle: ${o.vehicleCallSign ?? 'None'}`
                    : (o.escalationReason ?? 'No safe corridor')}
                </td>
              </tr>
            ))}
            {warehouses.map((wh) => (
              <tr key={wh.id}>
                <td>{wh.name}</td>
                <td>Relief Depot</td>
                <td>
                  {wh.coordinates.lat.toFixed(3)}, {wh.coordinates.lng.toFixed(3)}
                </td>
                <td>
                  <span className="badge badge-info">
                    <span aria-hidden="true">🏬</span>
                    <span>Active Hub</span>
                  </span>
                </td>
                <td>
                  Water {wh.stock.water_liters.totalUnits - wh.stock.water_liters.reservedUnits} L,
                  Food {wh.stock.food_kits.totalUnits - wh.stock.food_kits.reservedUnits} kits
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
