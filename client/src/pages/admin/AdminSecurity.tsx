import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../utils/supabase';
import './AdminSecurity.css';

/**
 * Live feed of security events written by the database
 * (supabase/security_monitor.sql): blocked tampering, admin activity and
 * admin sign-ins. Admins only; RLS keeps everyone else out.
 */
type Kind = 'blocked' | 'admin' | 'sign_in';
type Severity = 'high' | 'medium' | 'low';
type Filter = 'all' | Kind;

interface SecurityEvent {
  id: number;
  created_at: string;
  kind: Kind;
  severity: Severity;
  action: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  target_table: string | null;
  target_id: string | null;
  detail: Record<string, unknown>;
  ip: string | null;
  user_agent: string | null;
  reviewed_at: string | null;
}

const PAGE_SIZE = 200;

const KIND_LABEL: Record<Kind, string> = {
  blocked: 'Blocked',
  admin: 'Admin activity',
  sign_in: 'Sign-ins',
};

const timeAgo = (iso: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

const fullTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });

/** Short, readable browser name from a user agent */
const browserOf = (ua: string | null) => {
  if (!ua) return null;
  const b = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : /curl|python|node|axios|go-http|postman/i.test(ua) ? 'Script' : 'Other';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${b} on ${os}` : b;
};

const formatValue = (v: unknown) =>
  v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v);

export const AdminSecurity: React.FC = () => {
  const navigate = useNavigate();
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [missingSetup, setMissingSetup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [live, setLive] = useState(false);
  const [, tick] = useState(0);

  const load = useCallback(async () => {
    setError(null);
    const { data, error: err } = await supabase
      .from('security_events')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE);
    if (err) {
      // table not created yet
      if (err.code === '42P01' || err.code === 'PGRST205' || /security_events/.test(err.message)) setMissingSetup(true);
      else setError(err.message);
    } else {
      setMissingSetup(false);
      setEvents((data as SecurityEvent[]) || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // new events arrive live
  useEffect(() => {
    const channel = supabase
      .channel('admin-security-events')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'security_events' }, payload => {
        const ev = payload.new as SecurityEvent;
        setEvents(prev => (prev.some(e => e.id === ev.id) ? prev : [ev, ...prev].slice(0, PAGE_SIZE)));
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'security_events' }, payload => {
        const ev = payload.new as SecurityEvent;
        setEvents(prev => prev.map(e => (e.id === ev.id ? ev : e)));
      })
      .subscribe(status => setLive(status === 'SUBSCRIBED'));
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // keep "2 min ago" fresh
  useEffect(() => {
    const id = window.setInterval(() => tick(n => n + 1), 30000);
    return () => window.clearInterval(id);
  }, []);

  const dayAgo = Date.now() - 24 * 3600 * 1000;
  const stats = useMemo(() => {
    const today = events.filter(e => new Date(e.created_at).getTime() > dayAgo);
    return {
      blocked: today.filter(e => e.kind === 'blocked').length,
      admin: today.filter(e => e.kind === 'admin').length,
      signIns: today.filter(e => e.kind === 'sign_in').length,
      open: events.filter(e => !e.reviewed_at && e.severity !== 'low').length,
    };
  }, [events, dayAgo]);

  // accounts with the most blocked attempts this week
  const repeatOffenders = useMemo(() => {
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
    const byActor = new Map<string, { id: string; name: string; email: string | null; count: number; last: string }>();
    events
      .filter(e => e.kind === 'blocked' && e.actor_id && new Date(e.created_at).getTime() > weekAgo)
      .forEach(e => {
        const cur = byActor.get(e.actor_id!);
        if (cur) cur.count++;
        else byActor.set(e.actor_id!, { id: e.actor_id!, name: e.actor_name || 'Unknown user', email: e.actor_email, count: 1, last: e.created_at });
      });
    return [...byActor.values()].sort((a, b) => b.count - a.count).slice(0, 5);
  }, [events]);

  const shown = events.filter(e => (filter === 'all' || e.kind === filter) && (!onlyOpen || !e.reviewed_at));

  const markReviewed = async (ids: number[]) => {
    if (ids.length === 0) return;
    const now = new Date().toISOString();
    setEvents(prev => prev.map(e => (ids.includes(e.id) && !e.reviewed_at ? { ...e, reviewed_at: now } : e)));
    const { error: err } = await supabase.rpc('review_security_events', { event_ids: ids });
    if (err) {
      setError(err.message);
      load();
    }
  };

  if (loading) {
    return (
      <div className="sec-page">
        <div className="sec-empty">Loading security events…</div>
      </div>
    );
  }

  return (
    <div className="sec-page">
      <header className="sec-header">
        <div>
          <h1>Security</h1>
          <p>Attempts the database blocked, changes made by admins, and admin sign-ins</p>
        </div>
        <span className={`sec-live ${live ? 'on' : ''}`} title={live ? 'New events appear here as they happen' : 'Not connected to live updates'}>
          <span className="sec-live-dot" />
          {live ? 'Live' : 'Offline'}
        </span>
      </header>

      {missingSetup ? (
        <div className="sec-setup">
          <h2>Turn on the security monitor</h2>
          <p>
            In the Supabase dashboard, open the SQL editor and run <code>supabase/security_monitor.sql</code>,
            then <code>supabase/image_url_hardening.sql</code>. Events will start appearing here right away.
          </p>
        </div>
      ) : (
        <>
          {error && <div className="sec-error">{error}</div>}

          <section className="sec-stats" aria-label="Last 24 hours">
            <div className={`sec-stat ${stats.blocked > 0 ? 'is-alert' : ''}`}>
              <span>Blocked attempts</span>
              <strong>{stats.blocked}</strong>
              <small>last 24 hours</small>
            </div>
            <div className="sec-stat">
              <span>Admin actions</span>
              <strong>{stats.admin}</strong>
              <small>last 24 hours</small>
            </div>
            <div className="sec-stat">
              <span>Admin sign-ins</span>
              <strong>{stats.signIns}</strong>
              <small>last 24 hours</small>
            </div>
            <div className={`sec-stat ${stats.open > 0 ? 'is-warn' : ''}`}>
              <span>Waiting for review</span>
              <strong>{stats.open}</strong>
              <small>high and medium</small>
            </div>
          </section>

          <div className="sec-body">
            <section className="sec-feed">
              <div className="sec-toolbar">
                <div className="sec-tabs" role="tablist">
                  {(['all', 'blocked', 'admin', 'sign_in'] as Filter[]).map(f => (
                    <button
                      key={f}
                      type="button"
                      role="tab"
                      aria-selected={filter === f}
                      className={filter === f ? 'active' : ''}
                      onClick={() => setFilter(f)}
                    >
                      {f === 'all' ? 'All' : KIND_LABEL[f]}
                    </button>
                  ))}
                </div>
                <div className="sec-toolbar-right">
                  <label className="sec-check">
                    <input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} />
                    Not reviewed
                  </label>
                  <button
                    type="button"
                    className="sec-btn"
                    disabled={!shown.some(e => !e.reviewed_at)}
                    onClick={() => markReviewed(shown.filter(e => !e.reviewed_at).map(e => e.id))}
                  >
                    Mark shown as reviewed
                  </button>
                </div>
              </div>

              {shown.length === 0 ? (
                <div className="sec-empty">
                  {events.length === 0 ? 'No events yet. Blocked attempts and admin activity will show up here.' : 'Nothing matches this filter.'}
                </div>
              ) : (
                <ul className="sec-list">
                  {shown.map(ev => {
                    const open = openId === ev.id;
                    const detail = Object.entries(ev.detail || {});
                    return (
                      <li key={ev.id} className={`sec-item sev-${ev.severity}${ev.reviewed_at ? ' is-reviewed' : ''}`}>
                        <button type="button" className="sec-row" aria-expanded={open} onClick={() => setOpenId(open ? null : ev.id)}>
                          <span className="sec-sev" title={`${ev.severity} severity`} />
                          <span className="sec-main">
                            <strong>{ev.action}</strong>
                            <span>
                              {ev.actor_name || ev.actor_email || (ev.actor_id ? 'Unknown user' : 'No signed-in user')}
                              {ev.ip && <> · {ev.ip}</>}
                              {ev.target_table && <> · {ev.target_table}</>}
                            </span>
                          </span>
                          <span className={`sec-kind kind-${ev.kind}`}>{KIND_LABEL[ev.kind]}</span>
                          <time dateTime={ev.created_at} title={fullTime(ev.created_at)}>{timeAgo(ev.created_at)}</time>
                        </button>

                        {open && (
                          <div className="sec-detail">
                            <dl>
                              <dt>When</dt><dd>{fullTime(ev.created_at)}</dd>
                              <dt>Who</dt>
                              <dd>
                                {ev.actor_name || '—'}
                                {ev.actor_email && <span className="sec-muted"> {ev.actor_email}</span>}
                                {ev.actor_id && <span className="sec-mono"> {ev.actor_id}</span>}
                              </dd>
                              <dt>IP address</dt><dd className="sec-mono">{ev.ip || '—'}</dd>
                              <dt>Browser</dt><dd title={ev.user_agent || ''}>{browserOf(ev.user_agent) || '—'}</dd>
                              {ev.target_table && (<><dt>Target</dt><dd className="sec-mono">{ev.target_table}{ev.target_id ? ` / ${ev.target_id}` : ''}</dd></>)}
                              {detail.map(([k, v]) => (
                                <React.Fragment key={k}>
                                  <dt>{k.replace(/_/g, ' ')}</dt>
                                  <dd className="sec-mono">{formatValue(v)}</dd>
                                </React.Fragment>
                              ))}
                            </dl>
                            <div className="sec-detail-actions">
                              {ev.actor_id && (
                                <button type="button" className="sec-btn" onClick={() => navigate('/admin/users')}>
                                  Open Users & Roles
                                </button>
                              )}
                              {!ev.reviewed_at ? (
                                <button type="button" className="sec-btn primary" onClick={() => markReviewed([ev.id])}>
                                  Mark reviewed
                                </button>
                              ) : (
                                <span className="sec-muted">Reviewed {timeAgo(ev.reviewed_at)}</span>
                              )}
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <aside className="sec-side">
              <section className="sec-card">
                <h2>Most blocked accounts</h2>
                <p className="sec-muted">Last 7 days</p>
                {repeatOffenders.length === 0 ? (
                  <p className="sec-side-empty">No blocked attempts this week</p>
                ) : (
                  <ol className="sec-offenders">
                    {repeatOffenders.map(o => (
                      <li key={o.id}>
                        <span>
                          <strong>{o.name}</strong>
                          <small>{o.email || o.id}</small>
                        </span>
                        <em>{o.count}</em>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <section className="sec-card">
                <h2>What gets recorded</h2>
                <ul className="sec-legend">
                  <li><span className="sec-sev sev-high" />High: role escalation, taking over stays or posts, deleting users, new admins</li>
                  <li><span className="sec-sev sev-medium" />Medium: fake likes or badges, publishing without review, unsafe image links, admin sign-in from a new IP</li>
                  <li><span className="sec-sev sev-low" />Low: routine admin changes and sign-ins</li>
                </ul>
                <p className="sec-muted">
                  Full request logs with every IP are in the Supabase dashboard under Logs.
                </p>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  );
};

export default AdminSecurity;
