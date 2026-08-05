import { useCallback, useEffect, useState } from 'react';
import Modal, { ConfirmModal } from '../../components/Modal';
import { useToast } from '../../components/toastContext';
import authService, {
  MIN_PASSWORD_LENGTH,
  validatePasswordStrength,
} from '../../services/authService';
import { formatCents } from '../../lib/money';
import { displayEmail, validateUsername } from '../../lib/identity';
import { formatDisplayDate } from '../../utils/dateUtils';
import './UserManagement.css';

const BLANK_FORM = {
  name: '',
  email: '',
  username: '',
  password: '',
  role: 'user',
};

export default function UserManagement({ currentUser }) {
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(BLANK_FORM);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [passwordFor, setPasswordFor] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await authService.listUsers();
    if (result.success) setUsers(result.users);
    else toast.error(result.error);
    setLoading(false);
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdd = async (event) => {
    event.preventDefault();
    if (submitting) return;

    if (!form.name.trim()) {
      setFormError('A name is required.');
      return;
    }
    const usernameProblem = validateUsername(form.username);
    if (usernameProblem) {
      setFormError(usernameProblem);
      return;
    }
    const passwordProblem = validatePasswordStrength(form.password);
    if (passwordProblem) {
      setFormError(passwordProblem);
      return;
    }

    setFormError('');
    setSubmitting(true);

    const result = await authService.createUser({
      name: form.name.trim(),
      email: form.email.trim(),
      username: form.username.trim(),
      password: form.password,
      role: form.role,
    });

    setSubmitting(false);

    if (!result.success) {
      setFormError(result.error);
      return;
    }

    toast.success(`Created an account for ${result.user.name}.`);
    setForm(BLANK_FORM);
    setAddOpen(false);
    await load();
  };

  const runAction = async (userId, action, successMessage) => {
    setBusyId(userId);
    const result = await action();
    setBusyId(null);

    if (!result.success) {
      toast.error(result.error);
      return false;
    }
    toast.success(successMessage);
    await load();
    return true;
  };

  const handleSetPassword = async (event) => {
    event.preventDefault();

    const problem = validatePasswordStrength(newPassword);
    if (problem) {
      setFormError(problem);
      return;
    }

    setSubmitting(true);
    const result = await authService.setUserPassword(passwordFor.id, newPassword);
    setSubmitting(false);

    if (!result.success) {
      setFormError(result.error);
      return;
    }

    toast.success(
      `Password reset for ${passwordFor.name}. Give it to them over a channel you trust.`
    );
    setPasswordFor(null);
    setNewPassword('');
    setFormError('');
  };

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner" aria-hidden="true" />
        <p>Loading users…</p>
      </div>
    );
  }

  return (
    <div className="user-management">
      <div className="section-header">
        <h2>Users</h2>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setForm(BLANK_FORM);
            setFormError('');
            setAddOpen(true);
          }}
        >
          Add a user
        </button>
      </div>

      <div className="table-scroll">
        <table className="users-table">
          <caption className="visually-hidden">
            All accounts, with their unsubmitted receipt totals
          </caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Username</th>
              <th scope="col">Role</th>
              <th scope="col">Status</th>
              <th scope="col">Unsubmitted</th>
              <th scope="col">Last sign-in</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.length === 0 ? (
              <tr>
                <td colSpan={7} className="no-data">
                  No users found
                </td>
              </tr>
            ) : (
              users.map((user) => {
                const isSelf = user.id === currentUser.id;
                const busy = busyId === user.id;

                return (
                  <tr key={user.id}>
                    <td>
                      <span className="user-name">{user.name}</span>
                      {displayEmail(user.email) && (
                        <span className="user-email">{displayEmail(user.email)}</span>
                      )}
                    </td>
                    <td>{user.username}</td>
                    <td>
                      <span className={`role-badge ${user.role}`}>{user.role}</span>
                    </td>
                    <td>
                      <span className={`status-badge ${user.isActive ? 'active' : 'inactive'}`}>
                        {user.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      {user.pendingTickets > 0 ? (
                        <>
                          {formatCents(user.pendingCents)}
                          <span className="cell-hint"> ({user.pendingTickets})</span>
                          {user.ticketsNeedingReview > 0 && (
                            <span className="badge badge-review">
                              {user.ticketsNeedingReview} flagged
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="cell-hint">—</span>
                      )}
                    </td>
                    <td>
                      {user.lastLogin ? (
                        formatDisplayDate(user.lastLogin.slice(0, 10))
                      ) : (
                        <span className="cell-hint">never</span>
                      )}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="row-action"
                          disabled={busy || isSelf}
                          onClick={() =>
                            runAction(
                              user.id,
                              () => authService.setUserActive(user.id, !user.isActive),
                              user.isActive
                                ? `${user.name} deactivated.`
                                : `${user.name} reactivated.`
                            )
                          }
                          title={
                            isSelf
                              ? 'You cannot deactivate your own account'
                              : user.isActive
                                ? 'Deactivate'
                                : 'Reactivate'
                          }
                        >
                          {user.isActive ? 'Deactivate' : 'Reactivate'}
                        </button>

                        <button
                          type="button"
                          className="row-action"
                          disabled={busy || isSelf}
                          onClick={() =>
                            runAction(
                              user.id,
                              () =>
                                authService.setUserRole(
                                  user.id,
                                  user.role === 'admin' ? 'user' : 'admin'
                                ),
                              `${user.name} is now ${
                                user.role === 'admin' ? 'a standard user' : 'an admin'
                              }.`
                            )
                          }
                          title={isSelf ? 'You cannot change your own role' : 'Change role'}
                        >
                          {user.role === 'admin' ? 'Make user' : 'Make admin'}
                        </button>

                        <button
                          type="button"
                          className="row-action"
                          disabled={busy}
                          onClick={() => {
                            setPasswordFor(user);
                            setNewPassword('');
                            setFormError('');
                          }}
                        >
                          Reset password
                        </button>

                        <button
                          type="button"
                          className="row-action row-action-danger"
                          disabled={busy || isSelf}
                          onClick={() =>
                            setConfirm({
                              title: `Delete ${user.name}?`,
                              message:
                                'This permanently removes their account, every receipt ' +
                                'they have scanned and every reimbursement they have ' +
                                'submitted. This cannot be undone.',
                              run: () =>
                                runAction(
                                  user.id,
                                  () => authService.deleteUser(user.id),
                                  `${user.name} deleted.`
                                ),
                            })
                          }
                          title={isSelf ? 'You cannot delete your own account' : 'Delete'}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add a user"
        dismissible={!submitting}
        footer={
          <>
            <button
              type="submit"
              form="add-user-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Creating…' : 'Create the account'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setAddOpen(false)}
              disabled={submitting}
            >
              Cancel
            </button>
          </>
        }
      >
        <form id="add-user-form" onSubmit={handleAdd} noValidate>
          {formError && (
            <div className="error-message" role="alert">
              {formError}
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="new-user-name">
              Full name
            </label>
            <input
              id="new-user-name"
              className="form-input"
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              required
              data-autofocus
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="new-user-username">
              Username
            </label>
            <input
              id="new-user-username"
              className="form-input"
              value={form.username}
              onChange={(event) =>
                setForm({ ...form, username: event.target.value.toLowerCase() })
              }
              placeholder="e.g. jsmith"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
              required
            />
            <p className="form-hint">This is what they type to sign in.</p>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="new-user-email">
              Email <span className="label-optional">(optional)</span>
            </label>
            <input
              id="new-user-email"
              type="email"
              className="form-input"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              placeholder="Only if you want it on record"
            />
            <p className="form-hint">
              Not used for signing in and never emailed. Leave blank if there is no
              mailbox.
            </p>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="new-user-password">
              Temporary password
            </label>
            <div className="password-with-generate">
              <input
                id="new-user-password"
                type="text"
                className="form-input"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
                required
                autoComplete="off"
              />
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => setForm({ ...form, password: generatePassword() })}
              >
                Generate
              </button>
            </div>
            <p className="form-hint">
              At least {MIN_PASSWORD_LENGTH} characters with upper case, lower case and a
              digit. Shown in plain text so you can copy it — give it to them over a
              channel you trust and ask them to change it.
            </p>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="new-user-role">
              Role
            </label>
            <select
              id="new-user-role"
              className="form-input"
              value={form.role}
              onChange={(event) => setForm({ ...form, role: event.target.value })}
            >
              <option value="user">User</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(passwordFor)}
        onClose={() => setPasswordFor(null)}
        title={`Reset the password for ${passwordFor?.name ?? ''}`}
        size="small"
        dismissible={!submitting}
        footer={
          <>
            <button
              type="submit"
              form="reset-password-form"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Saving…' : 'Set the password'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setPasswordFor(null)}
              disabled={submitting}
            >
              Cancel
            </button>
          </>
        }
      >
        <form id="reset-password-form" onSubmit={handleSetPassword} noValidate>
          {formError && (
            <div className="error-message" role="alert">
              {formError}
            </div>
          )}
          <div className="form-group">
            <label className="form-label" htmlFor="reset-password">
              New password
            </label>
            <div className="password-with-generate">
              <input
                id="reset-password"
                type="text"
                className="form-input"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
                autoComplete="off"
                data-autofocus
              />
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => setNewPassword(generatePassword())}
              >
                Generate
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirm)}
        title={confirm?.title ?? ''}
        message={confirm?.message ?? ''}
        confirmLabel="Delete"
        destructive
        busy={busyId !== null}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          const action = confirm;
          setConfirm(null);
          await action?.run();
        }}
      />
    </div>
  );
}

/** A readable random password, generated in the browser's CSPRNG. */
function generatePassword() {
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const all = lower + upper + digits;

  const bytes = crypto.getRandomValues(new Uint32Array(16));
  const pick = (set, index) => set[bytes[index] % set.length];

  // Guarantee one of each class so it always passes the strength check.
  const characters = [pick(lower, 0), pick(upper, 1), pick(digits, 2)];
  for (let i = 3; i < 16; i++) characters.push(pick(all, i));

  // Shuffle so the guaranteed characters aren't always in the same positions.
  const shuffleBytes = crypto.getRandomValues(new Uint32Array(characters.length));
  for (let i = characters.length - 1; i > 0; i--) {
    const j = shuffleBytes[i] % (i + 1);
    [characters[i], characters[j]] = [characters[j], characters[i]];
  }

  return characters.join('');
}
