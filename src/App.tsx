import { useEffect, useMemo, useReducer, useState } from 'react';
import { ThermalPrinter, DEFAULT_SETTINGS } from './printing/printer';
import { PrinterHub } from './printing/hub';
import { PrintersPanel } from './ui/PrintersPanel';
import { isWebUsbSupported } from './printing/usb';
import { describeStatus, NO_STATUS, type PrinterStatus } from './printing/status';
import { startBridge } from './bridge/bridge';
import { loadBridgeToken, loadLabelTemplates, loadReceiptTemplates, loadTrustedOrigins } from './data/store';
import { TestPanel } from './ui/TestPanel';
import { ManualPanel } from './ui/ManualPanel';
import { ExcelPanel } from './ui/ExcelPanel';
import { LabelDesigner } from './ui/LabelDesigner';
import { ReceiptDesigner } from './ui/ReceiptDesigner';
import { SettingsPanel } from './ui/SettingsPanel';
import { EmbedPanel } from './ui/EmbedPanel';
import { HistoryPanel } from './ui/HistoryPanel';
import type { NoticeKind, OutputMode } from './ui/types';
import { t, useLanguage } from './i18n';
import { setDecimalComma } from './render/escape';
import { loadHistory, subscribeHistory } from './data/history';
import { logError } from './data/errorlog';

type Tab = 'test' | 'manual' | 'excel' | 'labels' | 'receipts' | 'history' | 'printers' | 'settings' | 'embed';

/** Page order for the Alt+1 to Alt+8 shortcuts. */
const PAGE_ORDER: Tab[] = ['test', 'manual', 'excel', 'labels', 'receipts', 'history', 'printers', 'settings', 'embed'];

/** Pages that only make sense for labels or for receipts; the others show in both. */
const PAGE_MODE: Partial<Record<Tab, OutputMode>> = { excel: 'label', labels: 'label', receipts: 'receipt' };
const pageVisible = (id: Tab, mode: OutputMode) => !PAGE_MODE[id] || PAGE_MODE[id] === mode;

const GROUPS: Array<{ id: string; tabs: Tab[] }> = [
  { id: 'print', tabs: ['test', 'manual', 'excel'] },
  { id: 'design', tabs: ['labels', 'receipts'] },
  { id: 'history', tabs: ['history'] },
  { id: 'setup', tabs: ['printers', 'settings', 'embed'] },
];

const DRIVER_ERROR = 'could not be opened';

