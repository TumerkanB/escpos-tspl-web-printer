import { useEffect, useMemo, useState } from 'react';
import { ThermalPrinter, loadSettings, type PrinterSettings } from './printing/printer';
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
import { loadHistory } from './data/history';

type Tab = 'test' | 'manual' | 'excel' | 'labels' | 'receipts' | 'history' | 'settings' | 'embed';

/** Page order for the Alt+1 to Alt+8 shortcuts. */
const PAGE_ORDER: Tab[] = ['test', 'manual', 'excel', 'labels', 'receipts', 'history', 'settings', 'embed'];

const GROUPS: Array<{ id: string; tabs: Tab[] }> = [
  { id: 'print', tabs: ['test', 'manual', 'excel'] },
  { id: 'design', tabs: ['labels', 'receipts'] },
  { id: 'history', tabs: ['history'] },
  { id: 'setup', tabs: ['settings', 'embed'] },
];

const DRIVER_ERROR = 'could not be opened';

export function App() {
  const printer = useMemo(() => new ThermalPrinter(), []);
  const [settings, setSettings] = useState<PrinterSettings>(loadSettings);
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
    try {
      localStorage.setItem('thermelo.mode', next);
    } catch {
      // Storage unavailable: the choice lasts for this page only.
    }
  };
  const supported = isWebUsbSupported();
  useLanguage(); // re-render all text when the language changes

  const notify = (text: string, kind: NoticeKind = 'info') => setNotice({ text, kind });

  // Messages go away by themselves; errors stay longer so they can be read.
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), notice.kind === 'error' ? 12000 : 6000);
    return () => clearTimeout(id);
  }, [notice]);

  // Printed numbers follow the decimal setting everywhere.
  useEffect(() => {
    setDecimalComma(settings.decimalComma);
  }, [settings.decimalComma]);
  const refreshConnection = () => {
    setConnected(printer.connected);
    setDeviceName(printer.deviceName);
  };

  // A cable pulled out or the printer switched off: say so and clear the status.
  useEffect(() => {
    printer.onDisconnect = () => {
      refreshConnection();
      setStatus(NO_STATUS);
      notify('The printer was disconnected. Check the USB cable, then press Connect printer.', 'error');
    };
    return () => {
      printer.onDisconnect = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printer]);

  const historyCount = loadHistory().length;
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
      if (printer.connected) return;
      void printer
        .reconnect()
        .then(async (found) => {
          if (!found) return;
          refreshConnection();
          notify('Printer reconnected.', 'ok');
          await checkStatus();
        })
        .catch(() => undefined);
    };
    usb.addEventListener('connect', onConnect);
    return () => usb.removeEventListener('connect', onConnect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printer]);

  // Alt+1 to Alt+8 jump to a page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && /^[1-8]$/.test(e.key)) {
        e.preventDefault();
        setTab(PAGE_ORDER[Number(e.key) - 1]!);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Printing runs in this tab: hiding or closing it can stop the batch in progress.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && printer.busy) notify('A print is running. Keep this tab open until it finishes.', 'info');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [printer]);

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
    void printer.reconnect().then(async (found) => {
      refreshConnection();
      if (found) {
        notify('Printer found: it was connected before.', 'ok');
        await checkStatus();
      }
    });
    // Reconnect once on load; the Connect button asks the user for a new choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return startBridge({
      printer,
      labelTemplates: () => loadLabelTemplates(),
      receiptTemplates: () => loadReceiptTemplates(),
      trustedOrigins: () => loadTrustedOrigins(),
      token: () => loadBridgeToken(),
      // With "Ask before embedded prints" on, the cashier confirms each print request here.
      confirm: (origin, type) => !loadSettings().confirmEmbedded || window.confirm(`${origin} wants to print (${type}). Allow it?`),
      onActivity: (text) => setActivity((list) => [`${new Date().toLocaleTimeString()}  ${text}`, ...list].slice(0, 20)),
    });
  }, [printer]);

  const connect = async () => {
    try {
      await printer.connect();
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
    printer.disconnect();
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
        <div className="sidebar-mode" role="group" aria-label="Show settings for">
          <span className="group">Show settings for</span>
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
          const shown = g.tabs.filter((id) => t(`app.tab.${id}`).toLowerCase().includes(query));
          if (shown.length === 0) return null;
          return (
          <div key={g.id}>
            <div className="group">{t(`app.group.${g.id}`)}</div>
            {shown.map((id) => (
              <button
                key={id}
                className={tab === id ? 'active' : ''}
                onClick={() => setTab(id)}
                title={`Alt+${PAGE_ORDER.indexOf(id) + 1}`}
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
                <li>Choose <b>Label</b> or <b>Receipt</b> at the top of the menu, so you see the settings for the paper you use.</li>
                <li>Print a test from <b>Test &amp; calibration</b> to check the printer and the paper.</li>
              </ol>
            </div>
            <button onClick={dismissWelcome}>Got it</button>
          </div>
        )}
        {settings.dryRun && (
          <div className="dry-badge">Dry run is on: jobs are recorded but nothing is sent to the printer. Turn it off in Settings.</div>
        )}
        {supported && !connected && <div className="callout">{t('app.callout')}</div>}

        {notice && (
          <div className={`notice ${notice.kind}`} onClick={() => setNotice(null)} role="status" aria-live="polite">
            {notice.text}
          </div>
        )}

        <h2 className="page-title">{t(`app.tab.${tab}`)}</h2>
        <main>
          {tab === 'test' && <TestPanel printer={printer} settings={settings} notify={notify} mode={mode} />}
          {tab === 'manual' && <ManualPanel printer={printer} labelTemplates={labelTemplates} notify={notify} mode={mode} />}
          {tab === 'excel' && <ExcelPanel printer={printer} labelTemplates={labelTemplates} notify={notify} />}
          {tab === 'labels' && (
            <LabelDesigner templates={labelTemplates} notify={notify} onSaved={() => setLabelTemplates(loadLabelTemplates())} />
          )}
          {tab === 'receipts' && (
            <ReceiptDesigner templates={receiptTemplates} notify={notify} onSaved={() => setReceiptTemplates(loadReceiptTemplates())} />
          )}
          {tab === 'history' && <HistoryPanel printer={printer} notify={notify} />}
          {tab === 'settings' && (
            <SettingsPanel printer={printer} settings={settings} onChange={setSettings} notify={notify} mode={mode} />
          )}
          {tab === 'embed' && <EmbedPanel notify={notify} activity={activity} />}
        </main>
      </div>
    </div>
  );
}
