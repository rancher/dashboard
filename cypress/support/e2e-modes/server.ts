/* eslint-disable no-console */
import * as fs from 'fs';
import * as http from 'http';
import * as https from 'https';
import * as path from 'path';
import { Duplex } from 'stream';
import { RawData, WebSocket, WebSocketServer } from 'ws';
import {
  BEFORE_ALL_SCOPE, E2E_MODE_CONTROL_PATH, E2EModeControl, E2EModeControlAction, E2EModeControlResult, E2EModeTestEndResult, NO_RECORDING,
  SPEC_LOAD_SCOPE
} from './modes';
import {
  emptyHar, Har, HAR_VERSION, HarEntry, HarNameValue, HarWebSocketMessage, RecordingStore
} from './recordings';

export interface RecordReplayServerOptions {
  mode: 'generate' | 'integration';
  /** Where the tests reach this server, e.g. https://127.0.0.1.sslip.io:8443 */
  origin: string;
  /** The Rancher to forward requests to (generate mode) */
  upstream?: string;
  store: RecordingStore;
  /** The recordings to write to (generate) or to replay first (integration) */
  set: string;
  /** A dashboard build to serve /dashboard/ from. Without one, generate mode forwards /dashboard/ to the upstream Rancher */
  distDir?: string;
  /** A local dev server (e.g. `yarn dev` at https://localhost:8005) to proxy /dashboard/ to when distDir is not set */
  devServerUrl?: string;
  key: Buffer;
  cert: Buffer;
}

interface Recorded {
  entry: HarEntry;
  body?: Buffer;
}

interface RecordedSocket {
  url: URL;
  scope: Scope;
  entry: HarEntry;
  openedAt: number;
}

const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];
const PREFERENCE_SAVES = [/^\/v1\/userpreferences/, /^\/v3\/preferences/];
// Asked for by every page load to learn who is signed in, and changes nothing
const SELF_USER = '/v1/ext.cattle.io.selfuser';
// The first request each page load of the dashboard makes
const PAGE_LOAD = '/rancherversion';
const EPOCH_MS = /(?<!\d)1[5-9]\d{11,}(?!\d)/g;
const DYNAMIC_TOKEN = /(?<!\d)1[5-9]\d{11,}(?!\d)|\bc-m-[a-z0-9]{8}\b/g;
const HELM_OPERATION_PATH = /^(\/v1\/catalog\.cattle\.io\.operations\/[^/]+\/)(helm-operation-[a-z0-9]+)/;
const HOP_BY_HOP = ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade'];
const NOT_FORWARDED = [...HOP_BY_HOP, 'host', 'accept-encoding', 'if-none-match', 'if-modified-since'];
const NOT_REPLAYED = [...HOP_BY_HOP, 'content-length', 'content-encoding', 'date'];
const NOT_RECORDED = [
  ...NOT_REPLAYED, 'content-security-policy', 'x-content-type-options', 'strict-transport-security', 'expires', 'audit-id',
  'x-kubernetes-pf-flowschema-uid', 'x-kubernetes-pf-prioritylevel-uid'
];
const TEXT = /json|javascript|text|html|xml|yaml|svg/;
const MAX_TEXT = 1024 * 1024;
const MAX_FRAME_DELAY = 1500;
const MAX_HELD = 3;
const MAX_ORDER_WAIT = 500;
// How long a read waits for the preference save it was recorded after, and how many reads wait at once: each holds one
// of the browser's few connections to the server, which the save itself needs
const MAX_WRITE_WAIT = 1000;
const MAX_WRITE_HOLDS = 2;
// The app applies the resource changes a socket brings in a batch once a second
const CHANGES_APPLIED = 1200;
// A change a socket brought this soon after a write of the test's may not have been applied by the recorded page when
// the test looked at what the write's own answer showed, and how long the replay holds such a change back at most
const WRITE_ECHO = 1000;
const MAX_ECHO_HOLD = 1200;
// How long a change to a type the recorded page was watching waits for the replayed page to watch it
const MAX_WATCH_WAIT = 3000;
const MAX_ATTEMPTS = 5;
const PING_INTERVAL = 10000;
const ANSWERED_FRAMES = ['ping', 'resource.start', 'resource.stop', 'resource.error'];
const WATCH_FIELDS = ['resourceType', 'id', 'namespace', 'selector', 'mode', 'debounceMs'];
const WATCH_IDENTITY = ['id', 'namespace', 'selector', 'mode'];
const REPLAY_LOG = process.env.TEST_REPLAY_LOG === 'true';
const SOCKET = 'WS';
const UNSCOPED = 'unscoped';
const AFTER_PREFIX = 'after: ';
const SOCKET_CONTINUED = 'WS+';
const CLOCK_GAP = 1000;

const ASSET_TYPES: { [ext: string]: string } = {
  '.html':  'text/html; charset=utf-8',
  '.js':    'application/javascript; charset=utf-8',
  '.mjs':   'application/javascript; charset=utf-8',
  '.css':   'text/css; charset=utf-8',
  '.map':   'application/json',
  '.json':  'application/json',
  '.svg':   'image/svg+xml',
  '.png':   'image/png',
  '.gif':   'image/gif',
  '.jpg':   'image/jpeg',
  '.jpeg':  'image/jpeg',
  '.webp':  'image/webp',
  '.ico':   'image/x-icon',
  '.woff':  'font/woff',
  '.woff2': 'font/woff2',
  '.ttf':   'font/ttf',
  '.eot':   'application/vnd.ms-fontobject',
  '.txt':   'text/plain; charset=utf-8',
};

const isMutation = (method: string, pathname: string) => !SAFE_METHODS.includes(method) && pathname !== SELF_USER && !PREFERENCE_SAVES.some((r) => r.test(pathname));
const isText = (mimeType: string) => TEXT.test(mimeType);
const decode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch (e) {
    return text;
  }
};
// `sockId` counts the sockets a page has opened, so it changes with the order they open in
const keyFor = (method: string, pathAndQuery: string) => `${ method } ${ decode(pathAndQuery).replace(EPOCH_MS, '{ts}').replace(/[?&]revision=\d+/, '').replace(/[?&]sockId=\d+/, '') }`;
const pathKey = (method: string, pathAndQuery: string) => keyFor(method, pathAndQuery.split('?')[0]);
const queryOf = (pathAndQuery: string) => (pathAndQuery.split('?')[1] || '').split('&').filter((p) => !!p).map((p) => decode(p).replace(EPOCH_MS, '{ts}'));
const pathOf = (url: string) => {
  const u = new URL(url);

  return `${ u.pathname }${ u.search }`;
};
const DISPLAY_KEYS = ['_id', 'links'];
const DISPLAY_METADATA_KEYS = ['fields', 'relationships', 'state'];
const withoutDisplayKeys = (text: string): string => {
  try {
    const json = JSON.parse(text);

    if (json?.constructor !== Object) {
      return text;
    }
    DISPLAY_KEYS.forEach((k) => delete json[k]);
    if (json.metadata?.constructor === Object) {
      DISPLAY_METADATA_KEYS.forEach((k) => delete json.metadata[k]);
    }

    return JSON.stringify(json);
  } catch {
    return text;
  }
};
const {
  PLACEHOLDER, PLACEHOLDER_B64, scrubRequestBody, sourceHash
} = require('./mocks');
const writeBody = (text: string) => withoutDisplayKeys(scrubRequestBody(text)).replace(DYNAMIC_TOKEN, '{ts}');
const resourceType = (pathname: string) => /^(.*?\/v[13]\/[^/]+)/.exec(pathname)?.[1];
const isCollectionOf = (segment: string, type: string) => [type, `${ type }s`, `${ type }es`, type.replace(/y$/, 'ies')].includes(segment);
const startOf = (entry: HarEntry) => Date.parse(entry.startedDateTime);
const dynamicTokens = (text: string) => Array.from(text.matchAll(DYNAMIC_TOKEN)).map((m) => m[0]);
const toBuffer = (data: RawData): Buffer => (Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as Buffer));
// What the replay did lately, printed when a test fails even if TEST_REPLAY_LOG is off
const recentLog: string[] = [];
const RECENT_LOG_LINES = 800;
const remember = (line: string) => {
  recentLog.push(line);
  if (recentLog.length > RECENT_LOG_LINES) {
    recentLog.shift();
  }
};
const replayLog = (scope: Scope, message: string) => {
  const line = `+${ Date.now() - scope.startedAt }ms ${ message } (${ scope.name })`;

  remember(line);
  if (REPLAY_LOG) {
    console.log(`[e2e integration] ${ line }`);
  }
};
const frameSummary = (frame: HarWebSocketMessage) => {
  const json = frameJson(frame);

  return json ? [json.name, json.resourceType, json.data?.id].filter((v) => typeof v === 'string').join(' ') : `opcode ${ frame.opcode }`;
};
const CLOSE_OPCODE = 8;
const closeCode = (code: number) => ((!code || code === 1005 || code === 1006) ? 1000 : code);

