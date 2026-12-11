/**
 * How the e2e tests reach a backend. Set with the `TEST_MODE` env var.
 *
 * - `full`        - the tests run against a real Rancher (the default)
 * - `generate`    - as `full`, but every request and response of a passing test is recorded to HAR files
 * - `integration` - no Rancher runs at all, every request is answered from the recorded HAR files
 */
export type E2EMode = 'full' | 'generate' | 'integration';

export const E2E_MODES: E2EMode[] = ['full', 'generate', 'integration'];

/**
 * The name of the scope requests made by a spec's root `before` hooks are recorded in
 */
export const BEFORE_ALL_SCOPE = 'before all';

/**
 * The record/replay server's control requests, `POST <origin>/<path>/<action>`, which tell it which spec and test is
 * running. They are not recorded
 */
export const E2E_MODE_CONTROL_PATH = '__e2e-mode';

/**
 * The scope a spec's module code (what runs before its first hook) gets its clock from
 */
export const SPEC_LOAD_SCOPE = 'spec load';

/**
 * The start of the error message integration mode sends for a request it has no recording of. The request's method and
 * path follow
 */
export const NO_RECORDING = 'e2e integration mode has no recording of';

export type E2EModeControlAction = 'spec-load' | 'spec-start' | 'test-start' | 'test-end' | 'spec-end';

export interface E2EModeControl {
  spec: string;
  /** The test's titles, outermost first, joined with ' > ' (test-start and test-end) */
  title?: string;
  /** Whether the test passed (test-end) */
  passed?: boolean;
}

export interface E2EModeControlResult {
  /**
   * The time, in milliseconds since the epoch, the spec's own clock reads from this point on (see `SpecClock`). Recorded
   * in generate mode and replayed in integration mode, so names the spec builds from it are the same in both
   */
  clock?: number;
}

export interface E2EModeTestEndResult extends E2EModeControlResult {
  /**
   * Requests that had no recording to replay (integration mode only)
   */
  misses: string[];
}
