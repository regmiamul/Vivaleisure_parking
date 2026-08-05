import { Suspense, lazy, useState } from 'react';
import { useAuth } from './hooks/authContext';
import Login from './features/auth/Login';
import TicketsScreen from './features/tickets/TicketsScreen';
import AccountMenu from './features/auth/AccountMenu';
import './App.css';

// Screens most people never open. Splitting them keeps the admin tables and the
// reimbursement flow out of the bundle a driver downloads to scan one receipt.
const ReimbursementManager = lazy(
  () => import('./features/reimbursements/ReimbursementManager')
);
const UserManagement = lazy(() => import('./features/admin/UserManagement'));
const AdminReimbursements = lazy(() => import('./features/admin/AdminReimbursements'));

const TABS = {
  RECEIPTS: 'receipts',
  REIMBURSEMENTS: 'reimbursements',
  ADMIN_CLAIMS: 'admin-claims',
  USERS: 'users',
};

export default function App() {
  const { user, loading, isAdmin } = useAuth();
  const [tab, setTab] = useState(TABS.RECEIPTS);

  if (loading) {
    return (
      <div className="app-loading">
        <div className="spinner" aria-hidden="true" />
        <p>Loading…</p>
      </div>
    );
  }

  if (!user) return <Login />;

  const tabs = [
    { key: TABS.RECEIPTS, label: 'Receipts', icon: '🅿️' },
    { key: TABS.REIMBURSEMENTS, label: 'Reimbursements', icon: '💰' },
    ...(isAdmin
      ? [
          { key: TABS.ADMIN_CLAIMS, label: 'All claims', icon: '📋' },
          { key: TABS.USERS, label: 'Users', icon: '👥' },
        ]
      : []),
  ];

  return (
    <div className="App">
      <div className="app-container">
        <header className="app-header">
          <div className="app-header-top">
            <h1 className="app-title">
              <span className="app-title-icon" aria-hidden="true">
                🚗
              </span>
              Vivaleisure Parking
            </h1>
            <AccountMenu user={user} />
          </div>

          <nav className="nav-menu" aria-label="Sections">
            {tabs.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`nav-button ${tab === item.key ? 'active' : ''}`}
                aria-current={tab === item.key ? 'page' : undefined}
              >
                <span aria-hidden="true">{item.icon}</span> {item.label}
              </button>
            ))}
          </nav>
        </header>

        <main>
          <Suspense
            fallback={
              <div className="loading">
                <div className="spinner" aria-hidden="true" />
                <p>Loading…</p>
              </div>
            }
          >
            {tab === TABS.RECEIPTS && <TicketsScreen user={user} />}

            {tab === TABS.REIMBURSEMENTS && (
              <div className="card">
                <ReimbursementManager user={user} />
              </div>
            )}

            {tab === TABS.ADMIN_CLAIMS && isAdmin && (
              <div className="card">
                <AdminReimbursements />
              </div>
            )}

            {tab === TABS.USERS && isAdmin && (
              <div className="card">
                <UserManagement currentUser={user} />
              </div>
            )}
          </Suspense>
        </main>
      </div>
    </div>
  );
}