type WriteAnswer = { id: string, state?: string };
const stateOf = (resource: any): string | undefined => resource?.state || resource?.metadata?.state?.name;
const frameJson = (frame: HarWebSocketMessage): any => {
  if (frame.opcode !== 1) {
    return undefined;
  }

  try {
    return JSON.parse(frame.data);
  } catch (e) {
    return undefined;
  }
};

const headerList = (headers: http.IncomingHttpHeaders, exclude: string[]): HarNameValue[] => {
  const list: HarNameValue[] = [];

  Object.entries(headers).forEach(([name, value]) => {
    if (value === undefined || exclude.includes(name.toLowerCase())) {
      return;
    }

    (Array.isArray(value) ? value : [value]).forEach((v) => list.push({ name, value: `${ v }` }));
  });

  return list;
};

const REVISION = '{revision}';

const canonicalBody = (entry: HarEntry, body: Buffer): Buffer => {
  if (!/json/.test(entry.response.content.mimeType)) {
    return body;
  }

  let text = body.toString('utf8');

  if (/\/schemas$/.test(new URL(entry.request.url).pathname)) {
    try {
      const json = JSON.parse(text);

      if (Array.isArray(json?.data)) {
        json.data.sort((a: any, b: any) => (`${ a?.id }` < `${ b?.id }` ? -1 : 1));
        text = JSON.stringify(json);
      }
    } catch (e) {}
  }

  const dataAt = text.indexOf('"data":[');
  const head = dataAt >= 0 ? text.substring(0, dataAt) : '';
  const revision = head.match(/"revision":"(\d+)"/);

  if (revision) {
    entry.response.content._revision = revision[1];
    text = `${ head.replace(revision[0], `"revision":"${ REVISION }"`) }${ text.substring(dataAt) }`;
  }

  return Buffer.from(text);
};

class Scope {
  readonly startedAt = Date.now();
  readonly recorded: Recorded[] = [];
  readonly misses: string[] = [];
  readonly served = new Map<string, number>();
  readonly writesReplayed = new Set<HarEntry>();
  readonly servedEntries = new Set<HarEntry>();
  readonly unsentFrames: string[] = [];
  readonly lastWrites = new Map<string, HarEntry>();
  /** The recorded time of the latest frame sent about each resource type */
  readonly frameTimes = new Map<string, number>();
  /** The recorded start of the latest of the scope's own requests it has answered */
  lastServed = -Infinity;
  /** The recorded starts of the scope's own requests, in order */
  requestStarts: number[] = [];
  readonly listeners = new Set<() => void>();
  readonly answered = new Set<HarEntry>();
  private readonly waiting = new Map<() => boolean, () => void>();
  readonly writes = new Map<string, number>();
  readonly writtenAt = new Map<string, number>();
  /** Recorded writes the replayed test was waited for and did not make */
  readonly skipped = new Set<string>();
  lastWrite?: { anchor: string, at: number };
  mutations = 0;
  closed = false;
  clock = 0;
  /** The recorded scope's writes, in the order they were made, as `HarWebSocketMessage._after` names them */
  anchors: string[] = [];
  /** The resource each of the recorded scope's writes answered with, and the state it was in, by anchor */
  answers = new Map<string, WriteAnswer>();

  constructor(public readonly name: string, public readonly isTest = false, servedEarly?: Map<string, number>) {
    servedEarly?.forEach((count, counter) => this.served.set(counter, count));
  }

  start(key: string, method: string) {
    if (SAFE_METHODS.includes(method)) {
      return;
    }

    const count = (this.writes.get(key) || 0) + 1;
    const anchor = `${ key }#${ count }`;
    const at = Date.now();

    this.writes.set(key, count);
    this.writtenAt.set(anchor, at);
    this.lastWrite = { anchor, at };
    this.listeners.forEach((listener) => listener());
  }

  /**
   * A write has been answered. `counted` is false for one the recorded scope did not make, which says nothing about
   * how far through its recording the replay is. `recorded` is how many writes the recording had made before it
   */
  complete(method: string, pathname: string, counted = true, recorded = 0) {
    if (counted && isMutation(method, pathname)) {
      // A write the recording made before this one, that the replay did not, has not stopped the replay getting here
      if (recorded > this.mutations) {
        replayLog(this, `${ method } ${ pathname } was recorded after ${ recorded } writes, the replay made ${ this.mutations }`);
      }
      this.mutations = Math.max(this.mutations, recorded) + 1;
      this.listeners.forEach((listener) => listener());
    }
    this.waiting.forEach((release, ready) => ready() && release());
  }

  close() {
    this.closed = true;
    this.listeners.clear();
    this.waiting.forEach((release) => release());
  }

  /**
   * Run `respond` once `ready` is true, or after `ms`, whichever comes sooner
   */
  waitFor(ready: () => boolean, ms: number, respond: () => void) {
    this.waiting.set(ready, () => {
      this.waiting.delete(ready);
      respond();
    });
    setTimeout(() => this.waiting.get(ready)?.(), ms);
  }

  /**
   * Whether the replayed test has made the recorded write `anchor`, or gone past it
   */
  made(anchor: string): boolean {
    return this.writtenAt.has(anchor) || this.skipped.has(anchor) || this.passed(anchor);
  }

  serve(entry: HarEntry) {
    if (startOf(entry) > this.lastServed) {
      this.lastServed = startOf(entry);
      this.listeners.forEach((listener) => listener());
    }
  }

  answer(entry: HarEntry) {
    this.answered.add(entry);
    this.waiting.forEach((release, ready) => ready() && release());
  }

  /**
   * Whether the test has made a write that was only recorded after `anchor`, so `anchor` itself was skipped. A write
   * that was also recorded before `anchor`, like a preference the app saves again, can be made again at any time, so
   * it says nothing about where the test is
   */
  passed(anchor: string): boolean {
    const at = this.anchors.indexOf(anchor);
    const unnumbered = (write: string) => write.replace(/#\d+$/, '');
    const before = new Set(this.anchors.slice(0, at + 1).map(unnumbered));

    return at >= 0 && this.anchors.slice(at + 1).some((later) => this.writtenAt.has(later) && !before.has(unnumbered(later)));
  }
}

class Spec {
  readonly committed = new Map<string, Scope>();
  readonly byScope = new Map<string, Map<string, HarEntry[]>>();
  readonly all = new Map<string, HarEntry[]>();
  readonly byPath = new Map<string, HarEntry[]>();
  readonly others = new Map<string, HarEntry[]>();
  readonly aliases = new Map<string, string>();
  readonly writtenSecrets = new Map<string, string>();
  readonly nextTest = new Map<string, string>();
  readonly servedEarly = new Map<string, Map<string, number>>();
  readonly priorWrite = new Map<HarEntry, HarEntry | undefined>();
  readonly writtenTypes = new Map<string, Set<string>>();
  readonly clocks = new Map<string, number>();
  /**
   * Each list read and the reads of the same type that were recorded as answered while it was in flight. The store
   * keeps one list per type, so the order these land in decides what it holds
   */
  readonly answeredFirst = new Map<HarEntry, HarEntry[]>();
  /**
   * Each read and the preference save its page load had answered before it was made. Loading the preferences, the app
   * commits them only once it has saved those an earlier page left unsaved, and goes on loading what may depend on
   * them meanwhile, so the read is not answered before the replayed page makes the save
   */
  readonly writeBefore = new Map<HarEntry, string>();
  readonly pageStarts = new Map<string, number>();
  readonly anchors = new Map<string, string[]>();
  readonly answers = new Map<string, Map<string, WriteAnswer>>();
  /** The recorded start of each scope's last request */
  readonly lastRequests = new Map<string, number>();
  readonly requestStarts = new Map<string, number[]>();
  /** Tests whose failure has printed what the replay did */
  readonly reported = new Set<string>();
  replayed = 0;
  missed = 0;

  constructor(public readonly name: string) {}
}

const push = <T>(map: Map<string, T[]>, key: string, value: T) => {
  const list = map.get(key);

  if (list) {
    list.push(value);
  } else {
    map.set(key, [value]);
  }
};

class SocketReplay {
  private readonly watched = new Map<string, Set<string>>();
  private readonly ping?: NodeJS.Timeout;
  private frames: HarWebSocketMessage[] = [];
  /** For each frame, the recorded start of the last of the scope's requests made before it */
  private readsBefore: number[] = [];
  /** For each frame, the recorded start of the first of the scope's requests made after it */
  private readsAfter: number[] = [];
  private heldForReads = -1;
  /** For each frame, whether the recorded page was watching the frame's type by then */
  private watchedWhenSent: boolean[] = [];
  /** The types whose changes this socket stopped waiting for the replayed page to watch */
  private readonly unwatched = new Set<string>();
  private heldForWatch = -1;
  private entry?: HarEntry;
  private openedAt = Date.now();
  private timer?: NodeJS.Timeout;
  private next = 0;
  private readonly released = new Map<string, number>();
  /** When the last resource change was sent */
  changedAt = 0;

