import {
  REGISTRATION_LABEL, REGISTRATION_NAMESPACE, REGISTRATION_SECRET, REGISTRATION_REQUEST_FILENAME, REGISTRATION_REQUEST_PREFIX,
  REGISTRATION_NOTIFICATION_ID
} from '../config/constants';
import { usePrimeRegistration } from './registration.composable';

let dispatchSpy = jest.fn();
const downloadSpy = jest.fn().mockReturnValue(Promise.resolve());
const namespaceRequest = {
  id: REGISTRATION_NAMESPACE, opt: { force: true }, type: 'namespace'
};

jest.mock('vuex', () => ({ useStore: () => ({ dispatch: dispatchSpy }) }));

/**
 * Store for a user allowed to read the registration secret and resources
 */
const createStore = (schemaFor = jest.fn().mockReturnValue({})): any => ({
  state:    {},
  dispatch: dispatchSpy,
  getters:  { 'management/schemaFor': schemaFor }
});

jest.mock('@shell/utils/download', () => ({ downloadFile: (...args: any) => downloadSpy(...args) }));

/**
 * Fake clock helper for pollResource (60s timeout for an offline request, polled every 2s).
 * Install before starting the polled flow, then advance past the timeout,
 * then restore. Keeps timer-driving logic out of the individual test bodies.
 *
 * jest 27 has no async timer advance, so we drive the sync clock and flush the
 * async setInterval callback chain with microtasks. An initial flush lets the
 * flow reach pollResource (so startTime is captured at the base `now`), then
 * each tick advances the clock past the 60s timeout.
 */
const flushMicrotasks = async(rounds = 20) => {
  for (let i = 0; i < rounds; i++) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
};

const useFakePollClock = () => {
  jest.useFakeTimers();
  let now = Date.now();
  const spy = jest.spyOn(Date, 'now').mockImplementation(() => now);

  return {
    advance: async() => {
      // Let the flow progress to pollResource so startTime is captured at `now`
      await flushMicrotasks();
      // 250 ticks * 250ms = 62.5s, past the first poll after the 60s timeout
      for (let i = 0; i < 250; i++) {
        now += 250;
        jest.advanceTimersByTime(250);
        await flushMicrotasks();
      }
    },
    restore: () => {
      jest.useRealTimers();
      spy.mockRestore();
    }
  };
};

/**
 * The registration secret, with the hash the SCC operator sets after it is saved
 */
const registrationSecretWith = (hash?: string) => ({
  metadata: {
    namespace: REGISTRATION_NAMESPACE,
    name:      REGISTRATION_SECRET,
    labels:    hash ? { [REGISTRATION_LABEL]: hash } : {}
  },
  data:   {},
  save:   () => Promise.resolve(),
  remove: () => Promise.resolve(),
});

/**
 * Mock a server whose secrets are read without a watch: each read of the registration secrets returns the next
 * of `secretReads` (the last one from then on), and there is a completed registration for each of the hashes
 * @returns how many times the secrets were read
 */
const mockHashSetLater = (secretReads: object[][], registrationHashes: string[], mode = 'online') => {
  let reads = 0;

  dispatchSpy = jest.fn().mockImplementation((action: string) => {
    switch (action) {
    case 'management/findPage':
      return Promise.resolve({ data: secretReads[Math.min(reads++, secretReads.length - 1)] });
    case 'management/create':
      return Promise.resolve(registrationSecretWith());
    case 'management/findAll':
      return Promise.resolve(registrationHashes.map((hash) => ({
        spec:     { mode },
        metadata: { labels: { [REGISTRATION_LABEL]: hash } },
        links:    { view: '123' },
        status:   { activationStatus: { activated: true }, currentCondition: { type: 'Done' } },
      })));
    default:
      return Promise.resolve();
    }
  });

  return () => reads;
};

