import { CloneError } from './errors';

/** One label to print. `copies` is how many times it is printed. */
export interface LabelJobItem {
  readonly draw: () => Promise<HTMLCanvasElement>;
  readonly copies: number;
}

/** What a job prints with. The printer satisfies this. */
export interface LabelSink {
  printLabels(canvases: readonly HTMLCanvasElement[], copies?: number, title?: string): Promise<void>;
}

export type JobStatus = 'ready' | 'running' | 'paused' | 'done' | 'failed' | 'cancelled';

export interface JobState {
  readonly status: JobStatus;
  readonly title: string;
  /** Labels to print, counting copies. */
  readonly total: number;
  /** Labels already printed. A failed or paused job resumes from here. */
  readonly done: number;
  readonly error?: string;
  /** Rough time left, from the speed of this run so far. Undefined until a few labels are done. */
  readonly etaSeconds?: number;
}

/** A readable time: "45 s", "12 min", "1 h 5 min". */
export function formatEta(seconds: number): string {
  if (seconds < 60) return `${Math.max(1, Math.ceil(seconds))} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

const RETRY_DELAY_MS = 1000;

/**
 * Prints many labels in batches. Between batches the job can be paused, cancelled or resumed. If
 * a batch fails, the job stops with its progress kept, and `resume()` continues from there.
 */
export class LabelJob {
  private readonly units: Array<() => Promise<HTMLCanvasElement>> = [];
  // Drawn one label at a time and not kept: a 1000-label job never holds 1000 pictures.
  private state: JobState;
  private stopRequested = false;
  private pauseRequested = false;
  private running = false;
  private readonly onChange: ((state: JobState) => void) | undefined;

  constructor(
    items: readonly LabelJobItem[],
    private readonly sink: LabelSink,
    title: string,
    private readonly batchSize = 10,
    onChange?: (state: JobState) => void,
  ) {
    for (const item of items) {
      for (let c = 0; c < item.copies; c++) this.units.push(item.draw);
    }
    this.state = { status: 'ready', title, total: this.units.length, done: 0 };
    this.onChange = onChange;
  }

  get snapshot(): JobState {
    return this.state;
  }

  /** Starts (or restarts from the beginning when nothing was printed yet). */
  async start(): Promise<void> {
    if (this.running) return;
    this.state = { ...this.state, done: 0, error: undefined };
    await this.run();
  }

  /** Continues a paused or failed job from its last printed label. */
  async resume(): Promise<void> {
    if (this.running) return;
    this.state = { ...this.state, error: undefined };
    await this.run();
  }

  /** Stops after the current batch. */
  pause(): void {
    this.pauseRequested = true;
  }

  /** Stops for good after the current batch. */
  cancel(): void {
    this.stopRequested = true;
    // A paused or failed job has no loop to notice the request, so it is cancelled here.
    if (!this.running && this.state.status !== 'done') this.set({ status: 'cancelled' });
  }

  private set(next: Partial<JobState>): void {
    this.state = { ...this.state, ...next };
    this.onChange?.(this.state);
  }

  /** Sends one batch; if it fails, waits a moment and sends it once more before giving up. */
  private async printWithRetry(canvases: HTMLCanvasElement[], title: string): Promise<void> {
    try {
      await this.sink.printLabels(canvases, 1, title);
    } catch (err) {
      // The batch printed here and only a clone failed: sending it again would print it twice.
      if (err instanceof CloneError) throw err;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      await this.sink.printLabels(canvases, 1, `${title} (retry)`);
    }
  }

  private async run(): Promise<void> {
    this.running = true;
    const runStart = Date.now();
    const doneAtStart = this.state.done;
    this.stopRequested = false;
    this.pauseRequested = false;
    this.set({ status: 'running' });
    try {
      const batches = Math.ceil(this.units.length / this.batchSize);
      while (this.state.done < this.units.length) {
        if (this.stopRequested) {
          this.set({ status: 'cancelled' });
          return;
        }
        if (this.pauseRequested) {
          this.set({ status: 'paused' });
          return;
        }
        const start = this.state.done;
        const slice = this.units.slice(start, start + this.batchSize);
        const canvases: HTMLCanvasElement[] = [];
        for (const draw of slice) canvases.push(await draw());
        const batchNo = Math.floor(start / this.batchSize) + 1;
        try {
          await this.printWithRetry(canvases, `${this.state.title} (batch ${batchNo} of ${batches})`);
        } catch (err) {
          if (err instanceof CloneError) this.set({ done: start + slice.length });
          throw err;
        }
        const done = start + slice.length;
        const printedThisRun = done - doneAtStart;
        const perLabel = (Date.now() - runStart) / 1000 / printedThisRun;
        this.set({ done, etaSeconds: printedThisRun >= 3 ? perLabel * (this.units.length - done) : undefined });
      }
      this.set({ status: 'done' });
    } catch (err) {
      this.set({ status: 'failed', error: err instanceof Error ? err.message : String(err) });
    } finally {
      this.running = false;
    }
  }
}
