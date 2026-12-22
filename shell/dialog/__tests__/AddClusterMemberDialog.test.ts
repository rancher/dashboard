import { shallowMount } from '@vue/test-utils';
import AddClusterMemberDialog from '@shell/dialog/AddClusterMemberDialog.vue';
import ClusterPermissionsEditor from '@shell/components/form/Members/ClusterPermissionsEditor.vue';

const CardStub = { template: '<div><slot name="title" /><slot name="body" /><slot name="actions" /></div>' };

describe('component: AddClusterMemberDialog', () => {
  it('should disable Add when no bindings are present and enable Add once bindings exist', async() => {
    const onAdd = jest.fn();
    const wrapper = shallowMount(AddClusterMemberDialog, {
      props:  { onAdd },
      global: { stubs: { Card: CardStub, RcButton: false } },
    });

    const addButton = wrapper.find('button.variant-primary');

    expect(addButton.attributes('disabled')).toStrictEqual('');

    await wrapper.findComponent(ClusterPermissionsEditor).vm.$emit('update:value', [{ roleTemplateId: 'cluster-owner' }]);

    expect(addButton.attributes('disabled')).toBeUndefined();

    await addButton.trigger('click');

    expect(onAdd).toHaveBeenCalledWith([{ roleTemplateId: 'cluster-owner' }]);
    expect(wrapper.emitted('close')).toStrictEqual([[]]);
  });
});
