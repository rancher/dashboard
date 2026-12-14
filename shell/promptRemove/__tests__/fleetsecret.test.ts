import { flushPromises, shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import FleetSecretRemove from '@shell/promptRemove/fleetsecret.vue';
import FleetSecretUsedBy from '@shell/components/fleet/FleetSecretUsedBy.vue';
import { LabeledInput } from '@components/Form/LabeledInput';

describe('component: promptRemove/fleetsecret', () => {
  const store = createStore({ getters: { 'i18n/t': () => (key: string) => key } });

  const appBundle = {
    id: 'fleet-default/repo', type: 'fleet.cattle.io.gitrepo', metadata: { name: 'repo' }
  };
  const policy = {
    id: 'fleet-default/policy', type: 'fleet.cattle.io.policy', metadata: { name: 'policy' }
  };

  const secret = (name: string, { uses = [] as object[], appBundles = [] as object[], unreadable = [] as string[] } = {}) => ({
    id:              `fleet-default/${ name }`,
    metadata:        { name, namespace: 'fleet-default' },
    fleetUses:       uses,
    fleetAppBundles: appBundles,
    fetchFleetUses:  jest.fn(() => Promise.resolve(unreadable)),
  });

  const inUse = () => secret('in-use', { uses: [{ role: 'gitAuth', resource: appBundle }], appBundles: [appBundle] });

  const mount = (value: object[]) => shallowMount(FleetSecretRemove, { props: { value: value as any, randomPosition: 0 }, global: { plugins: [store] } });

  const lastDisabled = (wrapper: ReturnType<typeof mount>) => wrapper.emitted('delete-disabled')?.slice(-1)[0]?.[0];

  it('should hold the delete until it knows what uses the secrets', async() => {
    const unused = secret('unused');
    const wrapper = mount([unused]);

    expect(lastDisabled(wrapper)).toBe(true);
    expect(wrapper.find('[data-testid="fleet-secret-remove-loading"]').exists()).toBe(true);

    await flushPromises();

    expect(unused.fetchFleetUses).toHaveBeenCalledTimes(1);
    expect(wrapper.find('[data-testid="fleet-secret-remove-unused"]').exists()).toBe(true);
    expect(lastDisabled(wrapper)).toBe(false);
  });

  it('should say what uses a secret in use and ask for its name', async() => {
    const wrapper = mount([inUse(), secret('unused')]);

    await flushPromises();

    expect(wrapper.find('[data-testid="fleet-secret-remove-in-use"]').exists()).toBe(true);
    expect(wrapper.findComponent(FleetSecretUsedBy).props('effect')).toBe('delete');
    expect(lastDisabled(wrapper)).toBe(true);

    wrapper.findComponent(LabeledInput).vm.$emit('update:value', 'in-use');
    await flushPromises();

    expect(lastDisabled(wrapper)).toBe(false);
  });

  it('should not ask for a name when only a Policy hands the secret out', async() => {
    const wrapper = mount([secret('policy-default', { uses: [{ role: 'helmDefault', resource: policy }] })]);

    await flushPromises();

    expect(wrapper.find('[data-testid="fleet-secret-remove-policy"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="fleet-secret-remove-confirm"]').exists()).toBe(false);
    expect(lastDisabled(wrapper)).toBe(false);
  });

  it('should warn when the user cannot read everything that may use the secrets', async() => {
    const wrapper = mount([secret('unused', { unreadable: ['fleet.cattle.io.helmop'] })]);

    await flushPromises();

    expect(wrapper.find('[data-testid="fleet-secret-remove-unreadable"]').exists()).toBe(true);
  });
});
