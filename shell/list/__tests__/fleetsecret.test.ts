import { shallowMount } from '@vue/test-utils';
import ListFleetSecrets from '@shell/list/fleetsecret.vue';
import ListSecret from '@shell/list/secret.vue';
import { SECRET } from '@shell/config/types';

describe('list: fleetsecret', () => {
  it('should be the Storage > Secrets list over the management store secrets', () => {
    const schema = { id: SECRET };
    const schemaFor = jest.fn(() => schema);
    const wrapper = shallowMount(ListFleetSecrets, {
      props:  { resource: 'fleetsecret' },
      // As ResourceList passes them: its own data, with the virtual type's schema, which doesn't exist
      attrs:  { schema: undefined, rows: [] },
      global: { mocks: { $store: { getters: { 'management/schemaFor': schemaFor } }, $fetchState: { pending: false } } }
    });

    const list = wrapper.findComponent(ListSecret);

    expect(schemaFor).toHaveBeenCalledWith(SECRET);
    expect(list.props('schema')).toStrictEqual(schema);
    expect(list.props('resource')).toBe(SECRET);
    // Its rows are all in the header's workspace, as on the other Fleet lists
    expect(list.props('hideNamespace')).toBe(true);
  });
});
