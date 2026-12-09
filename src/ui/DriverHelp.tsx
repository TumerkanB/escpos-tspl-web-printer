import { Section } from './shared';

/** Steps to give the printer the WinUSB driver, which the browser needs to open it. */
export function DriverHelp() {
  return (
    <Section title="Driver setup (Windows)">
      <p className="hint">
        The browser can only open a USB printer that uses the WinUSB driver. If connecting fails with "could not be opened",
        follow these steps once per computer.
      </p>
      <ol>
        <li>
          Download <a href="https://zadig.akeo.ie/" target="_blank" rel="noreferrer">Zadig</a> and run it (approve the
          administrator prompt).
        </li>
        <li>Turn the printer on and connect it with USB.</li>
        <li>In Zadig open <b>Options → List All Devices</b>.</li>
        <li>Choose your printer in the list (the PT260 used for this project has the ID <code>28E9 0289</code>).</li>
        <li>Set the driver to <b>WinUSB</b> and click <b>Replace Driver</b>. Wait for "installed successfully".</li>
        <li>Come back here, click <b>Connect printer</b> and pick the printer.</li>
      </ol>
      <p className="hint">
        After this, Windows no longer lists the printer in its printer list. Only this tool and other WebUSB apps can use it.
        To go back, use Device Manager and reinstall the printer's own driver.
      </p>
    </Section>
  );
}
