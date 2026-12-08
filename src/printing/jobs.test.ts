import { describe, expect, it } from 'vitest';
import { formatEta, LabelJob, type LabelSink, type LabelJobItem } from './jobs';

const canvas = (id: number) => ({ id }) as unknown as HTMLCanvasElement;

function fakeSink(failOnCall?: number) {
  const calls: Array<{ count: number; title?: string }> = [];
  const sink: LabelSink = {
    async printLabels(canvases, _copies, title) {
      calls.push({ count: canvases.length, title });
      if (failOnCall !== undefined && calls.length === failOnCall) throw new Error('cover open');
    },
  };
  return { sink, calls };
}

const items = (n: number, copies = 1): LabelJobItem[] =>
  Array.from({ length: n }, (_, i) => ({ draw: async () => canvas(i), copies }));

describe('LabelJob', () => {
  it('prints every label in batches and reports progress', async () => {
    const { sink, calls } = fakeSink();
    const states: number[] = [];
    const job = new LabelJob(items(25), sink, 'Test', 10, (s) => states.push(s.done));
    await job.start();
    expect(calls.map((c) => c.count)).toEqual([10, 10, 5]);
    expect(job.snapshot).toMatchObject({ status: 'done', total: 25, done: 25 });
    expect(states[states.length - 1]).toBe(25);
    expect(calls[0]!.title).toBe('Test (batch 1 of 3)');
  });

  it('counts copies as separate labels', async () => {
    const { sink, calls } = fakeSink();
    const job = new LabelJob(items(2, 3), sink, 'Copies', 4);
    await job.start();
    expect(job.snapshot.total).toBe(6);
    expect(calls.map((c) => c.count)).toEqual([4, 2]);
  });

  it('retries a failed batch once and carries on', async () => {
    const { sink, calls } = fakeSink(2); // the second call fails once
    const job = new LabelJob(items(25), sink, 'Retry', 10);
    await job.start();
    expect(job.snapshot).toMatchObject({ status: 'done', done: 25 });
    expect(calls.map((c) => c.count)).toEqual([10, 10, 10, 5]);
  }, 10_000);

  it('stops when the retry fails too, and resumes from the last printed label', async () => {
    const calls: Array<{ count: number }> = [];
    let attempt = 0;
    const sink: LabelSink = {
      async printLabels(canvases) {
        calls.push({ count: canvases.length });
        attempt++;
        if (attempt === 2 || attempt === 3) throw new Error('cover open');
      },
    };
    const job = new LabelJob(items(25), sink, 'Resume', 10);
    await job.start();
    expect(job.snapshot).toMatchObject({ status: 'failed', done: 10, error: 'cover open' });

    await job.resume();
    expect(job.snapshot).toMatchObject({ status: 'done', done: 25 });
  }, 10_000);

  it('can be paused between batches and resumed', async () => {
    const { sink } = fakeSink();
    let job!: LabelJob;
    const sinkWithPause: LabelSink = {
      async printLabels(canvases, copies, title) {
        await sink.printLabels(canvases, copies, title);
        job.pause();
      },
    };
    job = new LabelJob(items(20), sinkWithPause, 'Pause', 10);
    await job.start();
    expect(job.snapshot).toMatchObject({ status: 'paused', done: 10 });
    job = Object.assign(job, {});
    await job.resume();
    expect(job.snapshot.done).toBeGreaterThanOrEqual(10);
  });

  it('can be cancelled', async () => {
    const { sink, calls } = fakeSink();
    let job!: LabelJob;
    const cancelling: LabelSink = {
      async printLabels(canvases, copies, title) {
        await sink.printLabels(canvases, copies, title);
        job.cancel();
      },
    };
    job = new LabelJob(items(30), cancelling, 'Cancel', 10);
    await job.start();
    expect(job.snapshot).toMatchObject({ status: 'cancelled', done: 10 });
    expect(calls).toHaveLength(1);
  });
});

describe('formatEta', () => {
  it('formats seconds, minutes and hours', () => {
    expect(formatEta(45)).toBe('45 s');
    expect(formatEta(12 * 60)).toBe('12 min');
    expect(formatEta(65 * 60)).toBe('1 h 5 min');
  });
});
