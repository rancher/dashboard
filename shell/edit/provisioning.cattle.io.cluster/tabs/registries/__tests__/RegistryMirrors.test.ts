import { nextTick } from 'vue';
import { mount, VueWrapper } from '@vue/test-utils';
import { clone } from '@shell/utils/object';
import { _CREATE, _EDIT, _VIEW } from '@shell/config/query-params';
import { PROV_CLUSTER } from '@shell/edit/provisioning.cattle.io.cluster/__tests__/utils/cluster';
import RegistryMirrors from '@shell/edit/provisioning.cattle.io.cluster/tabs/registries/RegistryMirrors.vue';
import { LabeledInput } from '@components/Form/LabeledInput';

describe('component: RegistryMirrors', () => {
  let wrapper: VueWrapper<any>;

  const createCluster = (mirrors?: Record<string, any>) => {
    const value = clone(PROV_CLUSTER);

    if (mirrors !== undefined) {
      value.spec.rkeConfig.registries.mirrors = mirrors;
    } else {
      delete value.spec.rkeConfig.registries.mirrors;
    }

    return value;
  };

  const mountComponent = (value = createCluster({}), mode = _CREATE, extraProps: Record<string, any> = {}) => {
    return mount(RegistryMirrors, {
      props: {
        value,
        mode,
        ...extraProps,
      },
      global: {
        stubs: { KeyValue: true },
        mocks: {
          t: jest.fn((key: string, args?: Record<string, any>) => {
            if (args) {
              return `${ key }:${ JSON.stringify(args) }`;
            }

            return key;
          }),
          $store: { getters: { 'i18n/t': jest.fn((key: string) => key) } },
        },
      },
    });
  };

  afterEach(() => {
    wrapper?.unmount();
  });

  describe('initialization and update', () => {
    it('should initialize mirrors map when missing on cluster spec', () => {
      const value = createCluster(undefined);

      wrapper = mountComponent(value);

      expect(value.spec.rkeConfig.registries.mirrors).toStrictEqual({});
      expect(wrapper.vm.allMirrorsValid).toBe(true);
      expect(wrapper.emitted('validation-changed')).toStrictEqual([[true]]);
    });

    it('should populate entries from existing cluster mirrors', () => {
      const value = createCluster({
        'docker.io': {
          endpoint: ['https://mirror1.example.com:5000', 'https://mirror2.example.com:5000'],
          rewrite:  { '^rancher/(.*)': 'mirror/$1' },
        },
      });

      wrapper = mountComponent(value, _EDIT);

      expect(wrapper.vm.entries).toStrictEqual([
        {
          hostname:  'docker.io',
          endpoints: 'https://mirror1.example.com:5000, https://mirror2.example.com:5000',
          rewrite:   { '^rancher/(.*)': 'mirror/$1' },
        },
      ]);
      expect(wrapper.vm.allMirrorsValid).toBe(true);
    });

    it('should trim hostnames, skip blank/whitespace/duplicate entries, and handle missing endpoints on update', () => {
      const value = createCluster({});

      wrapper = mountComponent(value);

      wrapper.vm.update([
        {
          hostname:  '',
          endpoints: 'https://ignored.example.com:5000',
          rewrite:   {},
        },
        {
          hostname:  '   ',
          endpoints: 'https://whitespace.example.com:5000',
          rewrite:   {},
        },
        {
          hostname:  ' docker.io ',
          endpoints: 'https://a.example.com:5000 , https://b.example.com:5000',
          rewrite:   { '^rancher/(.*)': 'mirror/$1' },
        },
        {
          hostname:  'docker.io',
          endpoints: 'https://duplicate.example.com:5000',
          rewrite:   {},
        },
        {
          hostname:  'gcr.io',
          endpoints: undefined,
          rewrite:   null,
        },
      ]);

      expect(value.spec.rkeConfig.registries.mirrors).toStrictEqual({
        'docker.io': {
          endpoint: ['https://a.example.com:5000', 'https://b.example.com:5000'],
          rewrite:  { '^rancher/(.*)': 'mirror/$1' },
        },
        'gcr.io': { endpoint: [''] },
      });
    });
  });

  describe('hostname required validation', () => {
    it('should not mark hostname as required or invalid on an empty initial row', () => {
      wrapper = mountComponent();

      const [hostInput] = wrapper.findAllComponents(LabeledInput);

      expect(hostInput.props('required')).toBe(false);
      expect(hostInput.props('rules')).toStrictEqual([]);
      expect(hostInput.props('requireDirty')).toBe(false);
      expect(wrapper.find('[data-testid="registry-mirror-host-input-0"]').attributes('aria-invalid')).toBeUndefined();
      expect(wrapper.vm.allMirrorsValid).toBe(true);
    });

    it('should mark hostname required, show validation error, and emit invalid when endpoints are entered without a hostname', async() => {
      jest.useFakeTimers();

      try {
        wrapper = mountComponent();

        const [hostInput, endpointsInput] = wrapper.findAllComponents(LabeledInput);

        endpointsInput.vm.$emit('update:value', 'https://mirror.example.com:5000');
        await nextTick();

        const rules = hostInput.props('rules') as Array<(val: string) => string | undefined>;

        expect(hostInput.props('required')).toBe(true);
        expect(rules).toHaveLength(1);
        expect(rules[0]('')).toBe('validation.required:{"key":"registryMirror.hostnameLabel"}');
        expect(rules[0]('   ')).toBe('validation.required:{"key":"registryMirror.hostnameLabel"}');
        expect(rules[0]('docker.io')).toBeUndefined();
        expect(wrapper.find('[data-testid="registry-mirror-host-input-0"]').attributes('aria-invalid')).toBe('true');

        jest.advanceTimersByTime(60);
        await nextTick();

        expect(wrapper.vm.allMirrorsValid).toBe(false);
        expect(wrapper.emitted('validation-changed')).toStrictEqual([[true], [false]]);

        hostInput.vm.$emit('update:value', 'docker.io');
        jest.advanceTimersByTime(60);
        await nextTick();

        expect(wrapper.find('[data-testid="registry-mirror-host-input-0"]').attributes('aria-invalid')).toBeUndefined();
        expect(wrapper.vm.allMirrorsValid).toBe(true);
        expect(wrapper.emitted('validation-changed')).toStrictEqual([[true], [false], [true]]);
      } finally {
        jest.useRealTimers();
      }
    });

    it('should fail validation when whitespace-only hostname is provided with endpoints', async() => {
      wrapper = mountComponent();

      wrapper.vm.entries = [
        {
          hostname:  '   ',
          endpoints: 'https://mirror.example.com:5000',
          rewrite:   {},
        },
      ];
      await nextTick();

      expect(wrapper.vm.allMirrorsValid).toBe(false);
      expect(wrapper.emitted('validation-changed')).toStrictEqual([[true], [false]]);
    });

    it('should fail validation when rewrites are configured without a hostname', async() => {
      wrapper = mountComponent();

      wrapper.vm.entries = [
        {
          hostname:  '',
          endpoints: '',
          rewrite:   { '^rancher/(.*)': 'mirror/$1' },
        },
      ];
      await nextTick();

      expect(wrapper.vm.hasMirrorContent(wrapper.vm.entries[0])).toBe(true);
      expect(wrapper.vm.allMirrorsValid).toBe(false);
      expect(wrapper.emitted('validation-changed')).toStrictEqual([[true], [false]]);
    });

    it('should treat whitespace-only endpoints and empty or missing rewrites as empty row', async() => {
      wrapper = mountComponent();

      wrapper.vm.entries = [
        {
          hostname:  '',
          endpoints: '   ',
          rewrite:   {},
        },
        {
          hostname:  '',
          endpoints: '',
          rewrite:   undefined,
        },
      ];
      await nextTick();

      expect(wrapper.vm.hasMirrorContent(wrapper.vm.entries[0])).toBe(false);
      expect(wrapper.vm.hasMirrorContent(wrapper.vm.entries[1])).toBe(false);
      expect(wrapper.vm.allMirrorsValid).toBe(true);
    });

    it('should become valid again when an invalid mirror row is removed', async() => {
      wrapper = mountComponent();

      wrapper.vm.entries = [
        {
          hostname:  'docker.io',
          endpoints: 'https://a.example.com:5000',
          rewrite:   {},
        },
        {
          hostname:  '',
          endpoints: 'https://b.example.com:5000',
          rewrite:   {},
        },
      ];
      await nextTick();

      expect(wrapper.vm.allMirrorsValid).toBe(false);

      wrapper.vm.entries.splice(1, 1);
      await nextTick();

      expect(wrapper.vm.allMirrorsValid).toBe(true);
      expect(wrapper.emitted('validation-changed')).toStrictEqual([[true], [false], [true]]);
    });

    it('should not mark hostname required or aria-invalid in view mode', async() => {
      const value = createCluster({ 'docker.io': { endpoint: ['https://mirror.example.com:5000'] } });

      wrapper = mountComponent(value, _VIEW);

      const [hostInput] = wrapper.findAllComponents(LabeledInput);

      expect(hostInput.props('required')).toBe(false);
      expect(wrapper.find('[data-testid="registry-mirror-host-input-0"]').attributes('aria-invalid')).toBeUndefined();

      wrapper.vm.entries[0].hostname = '';
      await nextTick();

      expect(wrapper.find('[data-testid="registry-mirror-host-input-0"]').attributes('aria-invalid')).toBeUndefined();
    });

    it('should emit validation-changed true on unmount when currently invalid, and not emit again when already valid', async() => {
      const onValidUnmount = jest.fn();

      wrapper = mountComponent(createCluster({}), _CREATE, { 'onValidation-changed': onValidUnmount });
      expect(onValidUnmount).toHaveBeenCalledTimes(1);
      expect(onValidUnmount).toHaveBeenCalledWith(true);

      wrapper.unmount();
      expect(onValidUnmount).toHaveBeenCalledTimes(1);

      const onInvalidUnmount = jest.fn();

      wrapper = mountComponent(createCluster({}), _CREATE, { 'onValidation-changed': onInvalidUnmount });
      wrapper.vm.entries = [
        {
          hostname:  '',
          endpoints: 'https://mirror.example.com:5000',
          rewrite:   {},
        },
      ];
      await nextTick();

      expect(onInvalidUnmount).toHaveBeenCalledTimes(2);
      expect(onInvalidUnmount).toHaveBeenLastCalledWith(false);

      wrapper.unmount();
      expect(onInvalidUnmount).toHaveBeenCalledTimes(3);
      expect(onInvalidUnmount).toHaveBeenLastCalledWith(true);
    });
  });
});
