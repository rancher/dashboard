/**
 * Clocks that make a spec's own time and randomness reproducible between generate and integration modes.
 *
 * - The spec window's `Date` stands still at the clock the record/replay server gives each scope (the spec's load, its
 *   hooks and each test), moving 1ms after each run of code that read it. Reads in one run agree, as they would on a
 *   real clock, and later runs read later values. `Math.random` is seeded from the same clock.
 *   Names a spec builds from either (`e2e-test-${ Date.now() }`) are then the same when replayed as when recorded.
 * - In integration mode the app's `Date` runs on the recorded timeline, the scope's recorded clock plus the time since
 *   the scope started, so what the app works out from recorded timestamps matches what it worked out when recorded.
 */

type DateConstructor = typeof Date;

const ORIGINAL = Symbol.for('e2e-mode-original-date');

const seeded = (seed: number) => {
  let state = (seed >>> 0) || 1;

  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;

    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * Replace a window's `Date` with one whose current time is `now()`. Dates made from arguments are left alone
 */
const replaceDate = (win: Window & typeof globalThis, now: () => number) => {
  const RealDate: DateConstructor = (win.Date as any)[ORIGINAL] || win.Date;

  function E2EDate(this: any, ...args: any[]) {
    if (!new.target) {
      return new RealDate(now()).toString();
    }

    return args.length ? new (RealDate as any)(...args) : new RealDate(now());
  }

  E2EDate.prototype = RealDate.prototype;
  E2EDate.now = now;
  E2EDate.parse = RealDate.parse;
  E2EDate.UTC = RealDate.UTC;
  (E2EDate as any)[ORIGINAL] = RealDate;
  win.Date = E2EDate as unknown as DateConstructor;

  return RealDate;
};

export class SpecClock {
  private next?: number;
  private ticking = false;
  private random?: () => number;
  private offset = 0;
  private readonly realNow: () => number;

  constructor(private readonly win: Window & typeof globalThis, private readonly integration: boolean) {
    const RealDate = replaceDate(win, () => this.now());
    const realRandom = win.Math.random.bind(win.Math);

    this.realNow = () => RealDate.now();
    win.Math.random = () => (this.random ? this.random() : realRandom());
  }

  /**
   * Start a scope at `clock`, the milliseconds since the epoch the server gave it
   */
  set(clock?: number) {
    if (typeof clock !== 'number' || !Number.isFinite(clock)) {
      return;
    }

    this.next = clock;
    this.random = seeded(clock);
    this.offset = clock - this.realNow();
  }

  now(): number {
    if (this.next === undefined) {
      return this.realNow();
    }

    if (!this.ticking) {
      const read = this.next;

      this.ticking = true;
      this.win.queueMicrotask(() => {
        this.ticking = false;
        if (this.next === read) {
          this.next++;
        }
      });
    }

    return this.next;
  }

  /**
   * Put an app window on the recorded timeline (integration mode only)
   */
  app(win: Window & typeof globalThis) {
    if (this.integration) {
      replaceDate(win, () => this.realNow() + this.offset);
    }
  }
}