describe('registration composable', () => {
  beforeEach(() => {
    dispatchSpy = jest.fn().mockReturnValue(Promise.resolve([]));
  });

  describe('when initialized', () => {
    it('should retrieve the registration secret and current registration', async() => {
      const regCode = 'whatever';
      const hash = 'anything';
      const secrets = [
        { metadata: { namespace: 'not me' } },
        { metadata: { name: 'also not me' } },
        {
          metadata: {
            namespace: REGISTRATION_NAMESPACE,
            name:      REGISTRATION_SECRET,
            labels:    { [REGISTRATION_LABEL]: hash }
          },
          data: { regCode: btoa(regCode) }
        },
      ];
      const registrations = [{
        spec:     { mode: 'online' },
        metadata: { labels: { [REGISTRATION_LABEL]: hash } },
        links:    { view: '123' },
        status:   {
          activationStatus: { activated: true },
          currentCondition: { type: 'Done' }
        },
      }];

      dispatchSpy = jest.fn()
        .mockReturnValueOnce(Promise.resolve({ data: secrets }))
        .mockReturnValue(Promise.resolve(registrations));
      const store = createStore();
      const {
        initRegistration, registrationCode, registration, registrationStatus
      } = usePrimeRegistration(store);

      await initRegistration();
      jest.setTimeout(0);

      expect(registrationCode.value).toStrictEqual(regCode);
      expect(registration.value.active).toStrictEqual(true);
      expect(registration.value.resourceLink).toStrictEqual('123');
      expect(registrationStatus.value).toStrictEqual('registered');
    });

    // Loading them into the store would replace any page of secrets a list is showing
    it('should read the registration secrets without storing them', async() => {
      const { initRegistration } = usePrimeRegistration(createStore());

      await initRegistration();

      const [, args] = dispatchSpy.mock.calls.find(([action]) => action === 'management/findPage');

      expect(args.type).toStrictEqual('secret');
      expect(args.opt.transient).toStrictEqual(true);
      expect(args.opt.pagination.projectsOrNamespaces[0].fields[0].value).toStrictEqual(REGISTRATION_NAMESPACE);
      expect(dispatchSpy).not.toHaveBeenCalledWith('management/findAll', expect.objectContaining({ type: 'secret' }));
    });

    it('should display the correct error message, prioritizing conditions without Failure', async() => {
      const regCode = 'whatever';
      const hash = 'anything';
      const errorMessage = 'Registration failed';
      const secrets = [
        { metadata: { namespace: 'not me' } },
        { metadata: { name: 'also not me' } },
        {
          metadata: {
            namespace: REGISTRATION_NAMESPACE,
            name:      REGISTRATION_SECRET,
            labels:    { [REGISTRATION_LABEL]: hash }
          },
          data: { regCode: btoa(regCode) }
        },
      ];
      const registrations = [{
        spec:     { mode: 'online' },
        metadata: { labels: { [REGISTRATION_LABEL]: hash } },
        links:    { view: '123' },
        status:   {
          activationStatus: { activated: false },
          currentCondition: {
            type:    'RegistrationActivated',
            message: errorMessage,
            reason:  'Give me a reason',
          },
        },
      }];

      dispatchSpy = jest.fn()
        .mockReturnValueOnce(Promise.resolve({ data: secrets }))
        .mockReturnValue(Promise.resolve(registrations));
      const store = createStore();
      const { initRegistration, errors } = usePrimeRegistration(store);

      await initRegistration();
      jest.setTimeout(0);

      expect(errors.value[0]).toStrictEqual(errorMessage);
    });
  });

  describe('downloading the registration certificate', () => {
    it('should retrieve and start download process', async() => {
      const expectation = 'whatever';
      const hash = 'anything';
      const createdSecret = {
        metadata: {
          namespace: REGISTRATION_NAMESPACE,
          name:      REGISTRATION_SECRET,
          labels:    { [REGISTRATION_LABEL]: hash }
        },
        data:   { registrationType: btoa('offline') },
        save:   () => Promise.resolve(),
        remove: () => Promise.resolve(),
      };
      const secrets = [
        {
          metadata: {
            namespace: REGISTRATION_NAMESPACE,
            name:      `${ REGISTRATION_REQUEST_PREFIX }whatever`,
            labels:    { [REGISTRATION_LABEL]: hash }
          },
          data: { request: expectation },
          save: () => {},
        },
      ];
      const registrations = [{
        spec:     { mode: 'offline' },
        metadata: { labels: { [REGISTRATION_LABEL]: hash } },
        links:    { view: '123' },
        status:   {
          activationStatus: { activated: false },
          currentCondition: { type: 'OfflineRequestReady' }
        },
      }];

      dispatchSpy = jest.fn()
        .mockReturnValueOnce(Promise.resolve(/** Ensure namespace */))
        .mockReturnValueOnce(Promise.resolve([])) // deleteSecret → getSecret (none)
        .mockReturnValueOnce(Promise.resolve(createdSecret)) // createSecret
        .mockReturnValueOnce(Promise.resolve({ data: secrets })) // poll findOfflineRequest
        .mockReturnValue(Promise.resolve(registrations));
      const store = createStore();
      const { downloadOfflineRequest } = usePrimeRegistration(store);

      const clock = useFakePollClock();
      const downloadPromise = downloadOfflineRequest(() => { });

      await clock.advance();
      await downloadPromise;
      clock.restore();

      expect(downloadSpy).toHaveBeenCalledWith(REGISTRATION_REQUEST_FILENAME, expectation, 'application/json');
    });

    it('should show an offline timeout message when the request secret is not ready', async() => {
      const expectation = 'registration.errors.timeout-offline-request';
      const createdSecret = {
        metadata: {
          namespace: REGISTRATION_NAMESPACE,
          name:      REGISTRATION_SECRET,
          labels:    {}
        },
        data:   { registrationType: btoa('offline') },
        save:   () => Promise.resolve(),
        remove: () => Promise.resolve(),
      };

      dispatchSpy = jest.fn()
        .mockReturnValueOnce(Promise.resolve(/** Ensure namespace */))
        .mockReturnValueOnce(Promise.resolve([])) // deleteSecret → getSecret
        .mockReturnValueOnce(Promise.resolve(createdSecret)) // createSecret
        .mockReturnValue(Promise.resolve([])); // poll never finds offline-request
      const store = createStore();
      const { downloadOfflineRequest, errors } = usePrimeRegistration(store);
      let resolved: boolean | undefined;

      const clock = useFakePollClock();
      const downloadPromise = downloadOfflineRequest((val: boolean) => {
        resolved = val;
      });

      await clock.advance();
      await downloadPromise;
      clock.restore();

      expect(resolved).toBe(false);
      expect(errors.value[0]).toStrictEqual(expectation);
    }, 15000);

    describe('while the request secret is not ready', () => {
      const isRead = ([action]: [string]) => action === 'management/findPage';

      const pollsUntilTimeout = async(poll: () => Promise<any>) => {
        dispatchSpy = jest.fn().mockImplementation((action: string) => {
          if (action === 'management/findPage') {
            return dispatchSpy.mock.calls.filter(isRead).length === 1 ? Promise.resolve({ data: [] }) : poll();
          }

          return Promise.resolve(action === 'management/create' ? {
            metadata: { labels: {} }, save: () => Promise.resolve(), remove: () => Promise.resolve()
          } : undefined);
        });

        const { downloadOfflineRequest } = usePrimeRegistration(createStore());
        const asyncButtonResolution = jest.fn();
        const clock = useFakePollClock();
        const downloadPromise = downloadOfflineRequest(asyncButtonResolution);

        await clock.advance();
        await downloadPromise;
        clock.restore();

        expect(asyncButtonResolution).toHaveBeenCalledWith(false);

        return dispatchSpy.mock.calls.filter(isRead).length - 1;
      };

      it('should read the secrets every two seconds', async() => {
        expect(await pollsUntilTimeout(() => Promise.resolve({ data: [] }))).toStrictEqual(30);
      });

      it('should not read them again while a read is pending', async() => {
        expect(await pollsUntilTimeout(() => new Promise(() => {}))).toStrictEqual(1);
      });
    });
  });

  describe('changing registration type', () => {
    it('should get a namespace', async() => {
      const { registerOnline } = usePrimeRegistration();

      await registerOnline((val: boolean) => true);

      expect(dispatchSpy).toHaveBeenCalledWith('management/find', namespaceRequest);
    });

    it('should create a new namespace if missing', async() => {
      dispatchSpy = jest.fn()
        .mockReturnValueOnce(Promise.reject(new Error('Namespace not found')))
        .mockReturnValue(Promise.resolve({ save: () => { } }));
      const { registerOnline } = usePrimeRegistration();

      await registerOnline((val: boolean) => true);

      expect(dispatchSpy).toHaveBeenCalledWith('management/find', namespaceRequest);
      expect(dispatchSpy).toHaveBeenCalledWith('management/create', {
        type:     'namespace',
        metadata: { name: REGISTRATION_NAMESPACE }
      });
    });

    it('should delete any existing secret', async() => {
      const { registerOnline } = usePrimeRegistration();

      await registerOnline((val: boolean) => true);

      expect(dispatchSpy).toHaveBeenCalledWith('management/find', namespaceRequest);
    });
  });

  describe('registering online', () => {
    it('should set status online', async() => {
      const {
        registerOnline,
        registrationStatus
      } = usePrimeRegistration();

      await registerOnline((val: boolean) => true);

      expect(registrationStatus.value).toStrictEqual('registering-online');
    });

    it('should reset offline certificate', async() => {
      const {
        registerOnline,
        offlineRegistrationCertificate,
      } = usePrimeRegistration();

      await registerOnline((val: boolean) => true);

      expect(offlineRegistrationCertificate.value).toBeNull();
    });

    it('should create a new registration', async() => {
      const hash = 'whatever';
      const secrets = {
        metadata: {
          namespace: REGISTRATION_NAMESPACE,
          name:      REGISTRATION_SECRET,
          labels:    { [REGISTRATION_LABEL]: hash }
        },
        data: { request: 'whatever' },
        save: () => {},
      };
      const registrations = [{
        spec:     { mode: 'online' },
        metadata: { labels: { [REGISTRATION_LABEL]: hash } },
        links:    { view: '123' },
        status:   {
          activationStatus: { activated: true },
          currentCondition: { type: 'Done' }
        },
      }];
      const secretRequest = {
        type:     'secret',
        metadata: {
          namespace: 'cattle-scc-system',
          name:      'scc-registration',
        },
        data: {
          regCode:          'dGVzdC1jb2Rl',
          registrationType: 'b25saW5l',
        },
      };

      dispatchSpy = jest.fn()
        .mockReturnValueOnce(Promise.resolve(/** Ensure namespace */))
        .mockReturnValueOnce(Promise.resolve([])) // deleteSecret → getSecret
        .mockReturnValueOnce(Promise.resolve(secrets)) // createSecret
        .mockReturnValueOnce(Promise.resolve(registrations));
      const {
        registrationCode,
        registerOnline,
        registration
      } = usePrimeRegistration();

      registrationCode.value = 'test-code';

      await registerOnline((val: boolean) => true);

      expect(dispatchSpy).toHaveBeenCalledTimes(5);
      expect(dispatchSpy).toHaveBeenCalledWith('management/find', namespaceRequest);
      expect(dispatchSpy).toHaveBeenCalledWith('management/create', secretRequest);
      expect(dispatchSpy).toHaveBeenCalledWith('management/findAll', { type: 'scc.cattle.io.registration' });
      expect(dispatchSpy).toHaveBeenCalledWith('notifications/remove', REGISTRATION_NOTIFICATION_ID);
      expect(registration.value.active).toStrictEqual(true);
    });

    it('should find the registration given the saved secret gets its hash later', async() => {
      // Read before the save, on the first poll, then with the hash
      const secretReads = mockHashSetLater([[], [registrationSecretWith()], [registrationSecretWith('new')]], ['new']);
      const { registrationCode, registerOnline, registration } = usePrimeRegistration(createStore());
      const asyncButtonResolution = jest.fn();
      const clock = useFakePollClock();

      registrationCode.value = 'test-code';
      const registerPromise = registerOnline(asyncButtonResolution);

      await clock.advance();
      await registerPromise;
      clock.restore();

      expect(asyncButtonResolution).toHaveBeenCalledWith(true);
      expect(registration.value.active).toStrictEqual(true);
      expect(secretReads()).toStrictEqual(3);
    });

    it('should not take the old registration for the new one given the new secret cannot be saved', async() => {
      // The old secret stays, so saving the new one fails
      mockHashSetLater([[registrationSecretWith('old')]], ['old']);
      const serve = dispatchSpy.getMockImplementation() as (action: string) => Promise<unknown>;

      dispatchSpy.mockImplementation((action: string) => (action === 'management/create' ? Promise.resolve({
        ...registrationSecretWith(),
        save: () => Promise.reject(new Error('already exists'))
      }) : serve(action)));
      const {
        registrationCode, registerOnline, registration, errors
      } = usePrimeRegistration(createStore());
      const asyncButtonResolution = jest.fn();
      const clock = useFakePollClock();

      registrationCode.value = 'test-code';
      const registerPromise = registerOnline(asyncButtonResolution).catch(() => undefined);

      await clock.advance();
      await registerPromise;
      clock.restore();

      expect(asyncButtonResolution).not.toHaveBeenCalledWith(true);
      expect(registration.value.active).toStrictEqual(false);
      expect(errors.value).toContain('already exists');
    });
  });

  describe('registering offline', () => {
    it('should find the registration given the updated secret gets its new hash later', async() => {
      // Read when the page opens, before the update and on the first poll, then with the new hash
      const secretReads = mockHashSetLater([
        [registrationSecretWith('old')], [registrationSecretWith('old')], [registrationSecretWith('old')], [registrationSecretWith('new')]
      ], ['old', 'new'], 'offline');
      const {
        initRegistration, registerOffline, registration, registrationStatus
      } = usePrimeRegistration(createStore());

      await initRegistration();
      const clock = useFakePollClock();
      const registerPromise = registerOffline(btoa('the certificate'));

      await clock.advance();
      await registerPromise;
      clock.restore();

      expect(registrationStatus.value).toStrictEqual('registered');
      expect(registration.value.code).toStrictEqual('new');
      expect(secretReads()).toStrictEqual(4);
    });

    it('should find the registration given the certificate is uploaded after downloading the request on the same page', async() => {
      const request = {
        metadata: {
          namespace: REGISTRATION_NAMESPACE, name: `${ REGISTRATION_REQUEST_PREFIX }abc`, labels: { [REGISTRATION_LABEL]: 'request' }
        },
        data: { request: btoa('{}') },
      };
      // Read before the download and for the request, then before the update and on the first poll, then with the new hash
      const secretReads = mockHashSetLater([
        [], [registrationSecretWith('request'), request], [registrationSecretWith('request')], [registrationSecretWith('request')], [registrationSecretWith('new')]
      ], ['new'], 'offline');
      const {
        downloadOfflineRequest, registerOffline, registration, registrationStatus
      } = usePrimeRegistration(createStore());
      const downloaded = jest.fn();
      const downloadClock = useFakePollClock();
      const downloadPromise = downloadOfflineRequest(downloaded);

      await downloadClock.advance();
      await downloadPromise;
      downloadClock.restore();

      const registerClock = useFakePollClock();
      const registerPromise = registerOffline(btoa('the certificate'));

      await registerClock.advance();
      await registerPromise;
      registerClock.restore();

      expect(downloaded).toHaveBeenCalledWith(true);
      expect(registrationStatus.value).toStrictEqual('registered');
      expect(registration.value.code).toStrictEqual('new');
      expect(secretReads()).toStrictEqual(5);
    });

    it('should set status offline', async() => {
      const {
        registerOffline,
        registrationStatus
      } = usePrimeRegistration();

      registerOffline('');

      expect(registrationStatus.value).toStrictEqual('registering-offline');
    });

    it('should update existing registration', async() => {
      const hash = 'whatever';
      const certificate = 'the certificate';
      const secrets = [{
        metadata: {
          namespace: REGISTRATION_NAMESPACE,
          name:      REGISTRATION_SECRET,
          labels:    { [REGISTRATION_LABEL]: 'before the certificate' }
        },
        data: {},
        save: () => {},
      }];
      const updatedSecrets = [{ ...secrets[0], metadata: { ...secrets[0].metadata, labels: { [REGISTRATION_LABEL]: hash } } }];
      const registrations = [{
        spec:     { mode: 'offline' },
        metadata: { labels: { [REGISTRATION_LABEL]: hash } },
        links:    { view: '123' },
        status:   {
          activationStatus: { activated: true },
          currentCondition: { type: 'Done' },
        },
      }];

      dispatchSpy = jest.fn()
        .mockReturnValueOnce(Promise.resolve(/** Ensure namespace */))
        .mockReturnValueOnce(Promise.resolve({ data: secrets }))
        .mockReturnValueOnce(Promise.resolve({ data: updatedSecrets })) // with the hash the SCC operator set for the certificate
        .mockReturnValueOnce(Promise.resolve(registrations));
      const {
        registerOffline,
        registration,
      } = usePrimeRegistration();

      await registerOffline(certificate);

      expect(dispatchSpy).toHaveBeenCalledTimes(5);
      expect(dispatchSpy).toHaveBeenCalledWith('management/find', namespaceRequest);
      expect(dispatchSpy).toHaveBeenCalledWith('management/findAll', { type: 'scc.cattle.io.registration' });
      expect(dispatchSpy).toHaveBeenCalledWith('notifications/remove', REGISTRATION_NOTIFICATION_ID);
      expect(registration.value.active).toStrictEqual(true);
    });

    it.skip('should reset registrationCode', async() => {
      const {
        registerOffline,
        registrationCode,
      } = usePrimeRegistration();

      await registerOffline('');

      expect(registrationCode.value).toBeNull();
    });
  });

  describe('deregistering', () => {
    describe('while the deleted secret is still there', () => {
      const isRead = ([action]: [string]) => action === 'management/findPage';
      const registrationSecret = {
        metadata: { namespace: REGISTRATION_NAMESPACE, name: REGISTRATION_SECRET },
        remove:   () => Promise.resolve(),
      };

      // The first read finds the secret to delete, the others wait for it to be gone
      const readsWhileWaiting = async(readsBeforeGone = Infinity) => {
        dispatchSpy = jest.fn().mockImplementation((action: string) => {
          if (action === 'management/findPage') {
            return Promise.resolve({ data: dispatchSpy.mock.calls.filter(isRead).length <= readsBeforeGone ? [registrationSecret] : [] });
          }

          return Promise.resolve(undefined);
        });

        const { deregister } = usePrimeRegistration(createStore());
        const asyncButtonResolution = jest.fn();
        const clock = useFakePollClock();
        const deregisterPromise = deregister(asyncButtonResolution);

        await clock.advance();
        await deregisterPromise;
        clock.restore();

        expect(asyncButtonResolution).toHaveBeenCalledWith(true);

        return dispatchSpy.mock.calls.filter(isRead).length - 1;
      };

      it('should read the secrets once a second, for at most 30 seconds', async() => {
        expect(await readsWhileWaiting()).toStrictEqual(31);
      });

      it('should stop reading them once the secret is gone', async() => {
        expect(await readsWhileWaiting(2)).toStrictEqual(2);
      });
    });

    it('should reset all the values', async() => {
      const {
        registerOffline,
        registrationStatus
      } = usePrimeRegistration();

      registerOffline('');

      expect(registrationStatus.value).toStrictEqual('registering-offline');
    });
  });

  describe('should display an error message', () => {
    it('with generic error if Registration Code is present but not active Registration is found', async() => {
      const expectation = 'registration.errors.generic-registration';
      const regCode = 'whatever';
      const hash = 'anything';
      const secrets = [{
        metadata: {
          namespace: REGISTRATION_NAMESPACE,
          name:      REGISTRATION_SECRET,
          labels:    { [REGISTRATION_LABEL]: hash }
        },
        data: { regCode: btoa(regCode) }
      },
      ];
      const registrations = [] as any[];

      dispatchSpy = jest.fn()
        .mockReturnValueOnce(Promise.resolve({ data: secrets }))
        .mockReturnValue(Promise.resolve(registrations));
      const store = createStore();
      const { initRegistration, errors } = usePrimeRegistration(store);

      await initRegistration();
      jest.setTimeout(0);

      expect(errors.value[0]).toStrictEqual(expectation);
    });

    describe('registering online', () => {
      it.skip('given no registration code', async() => {
        const expectation = 'registration.errors.missing-code';
        const store = createStore();
        const { errors } = usePrimeRegistration(store);

        expect(errors.value[0]).toStrictEqual(expectation);
      });

      it.skip('given a mismatched registration code', async() => {
        const expectation = 'registration.errors.mismatch-code';
        const store = createStore();
        const { errors } = usePrimeRegistration(store);

        expect(errors.value[0]).toStrictEqual(expectation);
      });

      it.skip('given no response', async() => {
        const expectation = 'registration.errors.timeout-registration';
        const store = createStore();
        const { errors, registerOnline, registrationCode } = usePrimeRegistration(store);

        registrationCode.value = 'not a real code';

        await registerOnline((val: boolean) => true);

        expect(errors.value[0]).toStrictEqual(expectation);
      });
    });
  });

  describe('when the user cannot read the registration', () => {
    const forbidden = Object.assign(new Error('Forbidden'), { status: 403 });
    const notFound = Object.assign(new Error('Not Found'), { status: 404 });
    const registeredSecret = {
      metadata: {
        namespace: REGISTRATION_NAMESPACE,
        name:      REGISTRATION_SECRET,
        labels:    { [REGISTRATION_LABEL]: 'anything' }
      },
      data: { regCode: btoa('whatever') }
    };

    /**
     * Route dispatched actions: find the secret by id, list secrets, list no registrations
     */
    const mockDispatch = (secrets: any[], findResult: () => Promise<any>) => {
      dispatchSpy = jest.fn().mockImplementation((action: string, { type }: { type: string }) => {
        if (action === 'management/find') {
          return findResult();
        }

        return Promise.resolve(type === 'secret' ? { data: secrets } : []);
      });
    };

    it.each([
      ['secret', 'secret'],
      ['registration', 'scc.cattle.io.registration'],
    ])('should block the page given no %p schema', async(_, missingType) => {
      mockDispatch([], () => Promise.resolve({}));
      const schemaFor = jest.fn().mockImplementation((type: string) => type === missingType ? undefined : {});
      const { initRegistration, canReadRegistration } = usePrimeRegistration(createStore(schemaFor));

      await initRegistration();

      expect(canReadRegistration.value).toStrictEqual(false);
    });

    it('should block the page given the secret cannot be read in the registration namespace', async() => {
      mockDispatch([], () => Promise.reject(forbidden));
      const { initRegistration, canReadRegistration } = usePrimeRegistration(createStore());

      await initRegistration();

      expect(canReadRegistration.value).toStrictEqual(false);
    });

    it('should look up the secret by id given it is not listed', async() => {
      mockDispatch([], () => Promise.reject(forbidden));
      const { initRegistration } = usePrimeRegistration(createStore());

      await initRegistration();

      expect(dispatchSpy).toHaveBeenCalledWith('management/find', {
        type: 'secret',
        id:   `${ REGISTRATION_NAMESPACE }/${ REGISTRATION_SECRET }`,
        opt:  { force: true, watch: false }
      });
    });

    it('should show the registration as unknown instead of unregistered', async() => {
      mockDispatch([], () => Promise.reject(forbidden));
      const { initRegistration, registration, registrationStatus } = usePrimeRegistration(createStore());

      await initRegistration();

      expect(registration.value.message).toStrictEqual('registration.list.table.badge.unknown');
      expect(registrationStatus.value).toStrictEqual(null);
    });

    it('should display the missing permission banner', async() => {
      mockDispatch([], () => Promise.reject(forbidden));
      const { initRegistration, registrationBanner } = usePrimeRegistration(createStore());

      await initRegistration();

      expect(registrationBanner.value).toStrictEqual({
        message: 'registration.banner.status.forbidden',
        type:    'warning',
      });
    });

    it('should not report registration errors', async() => {
      mockDispatch([], () => Promise.reject(forbidden));
      const { initRegistration, errors } = usePrimeRegistration(createStore());

      await initRegistration();

      expect(errors.value).toStrictEqual([]);
    });

    it('should allow the page given no registration secret exists', async() => {
      mockDispatch([], () => Promise.reject(notFound));
      const { initRegistration, canReadRegistration, registration } = usePrimeRegistration(createStore());

      await initRegistration();

      expect(canReadRegistration.value).toStrictEqual(true);
      expect(registration.value.message).toStrictEqual('registration.list.table.badge.none');
    });

    it('should not look up the secret by id given it is listed', async() => {
      mockDispatch([registeredSecret], () => Promise.reject(forbidden));
      const { initRegistration, canReadRegistration } = usePrimeRegistration(createStore());

      await initRegistration();

      expect(canReadRegistration.value).toStrictEqual(true);
      expect(dispatchSpy).not.toHaveBeenCalledWith('management/find', expect.objectContaining({ type: 'secret' }));
    });
  });
});
