import { shallowMount } from '@vue/test-utils';
import { createStore } from 'vuex';
import PromptRemoveWorkload from '@shell/promptRemove/workload.vue';
import LabeledSelect from '@shell/components/form/LabeledSelect.vue';
import { Banner } from '@components/Banner';

jest.mock('@shell/composables/useI18n', () => ({ useI18n: () => ({ t: (key: string) => `%${ key }%` }) }));

describe('component: promptRemove/workload', () => {
  const createWorkload = (remove = jest.fn().mockResolvedValue(undefined)) => {
    const push = jest.fn();

    return {
      remove, push, currentRouter: () => ({ push })
    };
  };

  const createWrapper = (props: Record<string, unknown> = {}) => {
    const close = jest.fn();
    const wrapper = shallowMount(PromptRemoveWorkload, {
      props: {
        type:  'Deployment',
        names: ['web'],
        close,
        ...props,
      },
      global: { plugins: [createStore({})] },
    });

    return {
      wrapper, close, vm: wrapper.vm as any
    };
  };

  describe('propagation policy select', () => {
    it('defaults to the Background policy', () => {
      const { wrapper } = createWrapper();

      expect(wrapper.findComponent(LabeledSelect).props('value')).toBe('Background');
    });

    it('offers each policy with a translated label', () => {
      const { wrapper } = createWrapper();

      expect(wrapper.findComponent(LabeledSelect).props('options')).toStrictEqual([
        { value: 'Background', label: '%promptRemove.background%' },
        { value: 'Foreground', label: '%promptRemove.foreground%' },
        { value: 'Orphan', label: '%promptRemove.orphan%' },
      ]);
    });

    it.each([
      ['Background', '%promptRemove.propagationPolicyBackground%'],
      ['Foreground', '%promptRemove.propagationPolicyForeground%'],
      ['Orphan', '%promptRemove.propagationPolicyOrphan%'],
    ])('describes the %s policy and links the description to the select', async(policy, description) => {
      const { wrapper } = createWrapper();
      const select = wrapper.findComponent(LabeledSelect);

      await select.vm.$emit('update:value', policy);

      const describedBy = select.attributes('aria-describedby');

      expect(wrapper.find(`[id="${ describedBy }"]`).text()).toBe(description);
    });
  });

  describe('remove', () => {
    it.each(['Background', 'Foreground', 'Orphan'])('deletes every workload with the %s policy and closes', async(policy) => {
      const workloads = [createWorkload(), createWorkload()];
      const { wrapper, vm, close } = createWrapper({ value: workloads });

      await wrapper.findComponent(LabeledSelect).vm.$emit('update:value', policy);
      await vm.remove(jest.fn());

      workloads.forEach((workload) => {
        expect(workload.remove).toHaveBeenCalledWith({ params: { propagationPolicy: policy } });
      });
      expect(close).toHaveBeenCalledWith();
    });

    it('navigates to the done location after deleting', async() => {
      const workload = createWorkload();
      const doneLocation = { name: 'c-cluster-product-resource' };
      const { vm } = createWrapper({ value: [workload], doneLocation });

      await vm.remove(jest.fn());

      expect(workload.push).toHaveBeenCalledWith(doneLocation);
    });

    it('does not navigate without a done location', async() => {
      const workload = createWorkload();
      const { vm } = createWrapper({ value: [workload] });

      await vm.remove(jest.fn());

      expect(workload.push).not.toHaveBeenCalled();
    });

    it('shows the API error message and resets the button when a delete fails', async() => {
      const apiError = { status: 403, message: 'jobs.batch "web" is forbidden' };
      const workload = createWorkload(jest.fn().mockRejectedValue(apiError));
      const confirm = jest.fn();
      const { wrapper, vm, close } = createWrapper({ value: [workload] });

      await vm.remove(confirm);
      await wrapper.vm.$nextTick();

      const banners = wrapper.findAllComponents(Banner);

      expect(banners.map((banner) => banner.props('label'))).toStrictEqual(['jobs.batch "web" is forbidden']);
      expect(banners[0].attributes('role')).toBe('alert');
      expect(confirm).toHaveBeenCalledWith(false);
      expect(close).not.toHaveBeenCalled();
    });

    it('clears a previous error when the delete is retried', async() => {
      const remove = jest.fn().mockRejectedValueOnce(new Error('forbidden')).mockResolvedValueOnce(undefined);
      const { wrapper, vm } = createWrapper({ value: [createWorkload(remove)] });

      await vm.remove(jest.fn());
      await vm.remove(jest.fn());
      await wrapper.vm.$nextTick();

      expect(wrapper.findAllComponents(Banner)).toHaveLength(0);
    });
  });
});
