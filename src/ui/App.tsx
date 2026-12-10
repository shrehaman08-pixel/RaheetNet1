import { useCallback, useEffect, useState } from 'react';
import type {
  DeliveryOrder,
  HazardZone,
  NegotiationLogEntry,
  PaginatedResult,
  Vehicle,
  Warehouse,
} from '../types/domain';
import { apiClient, type PublicConfigResponse, type SessionStatus } from './api';
import { CoordinatorAuth } from './components/CoordinatorAuth';
import { DisruptPanel } from './components/DisruptPanel';
import { FleetInventoryPanel } from './components/FleetInventoryPanel';
import { NegotiationLogPanel } from './components/NegotiationLogPanel';
import { OrdersPanel } from './components/OrdersPanel';
import { SosIntakeForm } from './components/SosIntakeForm';
import { TacticalMapAndTable } from './components/TacticalMapAndTable';

const EMPTY_ORDERS: PaginatedResult<DeliveryOrder> = {
  items: [],
  total: 0,
  page: 1,
  limit: 5,
  totalPages: 1,
};

const EMPTY_LOGS: PaginatedResult<NegotiationLogEntry> = {
  items: [],
  total: 0,
  page: 1,
  limit: 8,
  totalPages: 1,
};

export function App() {
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [session, setSession] = useState<SessionStatus>({ authenticated: false, username: null });
  const [ordersPage, setOrdersPage] = useState<PaginatedResult<DeliveryOrder>>(EMPTY_ORDERS);
  const [logsPage, setLogsPage] = useState<PaginatedResult<NegotiationLogEntry>>(EMPTY_LOGS);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [hazards, setHazards] = useState<HazardZone[]>([]);

  const [ordersCurrentPage, setOrdersCurrentPage] = useState(1);
  const [logsCurrentPage, setLogsCurrentPage] = useState(1);

  const [submittingSos, setSubmittingSos] = useState(false);
  const [disruptBusy, setDisruptBusy] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string>('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const refreshState = useCallback(
    async (ordPage = ordersCurrentPage, logPage = logsCurrentPage) => {
      const [ordRes, logRes, invRes, fleetRes, hazRes] = await Promise.all([
        apiClient.listOrders(ordPage, 5),
        apiClient.listNegotiations(logPage, 8),
        apiClient.listInventory(1, 20),
        apiClient.listFleet(1, 20),
        apiClient.listHazards(1, 20),
      ]);
      setOrdersPage(ordRes);
      setLogsPage(logRes);
      setWarehouses(invRes.items);
      setVehicles(fleetRes.items);
      setHazards(hazRes.items);
    },
    [ordersCurrentPage, logsCurrentPage],
  );

  useEffect(() => {
    async function init() {
      try {
        const [cfg, sess] = await Promise.all([apiClient.getConfig(), apiClient.getSession()]);
        setConfig(cfg);
        setSession(sess);
        await refreshState(1, 1);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to initialize RahatNet.');
      }
    }
    void init();
  }, [refreshState]);

  async function handleLogin(username: string, passcode: string) {
    const sess = await apiClient.login(username, passcode);
    setSession(sess);
    setAnnouncement(`Coordinator ${sess.username ?? ''} signed in.`);
  }

  async function handleLogout() {
    const sess = await apiClient.logout();
    setSession(sess);
    setAnnouncement('Coordinator signed out.');
  }

  async function handleSubmitSos(rawText: string, waitingMinutes: number) {
    setSubmittingSos(true);
    setErrorBanner(null);
    try {
      const res = await apiClient.submitSos(rawText, waitingMinutes);
      setOrdersCurrentPage(1);
      setLogsCurrentPage(1);
      await refreshState(1, 1);
      setAnnouncement(
        `SOS for ${res.request.locationName} processed: order ${res.order.id} is ${res.order.status}.`,
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to process SOS request.');
    } finally {
      setSubmittingSos(false);
    }
  }

  async function handleDisrupt(
    type: 'flood_road' | 'vehicle_breakdown',
    targetId: string,
    reason?: string,
  ) {
    setDisruptBusy(true);
    setErrorBanner(null);
    try {
      const res = await apiClient.triggerDisruption(type, targetId, reason);
      await refreshState(ordersCurrentPage, 1);
      setLogsCurrentPage(1);
      setAnnouncement(res.disruptionSummary);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to trigger disruption.');
    } finally {
      setDisruptBusy(false);
    }
  }

  async function handleResetDemo() {
    setDisruptBusy(true);
    setErrorBanner(null);
    try {
      const res = await apiClient.resetDemo();
      setOrdersCurrentPage(1);
      setLogsCurrentPage(1);
      await refreshState(1, 1);
      setAnnouncement(res.message);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to reset demo data.');
    } finally {
      setDisruptBusy(false);
    }
  }

  async function handleApprove(orderId: string) {
    setBusyOrderId(orderId);
    setErrorBanner(null);
    try {
      await apiClient.approveOrder(orderId);
      await refreshState(ordersCurrentPage, logsCurrentPage);
      setAnnouncement(`Order ${orderId} approved and dispatched.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleReject(orderId: string) {
    setBusyOrderId(orderId);
    setErrorBanner(null);
    try {
      await apiClient.rejectOrder(orderId);
      await refreshState(ordersCurrentPage, logsCurrentPage);
      setAnnouncement(`Order ${orderId} rejected and stock released.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Rejection failed.');
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleAdvanceStatus(orderId: string, status: 'IN_TRANSIT' | 'DELIVERED') {
    setBusyOrderId(orderId);
    setErrorBanner(null);
    try {
      await apiClient.advanceOrderStatus(orderId, status);
      await refreshState(ordersCurrentPage, logsCurrentPage);
      setAnnouncement(`Order ${orderId} updated to ${status}.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <div>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="app-header">
        <div className="header-inner">
          <div>
            <h1 className="brand-title">RahatNet — AI Emergency Relief Swarm</h1>
            <p className="brand-subtitle">
              7-Agent Disaster Supply Chain with Deterministic Safety Guardian Vetoes
            </p>
          </div>
          <CoordinatorAuth
            session={session}
            demoMode={config?.demoMode ?? true}
            onLogin={handleLogin}
            onLogout={handleLogout}
          />
        </div>
      </header>

      {config?.demoMode && (
        <div className="demo-banner" role="status">
          <div className="demo-banner-inner">
            <span>
              ⚠ DEMO MODE ACTIVE — Seeded Cyclone Vayu-26 (Coastal Andhra Pradesh) data &amp;
              simulated vehicles ({config.storeBackend.toUpperCase()} store, Gemini model:{' '}
              <code>{config.geminiModel}</code>).
            </span>
            <span>Safety Guardian rules run deterministically in code.</span>
          </div>
        </div>
      )}

      <nav className="quick-nav" aria-label="Section navigation">
        <ul className="quick-nav-list">
          <li>
            <a className="quick-nav-link" href="#sos-heading">
              SOS Intake
            </a>
          </li>
          <li>
            <a className="quick-nav-link" href="#disrupt-heading">
              Disrupt Simulation
            </a>
          </li>
          <li>
            <a className="quick-nav-link" href="#map-section">
              Map &amp; Table
            </a>
          </li>
          <li>
            <a className="quick-nav-link" href="#orders-section">
              Orders &amp; Priority
            </a>
          </li>
          <li>
            <a className="quick-nav-link" href="#negotiation-section">
              Negotiation Log
            </a>
          </li>
          <li>
            <a className="quick-nav-link" href="#fleet-inventory-section">
              Fleet &amp; Inventory
            </a>
          </li>
        </ul>
      </nav>

      <main id="main-content" className="main-container">
        <div aria-live="polite" className="sr-only">
          {announcement}
        </div>

        {errorBanner && (
          <div className="alert-box alert-error" role="alert">
            <strong>Action Error:</strong> {errorBanner}
          </div>
        )}

        <div className="main-grid-two-col">
          <SosIntakeForm
            presets={config?.demoPresets ?? []}
            submitting={submittingSos}
            onSubmitSos={handleSubmitSos}
          />

          <DisruptPanel
            authenticated={session.authenticated}
            corridors={config?.corridors ?? []}
            vehicles={vehicles}
            busy={disruptBusy}
            onTriggerDisrupt={handleDisrupt}
            onResetDemo={handleResetDemo}
          />
        </div>

        <TacticalMapAndTable
          mapsBrowserKey={config?.mapsBrowserKey ?? ''}
          warehouses={warehouses}
          vehicles={vehicles}
          hazards={hazards}
          orders={ordersPage.items}
        />

        <div className="main-grid-two-col">
          <OrdersPanel
            ordersPage={ordersPage}
            authenticated={session.authenticated}
            busyOrderId={busyOrderId}
            onPageChange={(page) => {
              setOrdersCurrentPage(page);
              void refreshState(page, logsCurrentPage);
            }}
            onApprove={handleApprove}
            onReject={handleReject}
            onAdvanceStatus={handleAdvanceStatus}
          />

          <NegotiationLogPanel
            logsPage={logsPage}
            onPageChange={(page) => {
              setLogsCurrentPage(page);
              void refreshState(ordersCurrentPage, page);
            }}
          />
        </div>

        <FleetInventoryPanel warehouses={warehouses} vehicles={vehicles} />
      </main>
    </div>
  );
}
