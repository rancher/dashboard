import { actions, getters, mutations } from '../subscribe';
import { REVISION_TOO_OLD } from '../../../utils/socket';
import { STEVE_WATCH_MODE } from '../../../types/store/subscribe.types';
import backOff from '../../../utils/back-off';
import { SteveWatchEventListenerManager } from '../../subscribe-events';
import { STEVE_RESPONSE_CODE } from '../../../types/rancher/steve.api';
import { keyForSubscribe } from '../resourceWatcher';

describe('steve: subscribe', () => {
  describe('actions', () => {
    describe('watch', () => {
      const state = { listenerManager: new SteveWatchEventListenerManager() };
      const getters = {
        normalizeType:   (type: string) => type,
        schemaFor:       () => null,
        inError:         () => false,
        watchStarted:    () => false,
        listenerManager: state.listenerManager,
        typeRegistered:  () => true,
      };
      const rootGetters = {
        'type-map/isSpoofed': () => false,
        'features/get':       () => false,
      };

      const type = 'test';
      const selector = undefined;
      const id = undefined;
      const revision = 1;
      const namespace = undefined;
      const stop = false;
      const force = undefined;

      it('no schema', () => {
        const dispatch = jest.fn();

        actions.watch({
          state, dispatch, getters, rootGetters
        }, {
          type, selector, id, revision, namespace, stop, force
        });

        expect(dispatch).toHaveBeenCalledWith('send', {
          resourceType:    type,
          resourceVersion: revision.toString(),

        });
      });

      it('schema with watch verb', () => {
        const dispatch = jest.fn();
        const testGetters = {
          ...getters,
          schemaFor: (type: string) => ({ attributes: { verbs: ['watch'] } }),
        };

        actions.watch({
          state, dispatch, getters: testGetters, rootGetters
        }, {
          type, selector, id, revision, namespace, stop, force
        });

        expect(dispatch).toHaveBeenCalledWith('send', {
          resourceType:    type,
          resourceVersion: revision.toString(),
        });
      });

      it('schema with no watch verb', () => {
        const dispatch = jest.fn();
        const testGetters = {
          ...getters,
          schemaFor: (type: string) => ({ attributes: { verbs: [] } }),
        };

        actions.watch({
          state, dispatch, getters: testGetters, rootGetters
        }, {
          type, selector, id, revision, namespace, stop, force
        });

        expect(dispatch).not.toHaveBeenCalled();
      });

      it('don\'t watch when the watch is in error', () => {
        const dispatch = jest.fn();
        const testGetters = {
          ...getters,
          inError: (params: any) => true,
        };

        actions.watch({
          state, dispatch, getters: testGetters, rootGetters
        }, {
          type, selector, id, revision, namespace, stop, force
        });

        expect(dispatch).not.toHaveBeenCalled();
      });
    });

    describe('unwatch', () => {
      const type = 'pod';
      const changesWatch = {
        type, namespace: 'ns-a', mode: STEVE_WATCH_MODE.RESOURCE_CHANGES
      };
      const idWatch = {
        type, namespace: 'ns-b', id: 'pod-1'
      };

      const unwatch = actions.unwatch as (ctx: any, params: any) => void;
      const makeCtx = ({ started = [], hasEventListeners = false }: { started?: any[], hasEventListeners?: boolean } = {}) => {
        const state = { started };

        return {
          state,
          commit:   jest.fn(),
          dispatch: jest.fn(),
          getters:  {
            storeName:           'test',
            schemaFor:           () => ({ id: type }),
            normalizeType:       (type: string) => type,
            typeRegistered:      () => true,
            inError:             () => false,
            nextResourceVersion: () => null,
            watchesOfType:       getters.watchesOfType(state),
            watchStarted:        getters.watchStarted(state),
            listenerManager:     {
              hasStandardWatch:  () => false,
              hasEventListeners: () => hasEventListeners,
              setStandardWatch:  jest.fn(),
            },
          },
          rootGetters: {
            'type-map/isSpoofed': () => false,
            'management/byId':    () => undefined,
          },
        };
      };

      describe('all watches of a type', () => {
        it.each([
          ['namespaced resource.changes watch', changesWatch],
          ['watch of a single resource', idWatch],
        ])('should mark the %s as stopped', (_, watch) => {
          const ctx = makeCtx({ started: [changesWatch, idWatch] });

          unwatch(ctx, { type, all: true });

          expect(ctx.commit).toHaveBeenCalledWith('setWatchStopped', watch);
        });

        it.each([
          ['namespaced resource.changes watch', changesWatch],
          ['watch of a single resource', idWatch],
        ])('should ask the backend to stop the %s', (_, watch) => {
          const ctx = makeCtx({ started: [changesWatch, idWatch] });

          unwatch(ctx, { type, all: true });

          expect(ctx.dispatch).toHaveBeenCalledWith('watch', { ...watch, stop: true });
        });

        it('should not stop watches of another type', () => {
          const other = { type: 'node' };
          const ctx = makeCtx({ started: [changesWatch, other] });

          unwatch(ctx, { type, all: true });

          expect(ctx.dispatch).not.toHaveBeenCalledWith('watch', expect.objectContaining({ type: other.type }));
        });
      });

      describe('all watches of a type, through the watch action', () => {
        it('should send a stop message for a namespaced resource.changes watch', () => {
          const ctx = makeCtx({ started: [changesWatch] });

          ctx.dispatch.mockImplementation((action: string, params: any) => {
            if (action === 'watch') {
              return actions.watch(ctx, params);
            }
          });

          unwatch(ctx, { type, all: true });

          expect(ctx.dispatch).toHaveBeenCalledWith('send', expect.objectContaining({
            resourceType: type,
            namespace:    changesWatch.namespace,
            mode:         changesWatch.mode,
            stop:         true,
          }));
        });
      });

      describe('single watch', () => {
        it('should reset the back off processes of only that watch', () => {
          const ctx = makeCtx({ started: [changesWatch] });

          unwatch(ctx, changesWatch);

          const [, { type: resetType, compareWatches }] = ctx.dispatch.mock.calls.find(([action]) => action === 'resetWatchBackOff');

          expect(resetType).toStrictEqual(type);
          expect(compareWatches(changesWatch)).toBe(true);
          expect(compareWatches({ ...changesWatch, namespace: 'ns-other' })).toBe(false);
        });

        it('should ask the backend to stop the watch', () => {
          const ctx = makeCtx({ started: [changesWatch] });

          unwatch(ctx, changesWatch);

          expect(ctx.dispatch).toHaveBeenCalledWith('watch', {
            ...changesWatch, id: undefined, selector: undefined, stop: true
          });
        });

        it('should not ask the backend to stop a watch that was never started', () => {
          const ctx = makeCtx({ started: [idWatch] });

          unwatch(ctx, changesWatch);

          expect(ctx.dispatch).not.toHaveBeenCalledWith('watch', expect.anything());
        });
      });

      describe('watch with event listeners', () => {
        it.each([
          ['all watches of a type', { type, all: true }],
          ['a single watch', changesWatch],
        ])('should not stop the watch when unwatching %s', (_, params) => {
          const ctx = makeCtx({ started: [changesWatch], hasEventListeners: true });

          unwatch(ctx, params);

          expect(ctx.dispatch).not.toHaveBeenCalledWith('watch', expect.anything());
        });
      });
    });

    describe('ws.resource.error', () => {
      it('handle no permission error', () => {
        const commit = jest.fn();
        const getters = { storeName: 'storeName' };
        const dispatch = undefined;

        const msg = { data: { error: 'the server does not allow this method on the requested resource' } };

        actions['ws.resource.error']({
          getters, commit, dispatch
        }, msg);
        expect(commit).toHaveBeenCalledWith('setInError', { msg, reason: 'NO_PERMS' });
      });
    });

    describe('ws.resource.create', () => {
      const makeCtx = (overrides: Record<string, any> = {}) => ({
        state:   { debugSocket: false, queue: [] },
        getters: {
          storeName:     'cluster',
          normalizeType: (t: string) => t,
          typeEntry:     () => ({ revision: 0 }),
          havePage:      () => null,
          haveNamespace: () => null,
          ...overrides.getters,
        },
        rootGetters: {
          isAllNamespaces: true,
          ...overrides.rootGetters,
        },
        dispatch: jest.fn(),
        commit:   jest.fn(),
        ...overrides,
      });

      it('notifies the worker about a new schema via updateSchema and still queues a load', () => {
        const postMessage = jest.fn();
        const ctx = makeCtx();

        // Simulate a worker being registered for this store
        (actions['ws.resource.create'] as any).call(
          { $workers: { cluster: { postMessage } } },
          ctx,
          { data: { type: 'schema', id: 'my.io.crd' }, revision: '1' }
        );

        expect(postMessage).toHaveBeenCalledWith({ updateSchema: { type: 'schema', id: 'my.io.crd' } });
        expect(ctx.state.queue).toStrictEqual([
          {
            action: 'dispatch', event: 'load', body: { type: 'schema', id: 'my.io.crd' }
          },
        ]);
      });

      it('does not notify the worker for non-schema resource creates, but still queues a load', () => {
        const postMessage = jest.fn();
        const ctx = makeCtx();

        (actions['ws.resource.create'] as any).call(
          { $workers: { cluster: { postMessage } } },
          ctx,
          { data: { type: 'pod', id: 'my-pod' }, revision: '1' }
        );

        expect(postMessage).not.toHaveBeenCalled();
        expect(ctx.state.queue).toStrictEqual([
          {
            action: 'dispatch', event: 'load', body: { type: 'pod', id: 'my-pod' }
          },
        ]);
      });

      it('still queues a load when no worker is registered', () => {
        const ctx = makeCtx();

        (actions['ws.resource.create'] as any).call(
          { $workers: {} },
          ctx,
          { data: { type: 'schema', id: 'my.io.crd' }, revision: '1' }
        );

        expect(ctx.state.queue).toStrictEqual([
          {
            action: 'dispatch', event: 'load', body: { type: 'schema', id: 'my.io.crd' }
          },
        ]);
      });
    });

    describe('fetchPageResources', () => {
      const dispatch = jest.fn();
      const getters = {
        backOffId:    jest.fn(),
        typeEntry:    jest.fn(),
        canBackoff:   jest.fn(),
        watchStarted: jest.fn(),
        inError:      jest.fn(),
      };
      let backOffSpy: any;
      const context = {};

      const fetchPageResources = actions.fetchPageResources as (
        this: typeof context,
        ctx: { getters: typeof getters, dispatch: jest.Mock },
        payload: { opt: object, storePagination: object, params: object, backOffId?: string },
      ) => Promise<void>;

      beforeEach(() => {
        jest.clearAllMocks();
        backOffSpy = {
          getBackOff: jest.spyOn(backOff, 'getBackOff'),
          reset:      jest.spyOn(backOff, 'reset'),
          recurse:    jest.spyOn(backOff, 'recurse'),
        };
        getters.backOffId.mockReturnValue('backoff-id');
        getters.typeEntry.mockReturnValue({ revision: '10' });
        backOffSpy.getBackOff.mockReturnValue({ metadata: { revision: '10' } } as any);
        backOffSpy.recurse.mockResolvedValue(undefined);
      });

      afterEach(() => {
        jest.restoreAllMocks();
      });

      it('should abort if current revision is newer than target revision', async() => {
        // Current (10) > Target (5)
        const params = {
          resourceType: 'type', namespace: 'ns', revision: '5'
        };

        await fetchPageResources.call(context, { getters, dispatch }, {
          opt: {}, storePagination: {}, params
        });

        expect(backOffSpy.recurse).not.toHaveBeenCalled();
      });

      it('should reset backoff if target revision is newer than active revision', async() => {
        // Active (10) < Target (15)
        const params = {
          resourceType: 'type', namespace: 'ns', revision: '15'
        };

        await fetchPageResources.call(context, { getters, dispatch }, {
          opt: {}, storePagination: {}, params
        });

        expect(backOffSpy.reset).toHaveBeenCalledWith('backoff-id');
        expect(backOffSpy.recurse).toHaveBeenCalledWith(expect.objectContaining({
          id:       'backoff-id',
          metadata: { revision: '15' }
        }));
      });

      it('should recurse if revisions are valid', async() => {
        const params = {
          resourceType: 'type', namespace: 'ns', revision: '10'
        };

        await fetchPageResources.call(context, { getters, dispatch }, {
          opt: {}, storePagination: {}, params
        });

        expect(backOffSpy.recurse).toHaveBeenCalledWith(expect.objectContaining({
          id:       'backoff-id',
          metadata: { revision: '10' }
        }));
      });

      it('should not reset backoff if target revision is the same as active revision', async() => {
        const params = {
          resourceType: 'type', namespace: 'ns', revision: '10'
        };

        await fetchPageResources.call(context, { getters, dispatch }, {
          opt: {}, storePagination: {}, params
        });

        expect(backOffSpy.reset).not.toHaveBeenCalledWith('backoff-id');
      });

      it('should use a supplied backOffId', async() => {
        const params = {
          resourceType: 'type', namespace: 'ns', revision: '10'
        };

        await fetchPageResources.call(context, { getters, dispatch }, {
          opt: {}, storePagination: {}, params, backOffId: 'supplied-id'
        });

        expect(getters.backOffId).not.toHaveBeenCalledWith(params, 'fetchPageResources');
        expect(backOffSpy.recurse).toHaveBeenCalledWith(expect.objectContaining({ id: 'supplied-id' }));
      });

      it('should not throw if the back off process fails', async() => {
        const params = {
          resourceType: 'type', namespace: 'ns', revision: '10'
        };

        jest.spyOn(console, 'info').mockImplementation(() => {});
        backOffSpy.recurse.mockRejectedValue(new Error('Failed call'));

        await expect(fetchPageResources.call(context, { getters, dispatch }, {
          opt: {}, storePagination: {}, params
        })).resolves.toBeUndefined();
      });

      describe('recurse options', () => {
        const params = {
          resourceType: 'type', namespace: 'ns', revision: '10'
        };
        let recurseArgs: any;

        beforeEach(async() => {
          await fetchPageResources.call(context, { getters, dispatch }, {
            opt: {}, storePagination: { request: { filter: 'foo' } }, params
          });
          recurseArgs = backOffSpy.recurse.mock.calls[0][0];
        });

        it('canFn should return false if socket closed', () => {
          getters.canBackoff.mockReturnValue(false);
          expect(recurseArgs.canFn()).toBe(false);
          expect(getters.canBackoff).toHaveBeenCalledWith();
        });

        it('canFn should return false if watch not started and not in REVISION_TOO_OLD error', () => {
          getters.canBackoff.mockReturnValue(true);
          getters.watchStarted.mockReturnValue(false);
          getters.inError.mockReturnValue('some-other-error');
          expect(recurseArgs.canFn()).toBe(false);
        });

        it('canFn should return true if watch started', () => {
          getters.canBackoff.mockReturnValue(true);
          getters.watchStarted.mockReturnValue(true);
          expect(recurseArgs.canFn()).toBe(true);
        });

        it('canFn should return true if watch not started but in REVISION_TOO_OLD error', () => {
          getters.canBackoff.mockReturnValue(true);
          getters.watchStarted.mockReturnValue(false);
          getters.inError.mockReturnValue(REVISION_TOO_OLD);
          expect(recurseArgs.canFn()).toBe(true);
        });

        it('continueOnError should return true for UNKNOWN_REVISION error', async() => {
          const err = { status: 400, code: STEVE_RESPONSE_CODE.UNKNOWN_REVISION };

          expect(await recurseArgs.continueOnError(err)).toBe(true);
        });

        it('delayedFn should dispatch findPage', async() => {
          await recurseArgs.delayedFn();
          expect(dispatch).toHaveBeenCalledWith('findPage', {
            type: 'type',
            opt:  {
              namespaced: 'ns',
              revision:   '10',
              filter:     'foo'
            }
          });
        });
      });
    });

    describe('resyncWatch', () => {
      it('should fetch resources, forcing a re-watch with the supplied backOffId', async() => {
        const dispatch = jest.fn();
        const params = {
          resourceType: 'pod', mode: STEVE_WATCH_MODE.RESOURCE_CHANGES, backOffId: 'backoff-id'
        };

        jest.spyOn(console, 'info').mockImplementation(() => {});

        await actions.resyncWatch({ getters: { storeName: 'test' }, dispatch }, params);

        expect(dispatch).toHaveBeenCalledWith('fetchResources', {
          params:    { resourceType: 'pod', mode: STEVE_WATCH_MODE.RESOURCE_CHANGES },
          backOffId: 'backoff-id',
          opt:       { force: true, forceWatch: true }
        });
      });
    });

    describe('reset back off when the socket stops', () => {
      const rootGetters = { 'management/byId': () => ({ value: JSON.stringify({ disableWebsocketNotification: true }) }) };

      type SocketStopCtx = {
        state: object, getters: { storeName: string }, dispatch: jest.Mock, commit: jest.Mock, rootGetters: typeof rootGetters
      };
      const socketStopActions: [string, (this: object, ctx: SocketStopCtx) => Promise<unknown>][] = [
        ['closed', actions.closed],
        ['error', actions.error],
        ['unsubscribe', actions.unsubscribe],
      ];

      it.each(socketStopActions)('%s should reset the back off processes', async(_, action) => {
        const dispatch = jest.fn();

        await action.call({}, {
          state: {}, getters: { storeName: 'test' }, dispatch, commit: jest.fn(), rootGetters
        });

        expect(dispatch).toHaveBeenCalledWith('resetWatchBackOff');
      });
    });
  });

  describe('getters', () => {
    describe('backOffId', () => {
      const obj = { type: 'pod' };

      it.each([
        ['management', 'fetch', 'management:type=pod,namespace=,id=,selector=,mode=:detail=fetch'],
        ['cluster', 'fetch', 'cluster:type=pod,namespace=,id=,selector=,mode=:detail=fetch'],
        ['management', '', 'management:type=pod,namespace=,id=,selector=,mode='],
      ])('should prefix the %s store name (postfix "%s")', (storeName, postFix, expected) => {
        expect(getters.backOffId({}, { storeName })(obj, postFix)).toStrictEqual(expected);
      });
    });

    describe('canBackoff', () => {
      it.each([
        ['connected', true, { socket: { state: 'connected' } }],
        ['disconnected', false, { socket: { state: 'disconnected' } }],
        ['missing', false, {}],
      ])('when the store socket is %s should return %p', (_, expected, state) => {
        expect(getters.canBackoff(state)()).toBe(expected);
      });
    });

    describe('nextResourceVersion', () => {
      const myType = 'myType';
      const myId = `myId`;

      type Revision = string | number | null | undefined

      const createState = (revision?: Revision, cachedList?: any[] ) => {
        const typeState: any = {};

        if (revision !== undefined) {
          typeState.revision = revision;
        }
        if (cachedList !== undefined) {
          typeState.list = cachedList;
        } else {
          typeState.list = [];
        }

        return { types: { [myType.toLocaleLowerCase()]: typeState } };
      };

      const createGetters = (revision?: Revision) => {
        return {
          byId: (type: any, id: any) => {
            expect(type).toBe(myType.toLowerCase());
            expect(id).toBe(myId);

            return { metadata: { resourceVersion: revision } };
          }
        };
      };

      it.each([
        ['Is String, Return String', createGetters('abc'), myId, 'abc'],
        // This catches old parseInt errors
        ['Is String, Return String (integer prefix)', createGetters('123-abc'), myId, '123-abc'],
        // This catches old parseInt errors
        ['Is String, Return String (integer postfix)', createGetters('abc-123'), myId, 'abc-123'],
        ['Is 0, Return Null', createGetters(0), myId, null],
        ['Is Number, Return Number', createGetters(123), myId, 123],
        ['Is Missing (null), Return Null', createGetters(null), myId, null],
        ['Is Missing (undefined), Return Null', createGetters(undefined), myId, null],
      ])('test revision from a single resource - %s', (_, storeGetters, id, expected) => {
        expect(getters.nextResourceVersion(createState(), storeGetters)(myType, id)).toBe(expected);
      });

      const createResource = (revision: Revision) => ({ metadata: { resourceVersion: revision } });

      it.each([
        ['Is String, Return String', createState('abc'), 'abc'],
        ['Is String, Return String (integer prefix)', createState('123-abc'), '123-abc'],
        ['Is String, Return String (integer postfix)', createState('abc-123'), 'abc-123'],
        ['Is 0, Return Null (nothing in cache)', createState(0), null],
        ['Is 0, Return Number (numbers in cache)', createState(0, [createResource(1), createResource(2), createResource(3)]), 3],
        ['Is 0, Return Number (numbers and strings in cache)', createState(0, [createResource(1), createResource('abc-2'), createResource('3-abc')]), 1],
        ['Is 0, Return Null (only strings in cache)', createState(0, [createResource('abc'), createResource('abc-2'), createResource('3-abc')]), null],
        ['Is missing (undefined), Return Null ', createState(undefined), null],
        ['Is missing (null), Return Null', createState(null), null],
      ])('test revision from a collection - %s', (_, state, expected) => {
        expect(getters.nextResourceVersion(state, {})(myType)).toBe(expected);
      });
    });
  });

  describe('backoff', () => {
    const waitForBackOff = async(advanceTimersByTime = 20000) => {
      jest.advanceTimersByTime(advanceTimersByTime);
      // jest.advanceTimersByTime(advanceTimersByTime);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    };

    describe('stale cache in replicate that handles watch', () => {
      /**
        1. ui makes http request.
          - it's handled by up-to-date replica A
          - response contains an up-to-date revision X
        2. ui makes watch request referencing up-to-date revision X from A
          - it's received by replica B with a stale cache which does not contain revision X.
          - replicate B rejects watch with unknown revision message (i.e. 'too old')
        3. ui receives unknown revision and makes a new request
          - this should backoff until eventually succeeding
       */

      interface WatchFixture {
        ctx: ReturnType<typeof initStore>;
        obj: typeof obj;
        msg: typeof msg;
      }

      interface RevisionedWatchFixture extends WatchFixture {
        revision: number;
      }

      const startWatch = ({
        ctx,
        obj, msg,
        revision
      }: RevisionedWatchFixture) => {
        const {
          state, dispatch, getters, rootGetters, commit
        } = ctx;

        // call watch
        actions.watch({
          state, dispatch, getters, rootGetters, commit
        }, {
          ...obj,
          revision,
          mode:  STEVE_WATCH_MODE.RESOURCE_CHANGES,
          force: true,
        });

        expect(dispatch).toHaveBeenNthCalledWith(1, 'send', {
          debounceMs:      4000,
          mode:            'resource.changes',
          resourceType:    obj.type,
          resourceVersion: revision.toString(),
        });

        // Receive start from BE
        actions['ws.resource.start']({
          state, dispatch, getters, commit
        }, { ...msg });

        expect(dispatch).toHaveBeenCalledTimes(1);
        dispatch.mockClear();
      };

      const errorWatch = ({
        ctx,
        obj, msg,
      }: WatchFixture) => {
        const {
          state, dispatch, getters, commit
        } = ctx;

        // Receive error from BE
        actions['ws.resource.error']({
          dispatch, getters, commit
        }, {
          ...msg,
          data: { error: 'too old' }
        });
        expect(state.inError).toStrictEqual(
          {
            'type=abc,namespace=,id=,selector=,mode=resource.changes': {
              obj: {
                type: msg.resourceType,
                mode: msg.mode,
              },
              reason: REVISION_TOO_OLD
            }
          }
        );

        // Receive stop from BE
        actions['ws.resource.stop']({
          state, dispatch, getters, commit
        }, { ...msg });
        // stop tries to watch again, however we're in error so will be ignored
        expect(dispatch).toHaveBeenNthCalledWith(1, 'watch', {
          id: undefined, mode: STEVE_WATCH_MODE.RESOURCE_CHANGES, namespace: undefined, selector: undefined, standardWatch: true, type: obj.type
        });

        dispatch.mockClear();
      };

      const cycleFail = async({
        ctx,
        obj, msg,
        revision,
        tooManyTries = false,
      }: RevisionedWatchFixture & { tooManyTries?: boolean }) => {
        const { dispatch } = ctx;

        startWatch({
          ctx, obj, msg, revision
        });
        errorWatch({
          ctx, obj, msg
        });

        await waitForBackOff(50000);
        await waitForBackOff(50000);

        if (tooManyTries) {
          expect(dispatch).toHaveBeenCalledTimes(0);
        } else {
          expect(dispatch).toHaveBeenCalledTimes(1);
          expect(dispatch).toHaveBeenCalledWith('resyncWatch', {
            ...msg,
            data: { error: 'too old' }
          });
        }

        await waitForBackOff();

        if (tooManyTries) {
          expect(dispatch).toHaveBeenCalledTimes(0);
        } else {
          expect(dispatch).toHaveBeenCalledTimes(1);
        }

        dispatch.mockClear();
      };

      const cycleSucceed = async({
        ctx,
        obj, msg,
        revision
      }: RevisionedWatchFixture) => {
        const { dispatch } = ctx;

        dispatch.mockImplementation(async(type: string) => {
          if (type === 'resyncWatch') {
            return Promise.resolve();
          }
        });

        startWatch({
          ctx, obj, msg, revision
        });

        await waitForBackOff();

        expect(dispatch).toHaveBeenCalledTimes(0);

        await waitForBackOff();

        expect(dispatch).toHaveBeenCalledTimes(0);

        dispatch.mockClear();
      };

      const dispatch = jest.fn();
      const rootGetters = {
        'type-map/isSpoofed': () => false,
        'management/byId':    () => ({ value: true })
      };
      const obj = { type: 'abc' };
      const msg = {
        resourceType: obj.type,
        mode:         STEVE_WATCH_MODE.RESOURCE_CHANGES,
      };

      const initStore = ({
        storeName = 'test',
        storeDispatch = dispatch,
        canBackoff = (): boolean => true,
      } = {}) => {
        const state = {
          started:         [],
          inError:         {},
          queue:           [],
          listenerManager: new SteveWatchEventListenerManager()
        };
        const _getters = {
          normalizeType:   (type: string) => type,
          schemaFor:       () => ({}),
          storeName,
          inError:         (...args: any[]) => getters.inError(state)(...args),
          watchStarted:    (...args: any[]) => getters.watchStarted(state)(...args),
          backOffId:       (...args: any[]) => getters.backOffId(state, _getters)(...args),
          canBackoff,
          listenerManager: state.listenerManager,
          typeRegistered:  () => true,
        };
        const commit = (type: string, ...args: any[]) => (mutations as Record<string, (...args: any[]) => void>)[type](state, ...args);

        return {
          state, dispatch: storeDispatch, getters: _getters, rootGetters, commit
        };
      };

      beforeAll(() => {
        jest.useFakeTimers();
      });

      afterEach(() => {
        backOff.resetAll();
        dispatch.mockClear();
      });

      // eslint-disable-next-line jest/expect-expect
      it('succeeds', async() => {
        jest.useFakeTimers();

        const ctx = initStore();

        await cycleSucceed({
          ctx, msg, obj, revision: 1
        });
      });

      // eslint-disable-next-line jest/expect-expect
      it('succeeds after a few failures', async() => {
        jest.useFakeTimers();

        const ctx = initStore();

        await cycleFail({
          ctx, msg, obj, revision: 1
        });
        await cycleFail({
          ctx, msg, obj, revision: 1
        });
        await cycleFail({
          ctx, msg, obj, revision: 1
        });
        await cycleFail({
          ctx, msg, obj, revision: 1
        });
        await cycleSucceed({
          ctx, msg, obj, revision: 1
        });
      });

      // eslint-disable-next-line jest/expect-expect
      it('never succeeds', async() => {
        const ctx = initStore();

        for (let i = 0; i < 10; i++) {
          await cycleFail({
            ctx, msg, obj, revision: 1
          });
        }

        await cycleFail({
          ctx, msg, obj, revision: 1, tooManyTries: true
        });
      });

      describe('multiple stores watching the same type', () => {
        const failWatch = (ctx: ReturnType<typeof initStore>) => {
          startWatch({
            ctx, obj, msg, revision: 1
          });
          errorWatch({
            ctx, obj, msg
          });
        };

        it('each store schedules resyncWatch', async() => {
          const dispatchA = jest.fn();
          const dispatchB = jest.fn();
          const ctxA = initStore({ storeName: 'cluster', storeDispatch: dispatchA });
          const ctxB = initStore({ storeName: 'management', storeDispatch: dispatchB });

          failWatch(ctxA);
          await waitForBackOff(0);
          failWatch(ctxB);

          await waitForBackOff(50000);
          await waitForBackOff(50000);

          expect(dispatchA).toHaveBeenCalledWith('resyncWatch', expect.objectContaining({ resourceType: obj.type }));
          expect(dispatchB).toHaveBeenCalledWith('resyncWatch', expect.objectContaining({ resourceType: obj.type }));
        });

        it('a store whose own socket is closed does not schedule resyncWatch', async() => {
          const dispatchA = jest.fn();
          const dispatchB = jest.fn();
          const ctxA = initStore({
            storeName: 'cluster', storeDispatch: dispatchA, canBackoff: () => false
          });
          const ctxB = initStore({ storeName: 'management', storeDispatch: dispatchB });

          failWatch(ctxA);
          failWatch(ctxB);

          await waitForBackOff(50000);
          await waitForBackOff(50000);

          expect(dispatchA).not.toHaveBeenCalledWith('resyncWatch', expect.anything());
          expect(dispatchB).toHaveBeenCalledWith('resyncWatch', expect.objectContaining({ resourceType: obj.type }));
        });
      });

      it('does not resync if the socket closes before the resync runs', async() => {
        const ctx = initStore();

        startWatch({
          ctx, obj, msg, revision: 1
        });
        errorWatch({
          ctx, obj, msg
        });
        await waitForBackOff(0);

        actions.resetWatchBackOff({
          state: ctx.state, getters: ctx.getters, commit: ctx.commit
        });

        await waitForBackOff(50000);
        await waitForBackOff(50000);

        expect(ctx.state.inError).toStrictEqual({});
        expect(dispatch).not.toHaveBeenCalledWith('resyncWatch', expect.anything());
      });
    });

    describe('resetWatchBackOff', () => {
      const resetWatchBackOff = actions.resetWatchBackOff as (ctx: object, args?: object) => void;
      const podWatch = { type: 'pod', mode: STEVE_WATCH_MODE.RESOURCE_CHANGES };
      const nodeWatch = { type: 'node', mode: STEVE_WATCH_MODE.RESOURCE_CHANGES };
      const tooOldError = { obj: { type: 'pod', namespace: 'ns-a' }, reason: REVISION_TOO_OLD };
      const noWatchError = { obj: { type: 'pod', namespace: 'ns-b' }, reason: 'NO_WATCH' };

      const initStore = async(storeName = 'test') => {
        const state = {
          started: [podWatch, nodeWatch],
          inError: {
            [keyForSubscribe(tooOldError.obj)]:  tooOldError,
            [keyForSubscribe(noWatchError.obj)]: noWatchError,
          },
        };
        const _getters = {
          storeName,
          backOffId: (...args: any[]) => getters.backOffId(state, _getters)(...args),
        };
        const commit = (type: string, ...args: any[]) => (mutations as Record<string, (...args: any[]) => void>)[type](state, ...args);
        const ids = {
          pod:    _getters.backOffId(podWatch, 'fetchPageResources'),
          node:   _getters.backOffId(nodeWatch, 'fetchPageResources'),
          tooOld: _getters.backOffId(tooOldError.obj, REVISION_TOO_OLD),
        };

        for (const id of Object.values(ids)) {
          await backOff.execute({
            id, description: id, delayedFn: jest.fn()
          });
        }

        return {
          ctx: {
            state, getters: _getters, commit
          },
          ids,
        };
      };

      beforeAll(() => {
        jest.useFakeTimers();
      });

      afterEach(() => {
        backOff.resetAll();
      });

      describe('with no filter', () => {
        it('should reset the back off of every started watch', async() => {
          const { ctx, ids } = await initStore();

          resetWatchBackOff(ctx);

          expect(backOff.getBackOff(ids.pod)).toBeUndefined();
          expect(backOff.getBackOff(ids.node)).toBeUndefined();
        });

        it('should reset the back off and clear the error of a watch that is too old', async() => {
          const { ctx, ids } = await initStore();

          resetWatchBackOff(ctx);

          expect(backOff.getBackOff(ids.tooOld)).toBeUndefined();
          expect(ctx.state.inError[keyForSubscribe(tooOldError.obj)]).toBeUndefined();
        });

        it('should keep errors for other reasons', async() => {
          const { ctx } = await initStore();

          resetWatchBackOff(ctx);

          expect(ctx.state.inError[keyForSubscribe(noWatchError.obj)]).toStrictEqual(noWatchError);
        });
      });

      it('should only reset watches of the given type', async() => {
        const { ctx, ids } = await initStore();

        resetWatchBackOff(ctx, { type: 'node' });

        expect(backOff.getBackOff(ids.node)).toBeUndefined();
        expect(backOff.getBackOff(ids.pod)).toBeDefined();
        expect(backOff.getBackOff(ids.tooOld)).toBeDefined();
      });

      it('should only reset watches matched by compareWatches', async() => {
        const { ctx, ids } = await initStore();

        resetWatchBackOff(ctx, { compareWatches: (entry: { namespace?: string }) => entry.namespace === 'ns-a' });

        expect(backOff.getBackOff(ids.tooOld)).toBeUndefined();
        expect(backOff.getBackOff(ids.pod)).toBeDefined();
        expect(backOff.getBackOff(ids.node)).toBeDefined();
      });

      it('should not reset started watches if resetStarted is false', async() => {
        const { ctx, ids } = await initStore();

        resetWatchBackOff(ctx, { resetStarted: false });

        expect(backOff.getBackOff(ids.pod)).toBeDefined();
        expect(backOff.getBackOff(ids.tooOld)).toBeUndefined();
      });

      it('should not reset watches in error if resetInError is false', async() => {
        const { ctx, ids } = await initStore();

        resetWatchBackOff(ctx, { resetInError: false });

        expect(backOff.getBackOff(ids.tooOld)).toBeDefined();
        expect(ctx.state.inError[keyForSubscribe(tooOldError.obj)]).toStrictEqual(tooOldError);
        expect(backOff.getBackOff(ids.node)).toBeUndefined();
      });

      it('should not reset the back off of another store watching the same type', async() => {
        const management = await initStore('management');
        const cluster = await initStore('cluster');

        resetWatchBackOff(management.ctx);

        expect(backOff.getBackOff(management.ids.pod)).toBeUndefined();
        expect(backOff.getBackOff(cluster.ids.pod)).toBeDefined();
        expect(backOff.getBackOff(cluster.ids.tooOld)).toBeDefined();
      });
    });
  });
});
