import { shallowMount } from '@vue/test-utils';
import CRUIngress from '@shell/edit/networking.k8s.io.ingress/index.vue';

const createValue = (paths: any[], showPathType = true) => ({
  metadata: { name: 'my-ingress', namespace: 'default' },
  spec:     {
    rules: [{
      host: 'example.com',
      http: { paths },
    }],
  },
  showPathType,
  defaultBackendPath:  'defaultBackend',
  serviceNamePath:     'service.name',
  servicePortPath:     'service.port.number',
  servicePortNamePath: 'service.port.name',
});

const mountIngress = (value: any) => shallowMount(CRUIngress, {
  props: {
    value,
    mode: 'create',
  },
  global: {
    mocks: {
      $fetchState: { pending: false },
      $route:      { query: {}, params: {} },
      $router:     { replace: jest.fn() },
      $store:      {
        getters: {
          'i18n/t':            (key: string) => key,
          'cluster/schemaFor': () => ({ fetchResourceFields: jest.fn() }),
          currentStore:        () => 'cluster',
          'cluster/byId':      () => null,
          'cluster/all':       () => [],
          'prefs/get':         () => false,
        },
        dispatch: jest.fn().mockResolvedValue([]),
      },
    },
    stubs: {
      CruResource:       true,
      NameNsDescription: true,
      Error:             true,
      Tabbed:            true,
      Tab:               true,
      Rules:             true,
      DefaultBackend:    true,
      Certificates:      true,
      IngressClass:      true,
      Labels:            true,
      Loading:           true,
    },
  },
});

describe('component: networking.k8s.io.ingress/index (pathRequired validation)', () => {
  it.each(['Prefix', 'Exact'])('blocks save and flags Rules tab when %s path is empty', (pathType) => {
    const wrapper = mountIngress(createValue([{
      path:    '',
      pathType,
      backend: { service: { name: 'web', port: { number: 80 } } },
    }]));

    expect(wrapper.vm.fvFormIsValid).toBe(false);
    expect(wrapper.vm.tabErrors.rules).toBe(true);
    expect(wrapper.vm.fvGetPathErrors(['spec.rules.http.paths'])).toStrictEqual(['%validation.required%']);
    expect(wrapper.vm.fvUnreportedValidationErrors).toStrictEqual([]);

    wrapper.unmount();
  });

  it.each(['Prefix', 'Exact'])('allows save when %s path is a valid absolute path', (pathType) => {
    const wrapper = mountIngress(createValue([{
      path:    '/app',
      pathType,
      backend: { service: { name: 'web', port: { number: 80 } } },
    }]));

    expect(wrapper.vm.fvFormIsValid).toBe(true);
    expect(wrapper.vm.tabErrors.rules).toBe(false);
    expect(wrapper.vm.fvGetPathErrors(['spec.rules.http.paths'])).toStrictEqual([]);

    wrapper.unmount();
  });

  it('allows an empty path when pathType is ImplementationSpecific', () => {
    const wrapper = mountIngress(createValue([{
      path:     '',
      pathType: 'ImplementationSpecific',
      backend:  { service: { name: 'web', port: { number: 80 } } },
    }]));

    expect(wrapper.vm.fvFormIsValid).toBe(true);
    expect(wrapper.vm.tabErrors.rules).toBe(false);
    expect(wrapper.vm.fvGetPathErrors(['spec.rules.http.paths'])).toStrictEqual([]);

    wrapper.unmount();
  });

  it('does not require path when ingress.showPathType is false', () => {
    const wrapper = mountIngress(createValue([{
      path:     '',
      pathType: 'Prefix',
      backend:  { service: { name: 'web', port: { number: 80 } } },
    }], false));

    expect(wrapper.vm.fvFormIsValid).toBe(true);
    expect(wrapper.vm.tabErrors.rules).toBe(false);

    wrapper.unmount();
  });
});