  constructor(
    private readonly client: WebSocket,
    public readonly url: URL,
    private scope: Scope,
    entry: HarEntry | undefined,
    private readonly subscribe: boolean,
    private readonly steve: boolean,
    private readonly rewrite: (text: string, entry?: HarEntry) => string,
    onClose: () => void,
  ) {
    if (subscribe) {
      const recordedPing = entry?._webSocketMessages?.find((m) => m.type === 'receive' && frameJson(m)?.name === 'ping');

      this.ping = setInterval(() => this.send(recordedPing?.data || '{"name":"ping","data":{}}'), PING_INTERVAL);
    }

    client.on('message', (data, isBinary) => this.onClientMessage(data, isBinary));
    client.on('close', () => {
      this.close();
      onClose();
    });
    client.on('error', () => this.stop());
    this.switchScope(scope, entry);
  }

  switchScope(scope: Scope, entry: HarEntry | undefined) {
    const messages = (entry?._webSocketMessages || []).filter((m) => m.type === 'receive');
    const watches = (entry?._webSocketMessages || []).filter((m) => m.type === 'send').map((m) => ({ time: m.time, msg: frameJson(m) })).filter(({ msg }) => msg?.resourceType && !msg.stop);

    this.scope.unsentFrames.push(...this.unsent(this.scope));
    this.stop();
    this.scope = scope;
    this.entry = entry;
    this.frames = this.subscribe ? messages.filter((m) => !ANSWERED_FRAMES.includes(frameJson(m)?.name)) : messages;
    this.readsBefore = this.frames.map((frame) => scope.requestStarts.filter((start) => start < frame.time * 1000).pop() ?? -Infinity);
    this.readsAfter = this.frames.map((frame) => scope.requestStarts.find((start) => start > frame.time * 1000) ?? Infinity);
    this.heldForReads = -1;
    this.watchedWhenSent = this.frames.map((frame) => {
      const type = frameJson(frame)?.resourceType;

      return !!type && watches.some(({ time, msg }) => msg.resourceType === type && time <= frame.time);
    });
    this.unwatched.clear();
    this.heldForWatch = -1;
    this.next = 0;
    this.openedAt = Date.now();
    this.released.clear();
    scope.listeners.add(this.pump);
    this.pump();
  }

  /**
   * The frames recorded for `scope` that this socket has not sent yet
   */
  unsent(scope: Scope): string[] {
    return scope === this.scope ? this.frames.slice(this.next).map((frame) => `WS ${ this.url.pathname } ${ frameSummary(frame) } [after ${ frame._after || 'open' }]`) : [];
  }

  private send(data: string | Buffer) {
    if (this.client.readyState === WebSocket.OPEN) {
      this.client.send(data);
    }
  }

  private onClientMessage(data: RawData, isBinary: boolean) {
    if (!this.steve || isBinary) {
      return;
    }

    let msg: any;

    try {
      msg = JSON.parse(toBuffer(data).toString('utf8'));
    } catch (e) {
      return;
    }

    if (!msg?.resourceType) {
      return;
    }

    const echo: { [key: string]: any } = {};

    WATCH_FIELDS.forEach((field) => {
      if (msg[field] !== undefined) {
        echo[field] = msg[field];
      }
    });

    // A type can have several watches (the list's and one resource's), and stopping one leaves the others running
    const watch = JSON.stringify(WATCH_IDENTITY.map((field) => msg[field] ?? null));
    const watches = this.watched.get(msg.resourceType) || new Set<string>();

    replayLog(this.scope, `WS ${ this.url.pathname } -> ${ msg.stop ? 'stop' : 'watch' } ${ msg.resourceType }${ watch === '[null,null,null,null]' ? '' : ` ${ watch }` }`);

    if (msg.stop) {
      watches.delete(watch);
      if (!watches.size) {
        this.watched.delete(msg.resourceType);
      }
      this.send(JSON.stringify({ name: 'resource.stop', ...echo }));
    } else {
      this.watched.set(msg.resourceType, watches.add(watch));
      this.send(JSON.stringify({ name: 'resource.start', ...echo }));
      this.pump();
    }
  }

  private pump = () => {
    clearTimeout(this.timer);

    while (this.next < this.frames.length) {
      const frame = this.frames[this.next];
      const now = Date.now();
      const after = this.anchoredAt(frame, now);

      // A frame that followed a write is held until the test makes that write or a later one: sent without it, it
      // would apply a change the replayed test never asked for
      if (after === undefined) {
        return;
      }

      const from = Math.max(after, this.openedAt);
      let due = from + Math.min(frame._since, MAX_FRAME_DELAY);

      // A frame that followed no write of the test's is brought forward by the cap to a point that says nothing about
      // where the test is, so it waits a little longer for the requests recorded before it: sent sooner, it would
      // change what the page shows under a test that has not got that far
      if (!frame._after && frame._since > MAX_FRAME_DELAY && this.scope.lastServed < this.readsBefore[this.next]) {
        due = from + Math.min(frame._since, 2 * MAX_FRAME_DELAY);
        if (this.heldForReads !== this.next) {
          this.heldForReads = this.next;
          replayLog(this.scope, `WS ${ this.url.pathname } holds ${ frameSummary(frame) } until the requests recorded before it are made`);
        }
      }

      // A change to what the test's write just answered with, to another state, is held until the test's next request:
      // the page applies changes once a second, so sent as recorded it can replace what the answer showed before the
      // test has looked at it, which the recorded test did
      const answer = frame._after && frame._since <= WRITE_ECHO ? this.scope.answers.get(frame._after) : undefined;
      const changed = answer?.id && answer.state ? frameJson(frame)?.data : undefined;
      const state = changed?.id === answer?.id ? stateOf(changed) : undefined;

      if (state && state !== answer?.state && this.scope.lastServed < this.readsAfter[this.next]) {
        due += MAX_ECHO_HOLD;
        if (this.heldForReads !== this.next) {
          this.heldForReads = this.next;
          replayLog(this.scope, `WS ${ this.url.pathname } holds ${ frameSummary(frame) } until the test's next request`);
        }
      }

      const wait = due - now;

      if (wait > 0) {
        this.timer = setTimeout(this.pump, wait);

        return;
      }

      const type = this.steve ? frameJson(frame)?.resourceType : undefined;

      // Rancher sends a change only to a page watching its type, so a page slower to start watching than the recorded
      // one is given a little longer: dropped, the change would never reach it
      if (type && !this.watched.has(type) && this.watchedWhenSent[this.next] && !this.unwatched.has(type)) {
        if (now < due + MAX_WATCH_WAIT) {
          if (this.heldForWatch !== this.next) {
            this.heldForWatch = this.next;
            replayLog(this.scope, `WS ${ this.url.pathname } holds ${ frameSummary(frame) } until the page watches ${ type }`);
          }
          this.timer = setTimeout(this.pump, due + MAX_WATCH_WAIT - now);

          return;
        }
        this.unwatched.add(type);
      }

      this.next++;

      if (frame.opcode === CLOSE_OPCODE) {
        this.client.close(Number(frame.data) || 1000);

        return;
      }

      this.deliver(frame, type);
    }
  };

  /**
   * Sends the frames left of a test that passed before its recorded changes all came in, as Rancher would still have
   * sent them: the next test was recorded after they had, and would start from a page they never reached. A frame that
   * followed a write the test did not make, and any after it, stay unsent
   */
  flush() {
    clearTimeout(this.timer);

    while (this.next < this.frames.length) {
      const frame = this.frames[this.next];

      if (frame.opcode === CLOSE_OPCODE || this.anchoredAt(frame, Date.now()) === undefined) {
        return;
      }

      this.next++;
      this.deliver(frame, this.steve ? frameJson(frame)?.resourceType : undefined);
    }
  }

  /**
   * When the write `frame` was recorded after was made, or the socket opened for a frame that followed none
   */
  private anchoredAt(frame: HarWebSocketMessage, now: number): number | undefined {
    const after = frame._after ? this.scope.writtenAt.get(frame._after) ?? this.released.get(frame._after) : this.openedAt;

    if (after === undefined && frame._after && this.scope.passed(frame._after)) {
      this.released.set(frame._after, now);

      return now;
    }

    return after;
  }

  private deliver(frame: HarWebSocketMessage, type: string | undefined) {
    if (type && !this.watched.has(type)) {
      replayLog(this.scope, `WS ${ this.url.pathname } dropped, as ${ type } is not watched: ${ frameSummary(frame) }`);

      return;
    }
    if (type) {
      this.scope.frameTimes.set(type, Math.max(this.scope.frameTimes.get(type) || 0, frame.time * 1000));
    }
    replayLog(this.scope, `WS ${ this.url.pathname } <- ${ frameSummary(frame) } [after ${ frame._after || 'open' } +${ frame._since }ms]`);
    this.send(frame.opcode === 2 ? Buffer.from(frame.data, 'base64') : this.rewrite(frame.data, this.entry));
    if (/^resource\.(create|change|remove)/.test(frameJson(frame)?.name || '')) {
      this.changedAt = Date.now();
    }
  }

