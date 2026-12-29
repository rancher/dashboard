import { shallowMount } from '@vue/test-utils';
import ExtensionCardGrid from '@shell/pages/c/_cluster/uiplugins/ExtensionCardGrid.vue';
import { RcItemCard } from '@components/RcItemCard';

const cards = [
  {
    id: 'official/ext-1', header: { title: { text: 'Ext 1' } }, subHeaderItems: [], footerItems: []
  },
  {
    id: 'official/ext-2', header: { title: { text: 'Ext 2' } }, subHeaderItems: [], footerItems: []
  },
];

const mountGrid = () => shallowMount(ExtensionCardGrid, { props: { panelId: 'extensions-tab-panel', cards } });

describe('component: ExtensionCardGrid', () => {
  it('should pass a card click on with the card that was clicked', () => {
    const w = mountGrid();

    w.findAllComponents(RcItemCard)[1].vm.$emit('card-click');

    expect(w.emitted('card-click')).toStrictEqual([[cards[1]]]);
  });

  it('should pass a card action on with its payload and the card it came from', () => {
    const w = mountGrid();
    const payload = { action: 'install', event: {} };

    w.findAllComponents(RcItemCard)[0].vm.$emit('action-invoked', payload);

    expect(w.emitted('action-invoked')).toStrictEqual([[payload, cards[0]]]);
  });
});