export function App() {
  // All saved printers. Each page uses the printer for its role (label or receipt).
  const hub = useMemo(() => new PrinterHub(), []);
  const idle = useMemo(() => new ThermalPrinter(DEFAULT_SETTINGS), []);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  const [tab, setTab] = useState<Tab>('test');
  const [connected, setConnected] = useState(false);
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [status, setStatus] = useState<PrinterStatus>(NO_STATUS);
  const [notice, setNotice] = useState<{ text: string; kind: NoticeKind } | null>(null);
  const [labelTemplates, setLabelTemplates] = useState(loadLabelTemplates);
  const [receiptTemplates, setReceiptTemplates] = useState(loadReceiptTemplates);
  const [activity, setActivity] = useState<string[]>([]);
  const [mode, setMode] = useState<OutputMode>(() => {
    try {
      return localStorage.getItem('thermelo.mode') === 'receipt' ? 'receipt' : 'label';
    } catch {
      return 'label';
    }
  });
  const changeMode = (next: OutputMode) => {
    setMode(next);
    // Leave a page the new mode does not have: designers swap, anything else goes to the test page.
    if (!pageVisible(tab, next)) setTab(tab === 'labels' ? 'receipts' : tab === 'receipts' ? 'labels' : 'test');
    try {
      localStorage.setItem('thermelo.mode', next);
    } catch {
      // Storage unavailable: the choice lasts for this page only.
    }
  };
  // The printers for each role, and the one the current page uses (the Label / Receipt switch).
  const labelPrinter = hub.forRole('label') ?? idle;
  const receiptPrinter = hub.forRole('receipt') ?? idle;
  const printer = mode === 'label' ? labelPrinter : receiptPrinter;
  const settings = printer.settings;
  // Printed numbers follow the decimal setting synchronously before child previews render.
  setDecimalComma(settings.decimalComma);
  // Settings only offer the printers for the current mode.
  const modePrinters = hub.list().filter((e) => e.role === mode || e.role === 'both');
  const editId = editingId && modePrinters.some((e) => e.id === editingId) ? editingId : (hub.idFor(mode) ?? '');
  const supported = isWebUsbSupported();
  useLanguage(); // re-render all text when the language changes

  const notify = (text: string, kind: NoticeKind = 'info') => {
    if (kind === 'error') logError(text);
    setNotice({ text, kind });
  };

  // Messages go away by themselves; errors stay longer so they can be read.
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), notice.kind === 'error' ? 12000 : 6000);
    return () => clearTimeout(id);
  }, [notice]);
  const refreshConnection = () => {
    setConnected(printer.connected);
    setDeviceName(printer.deviceName);
  };

  // Printers report their own disconnects through the hub: say which one, and show the new state.
  useEffect(
    () =>
      hub.subscribe((event) => {
        bump();
        if (event.type === 'disconnect') {
          notify(`${event.name} was disconnected. Check its USB cable, then connect it again.`, 'error');
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hub],
  );
  useEffect(() => {
    refreshConnection();
  }, [printer, version]);
  useEffect(() => {
    setStatus(NO_STATUS);
  }, [printer]);

  const [historyVersion, bumpHistory] = useReducer((n: number) => n + 1, 0);
  useEffect(() => subscribeHistory(bumpHistory), []);
  const historyCount = useMemo(
    () => loadHistory().filter((e) => (e.kind === 'receipt') === (mode === 'receipt')).length,
    [mode, historyVersion],
  );
  // The pages of the current mode, in menu order, for the Alt+number shortcuts.
  const pages = PAGE_ORDER.filter((id) => pageVisible(id, mode));
  const [search, setSearch] = useState('');
  const [welcomed, setWelcomed] = useState(() => {
    try {
      return localStorage.getItem('thermelo.welcomed') === 'yes';
    } catch {
      return true;
    }
  });
  const dismissWelcome = () => {
    setWelcomed(true);
    try {
      localStorage.setItem('thermelo.welcomed', 'yes');
    } catch {
      // Storage unavailable: the guide will show again next time.
    }
  };

  // Plugging the printer back in reconnects it without a button press (WebUSB connect event).
  useEffect(() => {
    const usb = (navigator as unknown as { usb?: EventTarget }).usb;
    if (!usb) return;
    const onConnect = () => {
      void hub
        .reconnectAll()
        .then((ids) => {
          if (ids.length === 0) return;
          bump();
          notify('Printer reconnected.', 'ok');
        })
        .catch(() => undefined);
    };
    usb.addEventListener('connect', onConnect);
    return () => usb.removeEventListener('connect', onConnect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hub]);

  // Alt+1 to Alt+8 jump to a page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        const page = PAGE_ORDER.filter((id) => pageVisible(id, mode))[Number(e.key) - 1];
        if (page) setTab(page);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  // Printing runs in this tab: hiding or closing it can stop the batch in progress.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && hub.list().some((e) => hub.printer(e.id)?.busy)) notify('A print is running. Keep this tab open until it finishes.', 'info');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printer]);

  // Printing over USB does not need the internet; say so when the connection drops.
  useEffect(() => {
    const onOffline = () => notify('You are offline. USB printing still works; pages that load from the internet will not.', 'info');
    const onOnline = () => notify('Back online.', 'ok');
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checkStatus = async () => {
    try {
      setStatus(await printer.readStatus());
    } catch (err) {
      setStatus(NO_STATUS);
      notify(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  useEffect(() => {
    if (!supported) return;
    void hub.reconnectAll().then(async (ids) => {
      bump();
      if (ids.length > 0) {
        notify('Printers found: they were connected before.', 'ok');
        await checkStatus();
      } else if (hub.list().some((e) => e.identity)) {
        notify('This browser no longer has access to your printers. Connect them again on the Printers page.', 'info');
      }
    });
    // Reconnect once on load; the Connect button asks the user for a new choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return startBridge({
      printerFor: (role, id) => (id ? (hub.printer(id) ?? null) : hub.forRole(role)),
      labelTemplates: () => loadLabelTemplates(),
      receiptTemplates: () => loadReceiptTemplates(),
      trustedOrigins: () => loadTrustedOrigins(),
      token: () => loadBridgeToken(),
      // With "Ask before embedded prints" on, the cashier confirms each print request here.
      confirm: (origin, type) =>
        !hub.list().some((e) => e.settings.confirmEmbedded) || window.confirm(`${origin} wants to print (${type}). Allow it?`),
      onActivity: (text) => setActivity((list) => [`${new Date().toLocaleTimeString()}  ${text}`, ...list].slice(0, 20)),
    });
  }, [hub]);

  const connect = async () => {
    const id = hub.idFor(mode);
    if (!id) {
      setTab('printers');
      notify(`Add a ${mode} printer on the Printers page first.`, 'info');
      return;
    }
    try {
      await hub.connect(id);
      refreshConnection();
      notify('Printer connected.', 'ok');
      await checkStatus();
    } catch (err) {
      if (err instanceof Error && err.name === 'NotFoundError') return; // the picker was closed
      const message = err instanceof Error ? err.message : String(err);
      notify(message, 'error');
      if (message.includes(DRIVER_ERROR)) setTab('settings');
    }
  };

  const disconnect = () => {
    const id = hub.idFor(mode);
    if (id) hub.disconnect(id);
    refreshConnection();
    setStatus(NO_STATUS);
    notify('Printer disconnected.', 'info');
  };

  const statusText = connected ? describeStatus(status) : 'Not connected';
  const statusClass = !connected ? 'idle' : status.responding && status.online && !status.paperOut && !status.coverOpen ? 'good' : status.responding ? 'warn' : 'idle';

  return (
    <div className="shell">
      <aside className="sidebar">
        <h1>Thermelo</h1>
        <input
          className="sidebar-search"
          placeholder="Find a page"
          aria-label="Find a page"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="sidebar-mode" role="group" aria-label="Working with">
          <span className="group">Working with</span>
          <div className="seg">
            <button className={mode === 'label' ? 'active' : ''} onClick={() => changeMode('label')}>
              Label
            </button>
            <button className={mode === 'receipt' ? 'active' : ''} onClick={() => changeMode('receipt')}>
              Receipt
            </button>
          </div>
        </div>
        {GROUPS.map((g) => {
          const query = search.trim().toLowerCase();
          const shown = g.tabs.filter((id) => pageVisible(id, mode) && t(`app.tab.${id}`).toLowerCase().includes(query));
          if (shown.length === 0) return null;
          return (
          <div key={g.id}>
            <div className="group">{t(`app.group.${g.id}`)}</div>
            {shown.map((id) => (
              <button
                key={id}
                className={tab === id ? 'active' : ''}
                onClick={() => setTab(id)}
                title={`Alt+${pages.indexOf(id) + 1}`}
              >
                {t(`app.tab.${id}`)}
                {id === 'history' && historyCount > 0 ? ` (${historyCount})` : ''}
              </button>
            ))}
          </div>
          );
        })}
        <div className="sidebar-printer">
          <span className="group">Printer</span>
          <div className={`printer-row ${connected ? 'on' : 'off'}`}>
            <svg className="printer-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
            <p className="status">
              {!supported && t('app.notSupported')}
              {supported && (connected ? t('app.connected', { name: deviceName ?? '' }) : t('app.noPrinter'))}
            </p>
          </div>
          {connected && (
            <p className="status">
              <span className={`badge ${statusClass}`}>{statusText}</span>{' '}
              {status.responding && status.paperLow && <span className="badge warn">Paper low</span>}
            </p>
          )}
          {connected && (
            <button onClick={() => void checkStatus()} title="Ask the printer for its status">
              {t('app.checkStatus')}
            </button>
          )}
          {connected ? (
            <button onClick={disconnect}>{t('app.disconnect')}</button>
          ) : (
            <button className="primary" disabled={!supported} onClick={() => void connect()}>
              {t('app.connect')}
            </button>
          )}
        </div>
      </aside>

      <div className="main-col">
        {!welcomed && (
          <div className="welcome">
            <div>
              <h2>Welcome to Thermelo</h2>
              <ol>
                <li>Connect the printer with <b>Connect printer</b> in the left menu. Chrome or Edge is needed.</li>
                <li>Choose <b>Label</b> or <b>Receipt</b> at the top of the menu. The menu and settings then show only that kind.</li>
                <li>Print a test from <b>Test &amp; calibration</b> to check the printer and the paper.</li>
              </ol>
            </div>
            <button onClick={dismissWelcome}>Got it</button>
          </div>
        )}
        {settings.dryRun && (
          <div className="dry-badge">Dry run is on: jobs are recorded but nothing is sent to the printer. Turn it off in Settings.</div>
        )}
        {supported && !connected && !settings.dryRun && <div className="callout">{t('app.callout')}</div>}

        {notice && (
          <div className={`notice ${notice.kind}`} onClick={() => setNotice(null)} role="status" aria-live="polite">
            {notice.text}
          </div>
        )}

        <h2 className="page-title">{t(`app.tab.${tab}`)}</h2>
        <main>
          {tab === 'test' && <TestPanel printer={printer} settings={settings} notify={notify} mode={mode} />}
          {tab === 'manual' && <ManualPanel printer={printer} labelTemplates={labelTemplates} notify={notify} mode={mode} />}
          {/* Kept mounted, so a running job and the loaded file survive a visit to another page. */}
          <div hidden={tab !== 'excel'}>
            <ExcelPanel printer={labelPrinter} labelTemplates={labelTemplates} notify={notify} />
          </div>
          {tab === 'labels' && (
            <LabelDesigner templates={labelTemplates} notify={notify} onSaved={() => setLabelTemplates(loadLabelTemplates())} />
          )}
          {tab === 'receipts' && (
            <ReceiptDesigner templates={receiptTemplates} notify={notify} onSaved={() => setReceiptTemplates(loadReceiptTemplates())} />
          )}
          {tab === 'history' && <HistoryPanel printers={{ label: labelPrinter, receipt: receiptPrinter }} notify={notify} mode={mode} />}
          {tab === 'printers' && <PrintersPanel key={mode} hub={hub} notify={notify} mode={mode} />}
          {tab === 'settings' && (
            <>
              {editId ? (
                <div className="printer-picker">
                  <label>
                    Settings for
                    <select value={editId} onChange={(e) => setEditingId(e.target.value)}>
                      {modePrinters.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : (
                <div className="callout">No {mode} printer is set up, so these settings are not saved. Add one on the Printers page.</div>
              )}
              <SettingsPanel
                key={`${mode}-${editId}`}
                printer={hub.printer(editId) ?? idle}
                settings={hub.get(editId)?.settings ?? DEFAULT_SETTINGS}
                onChange={(next) => hub.setSettings(editId, next)}
                notify={notify}
                mode={mode}
              />
            </>
          )}
          {tab === 'embed' && <EmbedPanel notify={notify} activity={activity} />}
        </main>
      </div>
    </div>
  );
}