  private stop() {
    clearTimeout(this.timer);
    this.scope.listeners.delete(this.pump);
  }

  close() {
    replayLog(this.scope, `WS ${ this.url.pathname } closed`);
    this.scope.unsentFrames.push(...this.unsent(this.scope));
    this.next = this.frames.length;
    this.stop();
    clearInterval(this.ping);
  }
}

/**
 * The server the tests talk to in generate and integration modes.
 *
 * - `/dashboard/` is the dashboard build under test
 * - generate: everything else is forwarded to Rancher, and the requests and responses of each passing test are recorded
 * - integration: everything else is answered from the recordings, no Rancher is needed
 *
 * Control requests (see `E2E_MODE_CONTROL_PATH`) tell it which spec and test is running.
 */
export class RecordReplayServer {
  private server?: https.Server;
  private readonly wss = new WebSocketServer({
    noServer:          true,
    perMessageDeflate: false,
    handleProtocols:   (protocols) => protocols.values().next().value || false,
  });

  private spec?: Spec;
  private scope = new Scope(UNSCOPED);
  private readonly origins = new WeakMap<HarEntry, string>();
  private readonly recordedSockets = new Set<RecordedSocket>();
  private readonly replayedSockets = new Set<SocketReplay>();
  private readonly held = new Set<http.ServerResponse>();
  private writeHolds = 0;
  private globalIndex?: Map<string, HarEntry>;
  private lastClock = 0;
  private loaded?: { spec: string, clock: number };

  constructor(private readonly options: RecordReplayServerOptions) {}

  get origin(): string {
    return this.options.origin;
  }

  private get host(): string {
    return new URL(this.origin).host;
  }

