import type { Vehicle, Warehouse } from '../../types/domain';
import { StatusBadge } from './StatusBadge';

interface FleetInventoryPanelProps {
  warehouses: Warehouse[];
  vehicles: Vehicle[];
}

/** Accessible tables showing real-time warehouse stock reservations and vehicle status. */
export function FleetInventoryPanel({ warehouses, vehicles }: FleetInventoryPanelProps) {
  return (
    <section id="fleet-inventory-section" className="card" aria-labelledby="fleet-inv-heading">
      <h2 id="fleet-inv-heading" className="card-title">
        6. Fleet Status &amp; Atomic Warehouse Inventory
      </h2>

      <h3 style={{ margin: '0.5rem 0', fontSize: '1rem' }}>Fleet Vehicles</h3>
      <div
        className="table-scroll"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        role="region"
        aria-label="Scrollable fleet vehicles table"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Call Sign</th>
              <th scope="col">Type</th>
              <th scope="col">Base / Location</th>
              <th scope="col">Payload Cap</th>
              <th scope="col">Max Flood / Wind</th>
              <th scope="col">Fuel</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {vehicles.map((v) => (
              <tr key={v.id}>
                <td>
                  <strong>{v.callSign}</strong>
                </td>
                <td>{v.type}</td>
                <td>{v.locationName}</td>
                <td>{v.capacityKg} kg</td>
                <td>
                  {v.maxWadingDepthCm} cm / {v.maxWindToleranceKmh} km/h
                </td>
                <td>{v.fuelPercent}%</td>
                <td>
                  <StatusBadge kind="vehicle" value={v.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 style={{ margin: '1rem 0 0.5rem', fontSize: '1rem' }}>
        Warehouse Stock (Available / Reserved / Total)
      </h3>
      <div
        className="table-scroll"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        role="region"
        aria-label="Scrollable warehouse inventory table"
      >
        <table>
          <thead>
            <tr>
              <th scope="col">Warehouse</th>
              <th scope="col">Water (L)</th>
              <th scope="col">Food Kits</th>
              <th scope="col">Medical Kits</th>
              <th scope="col">Tarpaulins</th>
              <th scope="col">Blankets</th>
            </tr>
          </thead>
          <tbody>
            {warehouses.map((wh) => {
              const fmt = (k: keyof Warehouse['stock']) => {
                const entry = wh.stock[k];
                const avail = entry.totalUnits - entry.reservedUnits;
                return `${avail} avail (${entry.reservedUnits} res / ${entry.totalUnits})`;
              };
              return (
                <tr key={wh.id}>
                  <td>
                    <strong>{wh.name}</strong>
                  </td>
                  <td>{fmt('water_liters')}</td>
                  <td>{fmt('food_kits')}</td>
                  <td>{fmt('medical_kits')}</td>
                  <td>{fmt('tarpaulins')}</td>
                  <td>{fmt('blankets')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
