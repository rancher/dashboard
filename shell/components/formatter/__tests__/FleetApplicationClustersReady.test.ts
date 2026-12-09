import { mount } from '@vue/test-utils';
import FleetApplicationClustersReady from '@shell/components/formatter/FleetApplicationClustersReady.vue';

describe('component: FleetApplicationClustersReady', () => {
  const WARNING = '[data-testid="fleet-application-no-clusters-warning"]';
  const NO_CLUSTERS = {
    ready: 0, unready: 0, total: 0
  };

  const mountReady = (row: object, tooltips: object[] = []) => mount(FleetApplicationClustersReady, {
    props:  { row },
    global: {
      directives: {
        'clean-tooltip': (_: HTMLElement, binding: { value: object, modifiers: object }) => {
          tooltips.push({ value: binding.value, modifiers: binding.modifiers });
        }
      }
    },
  });

  it.each([
    ['clusterGroup', '%fleet.application.warningTooltip.clusterGroup%'],
    ['clusters', '%fleet.application.warningTooltip.cluster%'],
  ])('should name the no-clusters warning icon after its tooltip when targeting %p', (mode, label) => {
    const icon = mountReady({ clusterInfo: NO_CLUSTERS, targetInfo: { mode } }).find(WARNING);

    expect(icon.attributes('role')).toStrictEqual('img');
    expect(icon.attributes('aria-label')).toStrictEqual(label);
  });

  it('should show the no-clusters tooltip when the warning icon gets keyboard focus', () => {
    const tooltips: object[] = [];
    const icon = mountReady({ clusterInfo: NO_CLUSTERS }, tooltips).find(WARNING);

    expect(icon.attributes('tabindex')).toStrictEqual('0');
    expect(tooltips).toStrictEqual([{
      value:     { content: '%fleet.application.warningTooltip.cluster%', triggers: ['hover', 'touch', 'focus'] },
      modifiers: { bottom: true },
    }]);
  });

  it('should not show the no-clusters warning icon when the app bundle targets clusters', () => {
    const wrapper = mountReady({
      clusterInfo: {
        ready: 1, unready: 0, total: 1
      }
    });

    expect(wrapper.find(WARNING).exists()).toBe(false);
  });
});
