import { useState } from 'react';
import { CHANNEL } from '../bridge/bridge';
import { generateToken, loadBridgeToken, loadTrustedOrigins, saveBridgeToken, saveTrustedOrigins } from '../data/store';
import { Section, SubTabs } from './shared';
import type { Notify } from './types';

/** Trusted sites and the shared secret for the embedded API, and how to connect to it. */
export function EmbedPanel({ notify, activity }: { notify: Notify; activity: string[] }) {
  const [origins, setOrigins] = useState(() => loadTrustedOrigins().join('\n'));
  const [token, setToken] = useState(() => loadBridgeToken() ?? '');
  const [showToken, setShowToken] = useState(false);
  const exampleToken = token || 'YOUR-SHARED-SECRET';

  const saveOrigins = () => {
    const list = origins.split('\n').map((o) => o.trim()).filter(Boolean);
    saveTrustedOrigins(list);
    notify(list.length ? `${list.length} trusted site(s) saved.` : 'No sites are trusted now: embedded printing is off.', 'ok');
  };
  const saveToken = () => {
    saveBridgeToken(token.trim() || null);
    notify(token.trim() ? 'Shared secret saved. Requests must include it.' : 'Shared secret removed. Requests need no secret.', 'ok');
  };

  const example = `<!-- In the host page: this tool runs in a frame and receives print requests -->
<iframe id="printer" src="https://YOUR-TOOL-ADDRESS/" allow="usb" title="Printer"></iframe>

<script>
  const frame = document.getElementById('printer').contentWindow;
  const token = '${exampleToken}';
  let next = 0;
  function send(message) {
    return new Promise((resolve) => {
      const id = String(++next);
      const onReply = (event) => {
        if (event.data?.channel !== '${CHANNEL}' || event.data.id !== id) return;
        window.removeEventListener('message', onReply);
        resolve(event.data);
      };
      window.addEventListener('message', onReply);
      frame.postMessage({ channel: '${CHANNEL}', id, token, ...message }, '*');
    });
  }

  // Receipt (uses the receipt design with the first id by default)
  send({ type: 'print-receipt', receipt: { businessName: 'SAMPLE STORE', total: '12.50', items: [], payments: [] } });

  // Labels (uses the first label design by default)
  send({ type: 'print-labels', labels: [{ name: 'Coffee', code: '000123', price: '2.50' }], copies: 2 });
</script>`;

  return (
    <SubTabs
      tabs={[
        {
          id: 'security',
          label: 'Secret & sites',
          content: (
            <>
          <Section title="Shared secret">
            <p className="hint">
              Optional. When set, every print request must include this secret, so a page on a trusted site without the secret
              cannot print. Give the secret only to the host app.
            </p>
            <div className="row">
              <input type={showToken ? 'text' : 'password'} value={token} onChange={(e) => setToken(e.target.value)} placeholder="No secret set" style={{ minWidth: 260 }} />
              <button onClick={() => setShowToken((v) => !v)}>{showToken ? 'Hide' : 'Show'}</button>
              <button onClick={() => setToken(generateToken())}>Generate</button>
              <button className="primary" onClick={saveToken}>Save secret</button>
            </div>
          </Section>
          <Section title="Trusted sites">
            <p className="hint">
              Another app can print through this tool: it places this page in an iframe with <code>allow="usb"</code> and sends
              print requests with <code>postMessage</code>. The printer must be connected in this page. Only the sites listed
              here can print, one per line, e.g. <code>https://pos.example.com</code>.
            </p>
            <textarea rows={5} value={origins} onChange={(e) => setOrigins(e.target.value)} placeholder="https://pos.example.com" />
            <div className="row">
              <button className="primary" onClick={saveOrigins}>
                Save trusted sites
              </button>
            </div>
          </Section>
            </>
          ),
        },
        {
          id: 'example',
          label: 'Example',
          content: (
            <>
          <Section title="Example for the host page">
            <pre>{example}</pre>
          </Section>
            </>
          ),
        },
        {
          id: 'activity',
          label: 'Recent requests',
          content: (
            <>
          <Section title="Recent embedded requests">
            {activity.length === 0 ? <p className="hint">None yet.</p> : <ul>{activity.map((a, i) => <li key={i}>{a}</li>)}</ul>}
          </Section>
            </>
          ),
        },
      ]}
    />
  );
}