  start(): Promise<void> {
    const server = https.createServer({ key: this.options.key, cert: this.options.cert }, (req, res) => {
      this.onRequest(req, res).catch((e) => {
        console.error('[e2e mode] request failed', req.method, req.url, e);
        if (!res.headersSent) {
          res.writeHead(500);
        }
        res.end();
      });
    });

    server.on('upgrade', (req, socket, head) => this.onUpgrade(req, socket, head));
    this.server = server;

    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(parseInt(new URL(this.origin).port, 10), () => {
        console.log(`[e2e ${ this.options.mode }] listening on ${ this.origin }${ this.options.upstream ? `, forwarding to ${ this.options.upstream }` : '' }`);
        console.log(`[e2e ${ this.options.mode }] recordings: ${ path.join(this.options.store.dir, this.options.set) }`);
        resolve();
      });
    });
  }

  stop() {
    this.held.forEach((res) => res.destroy());
    this.server?.close();
    this.wss.close();
  }

  private control(action: E2EModeControlAction, { spec, title = '', passed }: E2EModeControl): E2EModeTestEndResult | E2EModeControlResult {
    if (this.options.mode === 'integration') {
      replayLog(this.scope, `control ${ action }${ title ? ` '${ title }'` : '' }${ passed === undefined ? '' : ` passed=${ passed }` }`);
    }

    switch (action) {
    case 'spec-load': {
      const recorded = this.options.mode === 'integration' ? this.options.store.read(this.options.set, spec)?.log._clocks?.[SPEC_LOAD_SCOPE] : undefined;

      this.loaded = { spec, clock: recorded ?? this.nextClock() };

      return { clock: this.loaded.clock };
    }
    case 'spec-start':
      this.startSpec(spec);

      return { clock: this.scope.clock };
    case 'test-start':
      if (this.spec?.name !== spec) {
        this.startSpec(spec);
      }
      this.startScope(new Scope(title, true, this.spec?.servedEarly.get(title)));

      return { clock: this.scope.clock };
    case 'test-end': {
      const scope = this.scope;

      if (passed && scope.name === title) {
        this.spec?.committed.set(scope.name, scope);
        if (this.options.mode === 'generate') {
          this.spec?.clocks.set(scope.name, scope.clock);
        }
        this.replayedSockets.forEach((socket) => socket.flush());
      }
      this.startScope(new Scope(`${ AFTER_PREFIX }${ title }`));
      if (this.options.mode === 'integration' && !passed) {
        this.logUnreplayed(scope);
        if (!REPLAY_LOG && !this.spec?.reported.has(title)) {
          this.spec?.reported.add(title);
          console.log(`[e2e integration] what the replay did before '${ title }' failed:`);
          recentLog.forEach((line) => console.log(`[e2e integration]   ${ line }`));
        }
      }

      return { misses: scope.misses, clock: this.scope.clock };
    }
    case 'spec-end':
      this.afterSpec(spec);
      break;
    }

    return {};
  }

  /**
   * Make sure what a spec recorded is written, even if its `after` hooks did not run
   */
  afterSpec(spec: string) {
    if (this.spec?.name === spec) {
      this.endSpec();
    }
  }

  /**
   * Recordings made before `SELF_USER` stopped counting as a mutation counted it in `HarEntry._mutations`
   */
  private uncountSelfUsers(har: Har) {
    if (har.log.creator.version !== '1.0') {
      return;
    }

    const byPage = new Map<string, HarEntry[]>();

    har.log.entries.forEach((entry) => push(byPage, entry.pageref, entry));
    byPage.forEach((entries) => {
      const selfUser = (e: HarEntry) => new URL(e.request.url).pathname === SELF_USER;
      const counted = entries
        .filter((e) => e._resourceType !== 'websocket' && !SAFE_METHODS.includes(e.request.method) && (selfUser(e) || isMutation(e.request.method, new URL(e.request.url).pathname)))
        .sort((a, b) => startOf(a) + a.time - startOf(b) - b.time);

      entries.forEach((entry) => {
        entry._mutations -= counted.slice(0, entry._mutations).filter(selfUser).length;
      });
    });
    har.log.creator.version = HAR_VERSION;
  }

  private startSpec(name: string) {
    if (this.spec) {
      this.endSpec();
    }

    const spec = new Spec(name);

    recentLog.length = 0;
    if (this.loaded?.spec === name && this.options.mode === 'generate') {
      spec.clocks.set(SPEC_LOAD_SCOPE, this.loaded.clock);
    }

    if (this.options.mode === 'integration') {
      const { store, set } = this.options;
      const own = store.read(set, name);

      if (own) {
        this.uncountSelfUsers(own);
      }
      Object.entries(own?.log._clocks || {}).forEach(([scope, clock]) => spec.clocks.set(scope, clock));

      own?.log.entries.forEach((entry) => {
        const key = this.entryKey(entry);
        const scoped = spec.byScope.get(entry.pageref) || new Map<string, HarEntry[]>();

        this.origins.set(entry, own.log._origin);
        push(spec.all, key, entry);
        push(spec.byPath, pathKey(entry.request.method, pathOf(entry.request.url)), entry);
        push(scoped, key, entry);
        spec.byScope.set(entry.pageref, scoped);
      });

      spec.byScope.forEach((scoped, scope) => {
        const entries = Array.from(scoped.values()).flat();
        const counts = new Map<string, number>();
        const endOf = (e: HarEntry) => startOf(e) + e.time;
        const ordered = entries
          .filter((e) => !SAFE_METHODS.includes(e.request.method) && e._resourceType !== 'websocket')
          .sort((a, b) => startOf(a) - startOf(b));
        const anchors = ordered.map((e) => {
          const key = keyFor(e.request.method, pathOf(e.request.url));
          const count = (counts.get(key) || 0) + 1;

          counts.set(key, count);

          return `${ key }#${ count }`;
        });

        spec.anchors.set(scope, anchors);
        spec.answers.set(scope, new Map(ordered.map((write, i): [string, WriteAnswer] => {
          try {
            const answer = JSON.parse(this.responseBody(write).toString('utf8'));

            return [anchors[i], { id: answer?.id, state: stateOf(answer) }];
          } catch (e) {
            return [anchors[i], { id: '' }];
          }
        })));
        const reads = entries.filter((e) => e.request.method === 'GET' && e._resourceType !== 'websocket');
        const pageLoads = reads.filter((e) => new URL(e.request.url).pathname === PAGE_LOAD).map(startOf);

        reads.forEach((read) => {
          let at = -1;

          ordered.forEach((write, i) => {
            if (PREFERENCE_SAVES.some((r) => r.test(new URL(write.request.url).pathname)) && endOf(write) <= startOf(read) && (at < 0 || endOf(write) >= endOf(ordered[at]))) {
              at = i;
            }
          });

          if (at >= 0 && !pageLoads.some((load) => load >= startOf(ordered[at]) && load <= startOf(read))) {
            spec.writeBefore.set(read, anchors[at]);
          }
        });
        spec.lastRequests.set(scope, Math.max(...entries.filter((e) => e._resourceType !== 'websocket').map(startOf)));
        spec.requestStarts.set(scope, entries.filter((e) => e._resourceType !== 'websocket').map(startOf).sort((a, b) => a - b));
        const writes = entries.filter((e) => !SAFE_METHODS.includes(e.request.method) && resourceType(new URL(e.request.url).pathname));
        const types = new Set(writes.map((w) => resourceType(new URL(w.request.url).pathname) as string));

        spec.writtenTypes.set(scope, types);
        entries.forEach((read) => {
          const type = resourceType(new URL(read.request.url).pathname);

          if (read.request.method !== 'GET' || !type || !types.has(type)) {
            return;
          }

          const prior = writes
            .filter((w) => resourceType(new URL(w.request.url).pathname) === type && startOf(w) + w.time <= startOf(read))
            .sort((a, b) => startOf(a) - startOf(b))
            .pop();

          spec.priorWrite.set(read, prior);
        });

        const lists = entries.filter((e) => e.request.method === 'GET' && e._resourceType !== 'websocket' && new URL(e.request.url).searchParams.has('pagesize'));

        lists.forEach((list) => {
          const type = resourceType(new URL(list.request.url).pathname);
          const first = lists.filter((o) => o !== list && endOf(o) > startOf(list) && endOf(o) < endOf(list) && resourceType(new URL(o.request.url).pathname) === type);

          if (type && first.length) {
            spec.answeredFirst.set(list, first);
          }
        });
      });

      const pages = [...(own?.log.pages || [])].sort((a, b) => (a.startedDateTime < b.startedDateTime ? -1 : 1));

      pages.forEach((page) => spec.pageStarts.set(page.id, Date.parse(page.startedDateTime)));

      pages.forEach((page, i) => {
        const next = pages[i + 1];

        if (next && next.id !== BEFORE_ALL_SCOPE && !next.id.startsWith(AFTER_PREFIX)) {
          spec.nextTest.set(page.id, next.id);
        }
      });

      store.sets().filter((s) => s !== set).forEach((other) => {
        const har = store.read(other, name);

        har?.log.entries.forEach((entry) => {
          this.origins.set(entry, har.log._origin);
          push(spec.others, this.entryKey(entry), entry);
        });
      });

      if (!own) {
        console.log(`[e2e integration] ${ name }: no recordings in set '${ set }'`);
      } else if (own.log._source && own.log._source !== sourceHash(name)) {
        console.log(`[e2e integration] ${ name }: the spec or a file it imports has changed since it was recorded`);
      }
    }

    this.spec = spec;
    this.startScope(new Scope(BEFORE_ALL_SCOPE));
  }

  /**
   * The clock a scope starts at: the recorded one when replaying, else now, kept far enough from the last that the
   * values a spec reads from one scope's clock do not run into the next's
   */
  private clockFor(name: string): number {
    return (this.options.mode === 'integration' ? this.spec?.clocks.get(name) : undefined) ?? this.nextClock();
  }

  private nextClock(): number {
    this.lastClock = Math.max(Date.now(), this.lastClock + CLOCK_GAP);

    return this.lastClock;
  }

  private startScope(scope: Scope) {
    const previous = this.scope;

    scope.clock = this.clockFor(scope.name);
    scope.anchors = this.spec?.anchors.get(scope.name) || [];
    scope.answers = this.spec?.answers.get(scope.name) || new Map();
    scope.requestStarts = this.spec?.requestStarts.get(scope.name) || [];
    if (this.options.mode === 'generate' && !scope.isTest && scope.name !== UNSCOPED) {
      this.spec?.clocks.set(scope.name, scope.clock);
    }

    previous.close();
    if (!previous.isTest && previous.name !== UNSCOPED && previous.recorded.length) {
      this.spec?.committed.set(previous.name, previous);
    }
    this.scope = scope;

    this.recordedSockets.forEach((socket) => {
      socket.scope = scope;
      socket.openedAt = scope.startedAt;
      socket.entry = this.socketEntry(socket.url, scope, true);
      scope.recorded.push({ entry: socket.entry });
    });

    this.replayedSockets.forEach((socket) => {
      const continued = this.spec?.byScope.get(scope.name)?.get(keyFor(SOCKET_CONTINUED, `${ socket.url.pathname }${ socket.url.search }`));

      socket.switchScope(scope, continued?.length ? this.pick(continued, scope, SOCKET_CONTINUED) : undefined);
    });
  }

  /**
   * What a failed test's recording has that the replay did not get to: a sign of where it went another way
   */
  private logUnreplayed(scope: Scope) {
    const left = new Map<string, number>();
    const recorded = Array.from(this.spec?.byScope.get(scope.name)?.values() || []).flat();

    recorded.filter((e) => e._resourceType !== 'websocket' && !scope.servedEntries.has(e)).forEach((e) => {
      const key = `${ e.request.method } ${ pathOf(e.request.url).substring(0, 140) }`;

      left.set(key, (left.get(key) || 0) + 1);
    });

    const lines = [
      ...Array.from(left.entries()).map(([key, count]) => `${ key }${ count > 1 ? ` (x${ count })` : '' }`),
      ...scope.unsentFrames,
      ...Array.from(this.replayedSockets).flatMap((socket) => socket.unsent(scope)),
    ];

    console.log(`[e2e integration] '${ scope.name }' failed; ${ recorded.length ? `${ lines.length } recorded requests and frames were not replayed${ lines.length ? ':' : '' }` : 'it has no recording' }`);
    lines.slice(0, 30).forEach((line) => console.log(`[e2e integration]   ${ line }`));
  }

  private endSpec() {
    const spec = this.spec;

    this.startScope(new Scope(UNSCOPED));
    this.spec = undefined;

    if (!spec) {
      return;
    }

    if (this.options.mode === 'integration') {
      console.log(`[e2e integration] ${ spec.name }: ${ spec.replayed } replayed, ${ spec.missed } without a recording`);

      return;
    }

    if (!spec.committed.size) {
      console.log(`[e2e generate] ${ spec.name }: nothing to record`);

      return;
    }

    const { store, set } = this.options;
    const har = store.read(set, spec.name) || emptyHar(this.origin);
    const ids = new Set(spec.committed.keys());

    this.uncountSelfUsers(har);
    let count = 0;

    har.log._origin = this.origin;
    har.log._clocks = { ...har.log._clocks, ...Object.fromEntries(spec.clocks) };
    har.log._source = sourceHash(spec.name);
    har.log.pages = har.log.pages.filter((p) => !ids.has(p.id));
    har.log.entries = har.log.entries.filter((e) => !ids.has(e.pageref));

    spec.committed.forEach((scope) => {
      har.log.pages.push({
        startedDateTime: new Date(scope.startedAt).toISOString(),
        id:              scope.name,
        title:           scope.name,
        pageTimings:     {},
      });

      scope.recorded.forEach(({ entry, body }) => {
        if (entry._continuation && !entry._webSocketMessages?.length) {
          return;
        }
        if (body?.length) {
          entry.response.content._file = store.writeBody(canonicalBody(entry, body), entry.response.content.mimeType);
        }
        har.log.entries.push(entry);
        count++;
      });
    });

    store.write(set, spec.name, har);
    console.log(`[e2e generate] ${ spec.name }: recorded ${ count } requests in ${ ids.size } tests and hooks`);
  }

  private entryKey(entry: HarEntry): string {
    const method = entry._resourceType === 'websocket' ? (entry._continuation ? SOCKET_CONTINUED : SOCKET) : entry.request.method;

    return keyFor(method, pathOf(entry.request.url));
  }

  private async onRequest(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url || '/', this.origin);
    const body = await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];

      req.on('data', (c) => chunks.push(c));
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });

    if (url.pathname.startsWith(`/${ E2E_MODE_CONTROL_PATH }/`)) {
      const action = url.pathname.split('/').pop() as E2EModeControlAction;
      const result = this.control(action, JSON.parse(body.toString('utf8') || '{}'));
      // A test that ends before the app has applied the changes its sockets brought in would leave them to land in the
      // next one, where the recorded test never saw them
      const changedAt = Math.max(0, ...Array.from(this.replayedSockets).map((socket) => socket.changedAt));
      const settle = action === 'test-end' && this.options.mode === 'integration' ? changedAt + CHANGES_APPLIED - Date.now() : 0;

      setTimeout(() => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(result));
      }, Math.max(0, settle));

      return;
    }

    const isViteDevPath = !!this.options.devServerUrl && (
      url.pathname.startsWith('/@vite/') ||
      url.pathname.startsWith('/@fs/') ||
      url.pathname.startsWith('/@id/') ||
      url.pathname === '/__vite_ping' ||
      url.pathname.startsWith('/shell/') ||
      url.pathname.startsWith('/pkg/') ||
      url.pathname.startsWith('/node_modules/')
    );
    const isDashboardPath = url.pathname === '/dashboard' || url.pathname.startsWith('/dashboard/') || isViteDevPath;

    if (isDashboardPath) {
      if (this.options.distDir && (url.pathname === '/dashboard' || url.pathname.startsWith('/dashboard/'))) {
        return this.serveDashboard(url, res);
      }
      if (this.options.devServerUrl) {
        return this.forward(req, res, url, body, false, this.options.devServerUrl);
      }
      if (this.options.mode === 'generate') {
        return this.forward(req, res, url, body, false);
      }
    }

    if (this.options.mode === 'generate') {
      return this.forward(req, res, url, body, true);
    }

    return this.replay(req, res, url, body);
  }

  private serveDashboard(url: URL, res: http.ServerResponse) {
    if (url.pathname === '/dashboard') {
      res.writeHead(302, { location: `/dashboard/${ url.search }` });

      return res.end();
    }

    const root = path.resolve(this.options.distDir as string);
    const relative = decodeURIComponent(url.pathname).replace(/^\/dashboard\/?/, '');
    let file = path.resolve(root, relative);

    if (!file.startsWith(root)) {
      res.writeHead(403);

      return res.end();
    }

    if (!relative || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      const ext = path.extname(relative);

      if (ext && ext !== '.html' && ASSET_TYPES[ext]) {
        res.writeHead(404);

        return res.end();
      }
      file = path.join(root, 'index.html');
    }

    const ext = path.extname(file);

    res.writeHead(200, {
      'content-type':  ASSET_TYPES[ext] || 'application/octet-stream',
      'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000',
    });
    fs.createReadStream(file).pipe(res);
  }

  private forward(req: http.IncomingMessage, res: http.ServerResponse, url: URL, body: Buffer, record: boolean, upstreamUrl = this.options.upstream as string) {
    const upstream = new URL(upstreamUrl);
    const target = new URL(`${ url.pathname }${ url.search }`, upstream);
    const method = req.method || 'GET';
    const scope = this.scope;
    const mutations = scope.mutations;
    const started = Date.now();
    const headers: http.OutgoingHttpHeaders = {};

    Object.entries(req.headers).forEach(([name, value]) => {
      if (!NOT_FORWARDED.includes(name)) {
        headers[name] = value;
      }
    });
    headers.host = target.host;
    headers['x-api-host'] = this.host;
    headers['x-forwarded-host'] = this.host;
    headers['x-forwarded-proto'] = 'https';

    const lib = target.protocol === 'http:' ? http : https;

    if (record) {
      scope.start(keyFor(method, `${ url.pathname }${ url.search }`), method);
    }

    const send = (attempt: number) => {
      const upReq = lib.request(target, {
        method, headers, rejectUnauthorized: false, agent: false
      }, (upRes) => {
        const status = upRes.statusCode || 502;
        const responseHeaders: http.OutgoingHttpHeaders = {};

        Object.entries(upRes.headers).forEach(([name, value]) => {
          if (!HOP_BY_HOP.includes(name)) {
            responseHeaders[name] = name === 'location' && typeof value === 'string' ? value.replace(upstream.origin, this.origin) : value;
          }
        });

        res.writeHead(status, upRes.statusMessage, responseHeaders);

        const chunks: Buffer[] = [];

        upRes.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
          res.write(chunk);
        });
        upRes.on('end', () => {
          res.end();

          const responseBody = Buffer.concat(chunks);

          if (record) {
            scope.recorded.push({
              entry: this.entry({
                scope, method, url, req, body, status, statusText: upRes.statusMessage || '', resHeaders: upRes.headers, responseBody, started, mutations
              }),
              body: responseBody,
            });
          }

          if (record) {
            scope.complete(method, url.pathname);
          }
        });
        upRes.on('error', () => res.destroy());
      });

      res.once('close', () => {
        if (!res.writableEnded) {
          upReq.destroy();
        }
      });
      upReq.on('error', (e) => {
        if (!res.headersSent && !res.destroyed && SAFE_METHODS.includes(method) && attempt < MAX_ATTEMPTS) {
          setTimeout(() => send(attempt + 1), 250 * attempt);

          return;
        }

        if (res.destroyed) {
          return;
        }

        console.error(`[e2e generate] ${ method } ${ target } failed: ${ e.message }`);
        if (!res.headersSent) {
          res.writeHead(502);
        }
        res.end();
      });
      upReq.end(body);
    };

    send(1);
  }

  private entry(args: {
    scope: Scope, method: string, url: URL, req: http.IncomingMessage, body: Buffer, status: number, statusText: string,
    resHeaders: http.IncomingHttpHeaders, responseBody: Buffer, started: number, mutations: number
  }): HarEntry {
    const {
      scope, method, url, req, body, status, statusText, resHeaders, responseBody, started, mutations
    } = args;
    const requestType = `${ req.headers['content-type'] || '' }`;
    const responseType = `${ resHeaders['content-type'] || '' }`;
    const time = Date.now() - started;
    const entry: HarEntry = {
      pageref:         scope.name,
      startedDateTime: new Date(started).toISOString(),
      time,
      request:         {
        method,
        url:         `${ this.origin }${ url.pathname }${ url.search }`,
        httpVersion: 'HTTP/1.1',
        headers:     requestType ? [{ name: 'content-type', value: requestType }] : [],
        queryString: Array.from(url.searchParams.entries()).map(([name, value]) => ({ name, value })),
        cookies:     [],
        headersSize: -1,
        bodySize:    body.length,
      },
      response: {
        status,
        statusText,
        httpVersion: 'HTTP/1.1',
        headers:     headerList(resHeaders, NOT_RECORDED),
        cookies:     [],
        content:     { size: responseBody.length, mimeType: responseType },
        redirectURL: `${ resHeaders.location || '' }`.replace(new URL(this.options.upstream as string).origin, this.origin),
        headersSize: -1,
        bodySize:    responseBody.length,
      },
      cache:   {},
      timings: {
        send: 0, wait: time, receive: 0
      },
      _mutations: mutations,
    };

    if (body.length && body.length <= MAX_TEXT && (!requestType || isText(requestType))) {
      entry.request.postData = { mimeType: requestType, text: body.toString('utf8') };
    }

    return entry;
  }

  private socketEntry(url: URL, scope: Scope, continuation: boolean): HarEntry {
    return {
      pageref:         scope.name,
      startedDateTime: new Date().toISOString(),
      time:            0,
      request:         {
        method:      'GET',
        url:         `${ this.origin }${ url.pathname }${ url.search }`,
        httpVersion: 'HTTP/1.1',
        headers:     [],
        queryString: Array.from(url.searchParams.entries()).map(([name, value]) => ({ name, value })),
        cookies:     [],
        headersSize: -1,
        bodySize:    0,
      },
      response: {
        status:      101,
        statusText:  'Switching Protocols',
        httpVersion: 'HTTP/1.1',
        headers:     [],
        cookies:     [],
        content:     { size: 0, mimeType: 'x-unknown' },
        redirectURL: '',
        headersSize: -1,
        bodySize:    0,
      },
      cache:   {},
      timings: {
        send: 0, wait: 0, receive: 0
      },
      _mutations:         scope.mutations,
      _resourceType:      'websocket',
      _continuation:      continuation || undefined,
      _webSocketMessages: [],
    };
  }

  private replay(req: http.IncomingMessage, res: http.ServerResponse, url: URL, body: Buffer) {
    const method = req.method || 'GET';
    const scope = this.scope;
    const pathAndQuery = `${ url.pathname }${ url.search }`;

    // Match real Rancher's auth check for cy.session() validate pings so an empty browser
    // session doesn't skip login() and leave the CSRF cookie unset.
    if (method === 'GET' && url.pathname === '/v1/management.cattle.io.users' && url.search === '?pagesize=1' && !`${ req.headers.cookie || '' }`.includes('R_SESS=')) {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        type: 'error', status: 401, code: 'Unauthorized', message: 'must authenticate'
      }));

      return;
    }

    const key = keyFor(method, pathAndQuery);
    const written = SAFE_METHODS.includes(method) ? undefined : writeBody(body.toString('utf8'));
    const entry = this.lookup(key, scope, written) || (method === 'GET' ? this.similar(pathAndQuery, scope) : undefined);

    scope.start(key, method);

    const type = resourceType(url.pathname);

    if (entry && type && written !== undefined) {
      scope.lastWrites.set(type, entry);
    }
    if (written !== undefined) {
      this.learnWrittenSecrets(url.pathname, body);
    }

    if (!entry) {
      const miss = `${ method } ${ pathAndQuery }`;
      const lastRequest = this.spec?.lastRequests.get(scope.name);

      scope.misses.push(miss);
      if (this.spec) {
        this.spec.missed++;
      }

      // Asked for after everything the recorded test asked for, so it was still unanswered when that test ended. A
      // 404 would instead reject a promise the app may not catch. A few are held at most, leaving the browser
      // connections to the server for the rest
      if (method === 'GET' && lastRequest !== undefined && scope.lastServed >= lastRequest && this.held.size < MAX_HELD) {
        remember(`no recording, left unanswered as it was asked for after the recorded test's last request: ${ miss } (${ scope.name })`);
        console.log(`[e2e integration] no recording, left unanswered as it was asked for after the recorded test's last request: ${ miss } (${ scope.name })`);
        this.held.add(res);
        res.on('close', () => this.held.delete(res));

        return;
      }

      remember(`no recording: ${ miss } (${ scope.name })`);
      console.log(`[e2e integration] no recording: ${ miss } (${ scope.name })`);
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        type: 'error', status: 404, code: 'NotFound', message: `${ NO_RECORDING } ${ miss }`
      }));
    } else {
      if (this.spec) {
        this.spec.replayed++;
      }
      scope.servedEntries.add(entry);
      if (entry.pageref === scope.name) {
        scope.serve(entry);
      }
      this.learnAliases(pathAndQuery, body, entry);
      const recordedAt = startOf(entry) - (this.spec?.pageStarts.get(entry.pageref) ?? startOf(entry));

      replayLog(scope, `${ method } ${ pathAndQuery.substring(0, 120) } -> ${ entry.response.status } from '${ entry.pageref }' +${ recordedAt }ms`);

      const headers: { [name: string]: string | string[] } = {};

      entry.response.headers.forEach(({ name, value }) => {
        const lower = name.toLowerCase();
        const rewritten = lower === 'location' ? this.rewrite(value, entry) : value;
        const existing = headers[lower];

        if (NOT_REPLAYED.includes(lower)) {
          return;
        }
        headers[lower] = existing === undefined ? rewritten : ([] as string[]).concat(existing, rewritten);
      });

      if (method === 'POST' && url.pathname === '/v1-public/login' && entry.response.status >= 200 && entry.response.status < 300) {
        const cookies = ([] as string[]).concat(headers['set-cookie'] || []);

        if (!cookies.some((c) => c.startsWith('CSRF='))) {
          cookies.push(`CSRF=${ PLACEHOLDER }; Path=/; Secure; SameSite=Lax`);
          headers['set-cookie'] = cookies;
        }
      }

      const content = this.responseBody(entry);
      const respond = () => {
        res.writeHead(entry.response.status, entry.response.statusText, headers);
        res.end(content);
        scope.answer(entry);
      };
      const own = entry.pageref === scope.name;
      const first = own ? this.spec?.answeredFirst.get(entry)?.filter((e) => !scope.answered.has(e)) : undefined;
      const write = own && method === 'GET' ? this.spec?.writeBefore.get(entry) : undefined;
      const behind = write !== undefined && !scope.made(write) && this.writeHolds < MAX_WRITE_HOLDS;

      if (first?.length) {
        replayLog(scope, `${ method } ${ pathAndQuery.substring(0, 120) } waits for ${ first.length } read(s) of the same type recorded as answered first`);
      }
      if (behind) {
        this.writeHolds++;
        replayLog(scope, `${ method } ${ pathAndQuery.substring(0, 120) } waits for ${ write }, recorded as answered before it on the same page`);
      }
      if (first?.length || behind) {
        const ready = () => (!first || first.every((e) => scope.answered.has(e))) && (!behind || scope.made(write));
        const ms = Math.max(first?.length ? Math.min(entry.time, MAX_ORDER_WAIT) : 0, behind ? MAX_WRITE_WAIT : 0);

        scope.waitFor(ready, ms, () => {
          if (behind) {
            this.writeHolds--;
            if (!scope.made(write)) {
              scope.skipped.add(write);
              replayLog(scope, `${ write } was not made, ${ method } ${ pathAndQuery.substring(0, 120) } stopped waiting for it`);
            }
          }
          respond();
        });
      } else {
        respond();
      }
    }

    scope.complete(method, url.pathname, entry?.pageref === scope.name, entry?._mutations);
  }

  private lookup(key: string, scope: Scope, written?: string): HarEntry | undefined {
    const spec = this.spec;

    if (spec) {
      const own = spec.byScope.get(scope.name)?.get(key);
      const entry = own?.length ? this.pick(own, scope, key, written) : undefined;
      const nextTest = scope.isTest ? undefined : spec.nextTest.get(scope.name);
      const later = nextTest ? spec.byScope.get(nextTest)?.get(key) : undefined;

      if (later?.length && (!entry || entry._mutations < scope.mutations)) {
        return this.pickEarly(spec, nextTest as string, later, key);
      }

      if (entry) {
        return entry;
      }

      const fallback = spec.byScope.get(BEFORE_ALL_SCOPE)?.get(key) || spec.all.get(key) || spec.others.get(key);

      if (fallback?.length) {
        return fallback[fallback.length - 1];
      }
    }

    return this.global().get(key);
  }

  private similar(pathAndQuery: string, scope: Scope): HarEntry | undefined {
    const candidates = this.spec?.byPath.get(pathKey('GET', pathAndQuery));

    if (!candidates?.length) {
      const opMatch = HELM_OPERATION_PATH.exec(pathAndQuery.split('?')[0]);

      if (opMatch) {
        const [, prefix, liveOp] = opMatch;
        const fromSpec = Array.from(this.spec?.all.entries() || []).find(([k]) => k.startsWith(`GET ${ prefix }helm-operation-`))?.[1];
        const fallback = fromSpec?.[fromSpec.length - 1] || Array.from(this.global().entries()).find(([k]) => k.startsWith(`GET ${ prefix }helm-operation-`))?.[1];

        if (fallback) {
          const recMatch = HELM_OPERATION_PATH.exec(new URL(fallback.request.url).pathname);

          if (recMatch && recMatch[2] !== liveOp) {
            this.spec?.aliases.set(recMatch[2], liveOp);
          }

          return fallback;
        }
      }

      return undefined;
    }

    const wanted = new Set(queryOf(pathAndQuery));
    let best: HarEntry | undefined;
    let bestScore = -1;

    candidates.forEach((entry) => {
      const score = queryOf(pathOf(entry.request.url)).filter((p) => wanted.has(p)).length + (entry.pageref === scope.name ? 0.5 : 0);

      if (score >= bestScore) {
        best = entry;
        bestScore = score;
      }
    });

    remember(`no exact recording, replaying a similar one: GET ${ pathAndQuery } (${ scope.name })`);
    console.log(`[e2e integration] no exact recording, replaying a similar one: GET ${ pathAndQuery } (${ scope.name })`);

    return best;
  }

  private pickEarly(spec: Spec, test: string, entries: HarEntry[], key: string): HarEntry {
    const target = entries[0]._mutations;
    const group = entries.filter((e) => e._mutations === target);
    const counter = `${ key }#${ target }`;
    const served = spec.servedEarly.get(test) || new Map<string, number>();
    const count = served.get(counter) || 0;

    served.set(counter, count + 1);
    spec.servedEarly.set(test, served);

    return group[Math.min(count, group.length - 1)];
  }

  private pick(entries: HarEntry[], scope: Scope, key: string, written?: string): HarEntry {
    const same = written === undefined ? [] : entries.filter((e) => writeBody(e.request.postData?.text || '') === written);
    // A write made more often than recorded, like the save each page load makes when the replay loads the page once
    // more, is answered as that write was: another write's answer says what that one wrote, and the app takes it in
    const sameWrite = same.find((e) => !scope.writesReplayed.has(e)) || same[same.length - 1];

    if (sameWrite) {
      scope.writesReplayed.add(sameWrite);

      return sameWrite;
    }

    const type = key.startsWith('GET ') ? resourceType(new URL(entries[0].request.url).pathname) : undefined;
    const after = type ? scope.lastWrites.get(type) : undefined;
    const inState = type && this.spec?.writtenTypes.get(scope.name)?.has(type) ? entries.filter((e) => this.spec?.priorWrite.get(e) === after) : [];
    const candidates = inState.length ? inState : entries;
    const state = inState.length ? `@${ after?.startedDateTime || '' }` : '';
    let target = -1;

    candidates.forEach((e) => {
      if (e._mutations <= scope.mutations && e._mutations > target) {
        target = e._mutations;
      }
    });

    if (target === -1) {
      target = candidates[0]._mutations;
    }

    const servedOf = (mutations: number) => scope.served.get(`${ key }#${ mutations }${ state }`) || 0;
    const later = candidates
      .filter((e) => e._mutations > target && servedOf(e._mutations) < candidates.filter((c) => c._mutations === e._mutations).length)
      .sort((a, b) => a._mutations - b._mutations)[0];

    if (later && target < scope.mutations && servedOf(target) >= candidates.filter((e) => e._mutations === target).length) {
      target = later._mutations;
    }

    const group = candidates.filter((e) => e._mutations === target);
    const counter = `${ key }#${ target }${ state }`;
    const served = scope.served.get(counter) || 0;
    const segment = type?.split('/').pop() || '';
    const seen = Math.max(0, ...Array.from(scope.frameTimes.entries()).filter(([t]) => isCollectionOf(segment, t)).map(([, at]) => at));
    // The app has been sent a change recorded at `seen`, so Rancher would answer with what it held after that
    const fresh = seen ? group.findIndex((e) => startOf(e) >= seen) : 0;
    const index = Math.min(Math.max(served, fresh === -1 ? group.length - 1 : fresh), group.length - 1);

    scope.served.set(counter, index + 1);

    return group[index];
  }

  private global(): Map<string, HarEntry> {
    if (!this.globalIndex) {
      const index = new Map<string, HarEntry>();
      const { store, set } = this.options;
      const sets = store.sets().filter((s) => s !== set).concat(store.sets().includes(set) ? [set] : []);

      sets.forEach((s) => store.files(s).forEach((file) => {
        const har = store.readFile(file);

        har?.log.entries.forEach((entry) => {
          if (!entry._continuation) {
            this.origins.set(entry, har.log._origin);
            index.set(this.entryKey(entry), entry);
          }
        });
      }));

      console.log(`[e2e integration] indexed ${ index.size } distinct requests across ${ sets.length } recording sets`);
      this.globalIndex = index;
    }

    return this.globalIndex;
  }

  private learnWrittenSecrets(pathname: string, body: Buffer) {
    const written = this.spec?.writtenSecrets;

    if (!written || !body.length || body.length > MAX_TEXT || !/\/v[13]\/secrets\b/.test(pathname)) {
      return;
    }

    try {
      const json = JSON.parse(body.toString('utf8'));

      if (json?.data && typeof json.data === 'object') {
        Object.entries(json.data).forEach(([k, v]) => {
          if (typeof v === 'string' && v.length) {
            written.set(k, v);
          }
        });
      }
      if (json?.stringData && typeof json.stringData === 'object') {
        Object.entries(json.stringData).forEach(([k, v]) => {
          if (typeof v === 'string' && v.length) {
            written.set(k, Buffer.from(v, 'utf8').toString('base64'));
          }
        });
      }
    } catch {}
  }

  private restoreWrittenSecrets(text: string): string {
    const written = this.spec?.writtenSecrets;

    if (!written?.size || (!text.includes(PLACEHOLDER_B64) && !text.includes(PLACEHOLDER))) {
      return text;
    }

    try {
      const json = JSON.parse(text);
      let changed = false;
      const walk = (node: any) => {
        if (!node || typeof node !== 'object') {
          return;
        }
        if (Array.isArray(node)) {
          node.forEach(walk);

          return;
        }
        if (node.data && typeof node.data === 'object' && !Array.isArray(node.data)) {
          Object.entries(node.data).forEach(([k, v]) => {
            if (v === PLACEHOLDER_B64 && written.has(k)) {
              node.data[k] = written.get(k);
              changed = true;
            }
          });
        }
        Object.values(node).forEach(walk);
      };

      walk(json);

      return changed ? JSON.stringify(json) : text;
    } catch {
      return text;
    }
  }

  private learnAliases(pathAndQuery: string, body: Buffer, entry: HarEntry) {
    const aliases = this.spec?.aliases;

    if (!aliases) {
      return;
    }

    const live = dynamicTokens(`${ decode(pathAndQuery) }\n${ body.length <= MAX_TEXT ? body.toString('utf8') : '' }`);

    if (!live.length) {
      return;
    }

    const recorded = dynamicTokens(`${ decode(pathOf(entry.request.url)) }\n${ entry.request.postData?.text || '' }`);

    if (recorded.length !== live.length) {
      return;
    }

    recorded.forEach((r, i) => {
      if (r !== live[i]) {
        aliases.set(r, live[i]);
      }
    });
  }

  private rewrite(text: string, entry?: HarEntry): string {
    let out = text;
    const recordedOrigin = entry ? this.origins.get(entry) : undefined;

    if (recordedOrigin && recordedOrigin !== this.origin) {
      out = out.split(recordedOrigin).join(this.origin).split(`//${ new URL(recordedOrigin).host }`).join(`//${ this.host }`);
    }

    const aliases = this.spec?.aliases;

    if (aliases?.size) {
      out = out.replace(DYNAMIC_TOKEN, (m) => aliases.get(m) || m);
      aliases.forEach((live, recorded) => {
        if (recorded.startsWith('helm-operation-') && out.includes(recorded)) {
          out = out.split(recorded).join(live);
        }
      });
    }

    return out;
  }

  private responseBody(entry: HarEntry): Buffer {
    const file = entry.response.content._file;
    const body = (file && this.options.store.readBody(file)) || Buffer.alloc(0);

    if (!body.length || !isText(entry.response.content.mimeType)) {
      return body;
    }

    const revision = entry.response.content._revision;
    const text = body.toString('utf8');
    const withRevision = revision ? text.replace(`"revision":"${ REVISION }"`, `"revision":"${ revision }"`) : text;
    const rewritten = this.restoreWrittenSecrets(this.rewrite(withRevision, entry));

    return rewritten === text ? body : Buffer.from(rewritten);
  }

  private onUpgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer) {
    const url = new URL(req.url || '/', this.origin);

    socket.on('error', () => socket.destroy());

    if (this.options.devServerUrl && (url.pathname === '/ws' || url.pathname.startsWith('/sockjs-node'))) {
      socket.destroy();

      return;
    }

    if (this.options.mode === 'generate') {
      this.recordSocket(req, socket, head, url);
    } else {
      this.replaySocket(req, socket, head, url);
    }
  }

  private recordSocket(req: http.IncomingMessage, socket: Duplex, head: Buffer, url: URL) {
    const upstreamOrigin = new URL(this.options.upstream as string);
    const target = new URL(`${ url.pathname }${ url.search }`, upstreamOrigin);

    target.protocol = upstreamOrigin.protocol === 'http:' ? 'ws:' : 'wss:';

    const protocols = `${ req.headers['sec-websocket-protocol'] || '' }`.split(',').map((p) => p.trim()).filter((p) => !!p);
    const headers: { [name: string]: string } = {
      origin:              upstreamOrigin.origin,
      'x-api-host':        this.host,
      'x-forwarded-host':  this.host,
      'x-forwarded-proto': 'https',
    };

    ['cookie', 'authorization', 'user-agent'].forEach((name) => {
      if (req.headers[name]) {
        headers[name] = `${ req.headers[name] }`;
      }
    });

    const upstream = new WebSocket(target.toString(), protocols, { headers, rejectUnauthorized: false });

    upstream.on('unexpected-response', (_, res) => {
      socket.end(`HTTP/1.1 ${ res.statusCode } ${ res.statusMessage }\r\n\r\n`);
    });
    upstream.on('error', () => socket.destroy());
    upstream.on('open', () => {
      this.wss.handleUpgrade(req, socket, head, (client) => {
        const recorded: RecordedSocket = {
          url, scope: this.scope, entry: this.socketEntry(url, this.scope, false), openedAt: Date.now()
        };
        const frame = (type: 'send' | 'receive', data: RawData, isBinary: boolean, opcode = isBinary ? 2 : 1) => {
          const { scope, openedAt } = recorded;

          if (scope.closed) {
            return;
          }

          const buffer = toBuffer(data);
          const last = scope.lastWrite;
          const now = Date.now();

          recorded.entry._webSocketMessages?.push({
            type,
            time:   now / 1000,
            opcode,
            data:   buffer.toString(isBinary ? 'base64' : 'utf8'),
            _after: last?.anchor,
            _since: now - Math.max(last?.at || 0, openedAt),
          });
        };
        const closed = () => this.recordedSockets.delete(recorded);

        recorded.scope.recorded.push({ entry: recorded.entry });
        this.recordedSockets.add(recorded);

        upstream.on('message', (data, isBinary) => {
          frame('receive', data, isBinary);
          if (client.readyState === WebSocket.OPEN) {
            client.send(toBuffer(data), { binary: isBinary });
          }
        });
        client.on('message', (data, isBinary) => {
          frame('send', data, isBinary);
          if (upstream.readyState === WebSocket.OPEN) {
            upstream.send(toBuffer(data), { binary: isBinary });
          }
        });
        upstream.on('close', (code, reason) => {
          if (client.readyState === WebSocket.OPEN) {
            frame('receive', Buffer.from(`${ closeCode(code) }`), false, CLOSE_OPCODE);
          }
          closed();
          client.close(closeCode(code), reason);
        });
        client.on('close', (code, reason) => {
          closed();
          upstream.close(closeCode(code), reason);
        });
        upstream.on('error', () => client.terminate());
        client.on('error', () => upstream.terminate());
      });
    });
  }

  private replaySocket(req: http.IncomingMessage, socket: Duplex, head: Buffer, url: URL) {
    const scope = this.scope;
    const entry = this.lookup(keyFor(SOCKET, `${ url.pathname }${ url.search }`), scope);
    const subscribe = url.pathname.endsWith('/subscribe');
    const steve = subscribe && /\/v1\/subscribe$/.test(url.pathname);

    if (!entry) {
      scope.misses.push(`${ SOCKET } ${ url.pathname }${ url.search }`);
    }
    replayLog(scope, `WS ${ url.pathname }${ url.search } opened, replaying ${ entry ? `'${ entry.pageref }'` : 'nothing' }`);

    this.wss.handleUpgrade(req, socket, head, (client) => {
      const replay: SocketReplay = new SocketReplay(client, url, scope, entry, subscribe, steve, (text, from) => this.rewrite(text, from), () => {
        this.replayedSockets.delete(replay);
      });

      this.replayedSockets.add(replay);
    });
  }
}
