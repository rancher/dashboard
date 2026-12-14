import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import FleetSecretUsedBy from '@shell/components/fleet/FleetSecretUsedBy.vue';
import { FLEET } from '@shell/config/types';

describe('component: FleetSecretUsedBy', () => {
  const store = createStore({
    getters: {
      'i18n/t':               () => (key: string) => key,
      'management/schemaFor': () => (type: string) => ({ id: type }),
      'type-map/labelFor':    () => (schema: { id: string }) => (schema.id === FLEET.HELM_OP ? 'HelmOp' : 'Policy'),
    }
  });

  const helmOp = {
    id: 'fleet-default/harbor', type: FLEET.HELM_OP, metadata: { name: 'harbor' }, stateDisplay: 'Active', detailLocation: { name: 'harbor-page' }
  };
  const policy = {
    id: 'fleet-default/policy', type: FLEET.POLICY, metadata: { name: 'policy' }
  };

  const mount = (props: object) => shallowMount(FleetSecretUsedBy, { props: props as any, global: { plugins: [store] } });

  it('should show one row per App Bundle or Policy, with every role it gives the secret', () => {
    const wrapper = mount({
      uses: [
        { role: 'helmAuth', resource: helmOp },
        { role: 'downstream', resource: helmOp },
        { role: 'helmDefault', resource: policy },
      ]
    });

    const rows = wrapper.findComponent({ name: 'SortableTable' }).props('rows') as Record<string, unknown>[];

    expect(rows).toHaveLength(2);
    expect(rows[0]).toStrictEqual({
      key:             `${ FLEET.HELM_OP }/fleet-default/harbor`,
      name:            'harbor',
      kind:            'HelmOp',
      roles:           expect.stringMatching(/^fleet\.secrets\.role\.helmAuth.*, fleet\.secrets\.role\.downstream/),
      effects:         expect.stringMatching(/^fleet\.secrets\.effect\.change\.helmAuth.* fleet\.secrets\.effect\.change\.downstream/),
      stateDisplay:    'Active',
      stateBackground: '',
      detailLocation:  { name: 'harbor-page' },
    });
    expect(rows[1].kind).toBe('Policy');
  });

  it('should say what deleting does in the delete dialog', () => {
    const wrapper = mount({ uses: [{ role: 'helmAuth', resource: helmOp }], effect: 'delete' });

    const rows = wrapper.findComponent({ name: 'SortableTable' }).props('rows') as Record<string, unknown>[];

    expect(rows[0].effects).toContain('fleet.secrets.effect.delete.helmAuth');
  });

  it('should say nothing uses the secret instead of an empty table', () => {
    const wrapper = mount({ uses: [] });

    expect(wrapper.findComponent({ name: 'SortableTable' }).exists()).toBe(false);
    expect(wrapper.text()).toContain('fleet.secrets.usedBy.empty');
  });
});
