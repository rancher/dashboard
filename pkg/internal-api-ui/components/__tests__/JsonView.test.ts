import { mount, VueWrapper } from '@vue/test-utils';
import { nextTick } from 'vue';
import { EditorView, runScopeHandlers } from '@codemirror/view';
import { foldEffect, foldedRanges } from '@codemirror/language';
import { RcCodeMirror } from '@components/RcCodeMirror';
import JsonView from '../JsonView.vue';

jest.mock('vuex', () => ({ ...jest.requireActual('vuex'), useStore: () => ({}) }));
jest.mock('@shell/composables/useI18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

interface Mark {
  from: number,
  to: number,
  text: string,
  tagName?: string,
  attributes: Record<string, string>,
}

describe('component: JsonView', () => {
  let wrapper: VueWrapper<any> | undefined;

  const mountComponent = (props: Record<string, unknown> & { data: unknown }, stubs: Record<string, any> = {}) => {
    wrapper = mount(JsonView, {
      props,
      attachTo: document.body,
      global:   {
        stubs,
        mocks: { t: (key: string) => key },
      },
    });

    return wrapper;
  };

  // Mounted, with the editor holding the response and every post flush watcher run
  const mountReady = async(props: Record<string, unknown> & { data: unknown }) => {
    const mounted = mountComponent(props);

    await nextTick();

    return mounted;
  };

  const viewOf = (mounted: VueWrapper<any>) => mounted.findComponent(RcCodeMirror).emitted('ready')![0][0] as EditorView;

  // The decorations with this class, found in the editor's state: the viewport of a jsdom editor isn't the whole text
  const marksOf = (view: EditorView, className: string): Mark[] => {
    const found: Mark[] = [];

    view.state.facet(EditorView.decorations).forEach((source) => {
      const set = typeof source === 'function' ? source(view) : source;

      set.between(0, view.state.doc.length, (from, to, value) => {
        if (value.spec.class === className) {
          found.push({
            from, to, text: view.state.sliceDoc(from, to), tagName: value.spec.tagName, attributes: value.spec.attributes || {}
          });
        }
      });
    });

    return found.sort((a, b) => a.from - b.from);
  };

  const linksOf = (view: EditorView) => marksOf(view, 'api-ui-link');

  const foldsOf = (view: EditorView): [number, number][] => {
    const found: [number, number][] = [];

    foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => {
      found.push([from, to]);
    });

    return found;
  };

  // The anchor CodeMirror renders for a link, which jsdom's viewport might not draw
  const clickLink = (view: EditorView, index: number, type: string, init: ConstructorParameters<typeof MouseEvent>[1] = {}) => {
    const anchor = document.createElement('a');

    anchor.className = 'api-ui-link';
    anchor.setAttribute('data-link', String(index));
    view.contentDOM.appendChild(anchor);

    const event = new MouseEvent(type, {
      bubbles: true, cancelable: true, ...init
    });

    anchor.dispatchEvent(event);
    anchor.remove();

    return event;
  };

  const press = (view: EditorView, key: string, init: ConstructorParameters<typeof KeyboardEvent>[1] = {}) => runScopeHandlers(view, new KeyboardEvent('keydown', {
    key, bubbles: true, cancelable: true, ...init
  }), 'editor');

  const activeOf = (view: EditorView) => view.contentDOM.getAttribute('aria-activedescendant');

  // The index of the `{` or `[` that closes the one at `open`
  const closeOf = (text: string, open: number) => {
    let depth = 0;

    for (let i = open; i < text.length; i++) {
      if ('{['.includes(text[i])) {
        depth++;
      } else if ('}]'.includes(text[i]) && --depth === 0) {
        return i;
      }
    }

    return -1;
  };

  // The range folding the value of a root field leaves out its brackets
  const foldOf = (text: string, key: string, from = 0): [number, number] => {
    const open = text.indexOf(`"${ key }": `, from) + `"${ key }": `.length;

    return [open + 1, closeOf(text, open)];
  };

  afterEach(() => {
    wrapper?.unmount();
    wrapper = undefined;
  });

  describe('text', () => {
    it.each([
      ['nested objects', { a: { b: { c: 1 } }, d: 'x' }],
      ['arrays', { list: [1, [2, 3], { a: [] }] }],
      ['empty {} and []', {
        object: {}, array: [], nested: { object: {}, array: [] }
      }],
      ['strings with quotes and unicode', {
        quote: 'say "hi"', unicode: 'café ✓ 😀', escapes: 'a\nb\\c'
      }],
      ['numbers', {
        int: 1, negative: -5, float: 1.5, exponent: 1e21
      }],
      ['booleans and null', {
        yes: true, no: false, nothing: null
      }],
    ])('should write %s as JSON.stringify(data, null, 2) does', async(_name, data) => {
      const mounted = await mountReady({ data });

      expect(viewOf(mounted).state.doc.toString()).toBe(JSON.stringify(data, null, 2));
    });
  });

  describe('links', () => {
    const resource = {
      id:      'local',
      type:    'cluster',
      links:   { self: '/v3/clusters/local' },
      actions: { rotate: '/v3/clusters/local?action=rotate' },
      spec:    { type: 'ClusterIP' },
      nested:  {
        id: 'nodeA', type: 'node', links: { self: '/v3/nodes/nodeA' }
      },
      external: '/v3/nodes',
      foreign:  'https://other.example/v3/nodes',
      list:     ['/v3/pods'],
    };

    it('should cover exactly the token of each value that links, and go to its api url', async() => {
      const mounted = await mountReady({ data: resource, apiRoot: '/v3' });
      const view = viewOf(mounted);
      const links = linksOf(view);

      expect(links.map((link) => link.text)).toStrictEqual([
        '"local"', '"cluster"', '"/v3/clusters/local"', '"nodeA"', '"node"', '"/v3/nodes/nodeA"', '"/v3/nodes"', '"/v3/pods"',
      ]);

      links.forEach((_link, index) => clickLink(view, index, 'click'));

      expect(mounted.emitted('navigate')).toStrictEqual([
        ['/v3/clusters/local'],
        ['/v3/schemas/cluster'],
        ['/v3/clusters/local'],
        ['/v3/nodes/nodeA'],
        ['/v3/schemas/node'],
        ['/v3/nodes/nodeA'],
        ['/v3/nodes'],
        ['/v3/pods'],
      ]);
    });

    it('should link id to its object\'s links.self', async() => {
      const mounted = await mountReady({ data: { id: 'x', links: { self: '/v3/things/other' } }, apiRoot: '/v3' });
      const view = viewOf(mounted);
      const link = linksOf(view).findIndex((mark) => mark.text === '"x"');

      clickLink(view, link, 'click');

      expect(mounted.emitted('navigate')).toStrictEqual([['/v3/things/other']]);
    });

    it('should link type to <root>/schemas/<type> only when the object has links', async() => {
      const mounted = await mountReady({ data: { type: 'cluster', spec: { type: 'ClusterIP' } }, apiRoot: '/v3' });

      expect(linksOf(viewOf(mounted))).toStrictEqual([]);

      const withLinks = await mountReady({
        data: {
          type: 'cluster', links: { self: '/v3/clusters/a' }, spec: { type: 'ClusterIP' }
        },
        apiRoot: '/v3'
      });

      expect(linksOf(viewOf(withLinks)).map((link) => link.text)).toStrictEqual(['"cluster"', '"/v3/clusters/a"']);
    });

    it('should link a reference field of an object of the response\'s schema type to <collection>/<value>', async() => {
      const mounted = await mountReady({
        data: {
          type: 'cluster', projectId: 'p-1', nested: { type: 'node', projectId: 'p-2' }
        },
        schemaId:   'cluster',
        references: { projectId: '/v3/projects' },
      });
      const view = viewOf(mounted);
      const links = linksOf(view);

      expect(links.map((link) => link.text)).toStrictEqual(['"p-1"']);

      clickLink(view, 0, 'click');

      expect(mounted.emitted('navigate')).toStrictEqual([['/v3/projects/p-1']]);
    });

    it('should link a followable url string to its api url', async() => {
      const mounted = await mountReady({
        data: {
          url: 'https://rancher.example/v3/nodes', path: '/v1/pods', text: 'not a url'
        },
        apiRoot: '/v3'
      });

      expect(linksOf(viewOf(mounted)).map((link) => link.text)).toStrictEqual(['"/v1/pods"']);
    });

    it('should give no range for values inside a resource\'s actions', async() => {
      const mounted = await mountReady({
        data: {
          links:   { self: '/v3/x' },
          actions: { go: '/v3/x?action=go' },
        },
        apiRoot: '/v3'
      });

      expect(linksOf(viewOf(mounted)).map((link) => link.text)).toStrictEqual(['"/v3/x"']);
    });

    it.each([
      ['subscribe', '/v3/subscribe'],
      ['/apis', '/apis/apps/v1'],
      ['/api/...', '/api/v1/pods'],
      ['another origin', 'https://other.example/v3/x'],
    ])('should give no range for %s', async(_name, url) => {
      const mounted = await mountReady({ data: { value: url }, apiRoot: '/v3' });

      expect(linksOf(viewOf(mounted))).toStrictEqual([]);
    });

    it('should accept the origin of the response\'s own links.self', async() => {
      const mounted = await mountReady({
        data: {
          links: { self: 'https://rancher.example/v3/x' }, own: 'https://rancher.example/v3/y', foreign: 'https://other.example/v3/y'
        },
        apiRoot: '/v3'
      });
      const view = viewOf(mounted);

      expect(linksOf(view).map((link) => link.text)).toStrictEqual(['"https://rancher.example/v3/x"', '"https://rancher.example/v3/y"']);

      clickLink(view, 1, 'click');

      expect(mounted.emitted('navigate')).toStrictEqual([['/v3/y']]);
    });

    it('should rebuild the links when they change without the text', async() => {
      const mounted = await mountReady({
        data: { type: 'cluster', projectId: 'p-1' }, schemaId: 'cluster', references: {}
      });
      const view = viewOf(mounted);
      const text = view.state.doc.toString();

      expect(linksOf(view)).toStrictEqual([]);

      await mounted.setProps({ references: { projectId: '/v3/projects' } });
      await nextTick();

      expect(view.state.doc.toString()).toBe(text);
      expect(linksOf(view).map((link) => link.text)).toStrictEqual(['"p-1"']);
    });

    it('should render each link as an anchor with a role, a data-link index and no href', async() => {
      const mounted = await mountReady({ data: { links: { self: '/v3/x' }, other: '/v3/y' }, apiRoot: '/v3' });
      const links = linksOf(viewOf(mounted));

      // Each link's tag, role, data-link and href
      expect(links.map((link) => [link.tagName, link.attributes.role, link.attributes['data-link'], link.attributes.href])).toStrictEqual([
        ['a', 'link', '0', undefined],
        ['a', 'link', '1', undefined],
      ]);
    });

    it('should give an action link the role button', async() => {
      const mounted = await mountReady({
        data: { links: { self: '/v3/x' }, actions: { go: '/v3/x?action=go' } }, apiRoot: '/v3', linkActions: true
      });

      expect(linksOf(viewOf(mounted)).map((link) => [link.text, link.attributes.role])).toStrictEqual([
        ['"/v3/x"', 'link'],
        ['"go"', 'button'],
      ]);
    });

    it('should give every link a unique id of the form <prefix>-<index>', async() => {
      const mounted = await mountReady({
        data: {
          a: '/v3/a', b: '/v3/b', c: '/v3/c'
        },
        apiRoot: '/v3'
      });
      const ids = linksOf(viewOf(mounted)).map((link) => link.attributes.id);

      expect(new Set(ids).size).toBe(3);
      ids.forEach((id, index) => expect(id).toMatch(new RegExp(`^api-ui-link-[A-Za-z0-9]+-${ index }$`)));
    });
  });

  describe('clicks', () => {
    const data = { links: { self: '/v3/x' }, other: '/v3/y' };

    it('should emit navigate with the api url on a plain click, default prevented', async() => {
      const mounted = await mountReady({ data, apiRoot: '/v3' });
      const event = clickLink(viewOf(mounted), 0, 'click');

      expect(mounted.emitted('navigate')).toStrictEqual([['/v3/x']]);
      expect(mounted.emitted('open')).toBeUndefined();
      expect(event.defaultPrevented).toBe(true);
    });

    it.each([
      ['ctrl', { ctrlKey: true }],
      ['meta', { metaKey: true }],
      ['shift', { shiftKey: true }],
    ])('should emit open on a %s click', async(_name, init) => {
      const mounted = await mountReady({ data, apiRoot: '/v3' });

      clickLink(viewOf(mounted), 1, 'click', init);

      expect(mounted.emitted('open')).toStrictEqual([['/v3/y']]);
      expect(mounted.emitted('navigate')).toBeUndefined();
    });

    it('should emit open on a middle click', async() => {
      const mounted = await mountReady({ data, apiRoot: '/v3' });
      const event = clickLink(viewOf(mounted), 1, 'auxclick', { button: 1 });

      expect(mounted.emitted('open')).toStrictEqual([['/v3/y']]);
      expect(event.defaultPrevented).toBe(true);
    });

    it('should handle nothing for an alt click', async() => {
      const mounted = await mountReady({ data, apiRoot: '/v3' });
      const event = clickLink(viewOf(mounted), 0, 'click', { altKey: true });

      expect(mounted.emitted('navigate')).toBeUndefined();
      expect(mounted.emitted('open')).toBeUndefined();
      expect(event.defaultPrevented).toBe(false);
    });

    it('should handle nothing for an auxclick that is not the middle button', async() => {
      const mounted = await mountReady({ data, apiRoot: '/v3' });

      clickLink(viewOf(mounted), 0, 'auxclick', { button: 2 });

      expect(mounted.emitted('open')).toBeUndefined();
    });
  });

  describe('keyboard', () => {
    const data = {
      id:      'a',
      type:    'cluster',
      links:   { self: '/v3/clusters/a' },
      actions: { rotate: '/v3/clusters/a?action=rotate' },
    };
    const props = {
      data, apiRoot: '/v3', linkActions: true
    };

    // The link the keyboard is on: its range's mark and the viewer's aria-activedescendant
    const activeMarks = (view: EditorView) => marksOf(view, 'api-ui-link-active');

    it('should move to the first link with Tab, returning true', async() => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);
      const links = linksOf(view);

      expect(press(view, 'Tab')).toBe(true);
      expect(activeOf(view)).toBe(links[0].attributes.id);
      expect(activeMarks(view).map((mark) => [mark.from, mark.to])).toStrictEqual([[links[0].from, links[0].to]]);
    });

    it('should move to the next link with Tab and the previous with Shift+Tab', async() => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);
      const links = linksOf(view);

      press(view, 'Tab');
      press(view, 'Tab');

      expect(activeOf(view)).toBe(links[1].attributes.id);

      press(view, 'Tab', { shiftKey: true });

      expect(activeOf(view)).toBe(links[0].attributes.id);
    });

    it('should move to the last link with Shift+Tab when none is active', async() => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);
      const links = linksOf(view);

      expect(press(view, 'Tab', { shiftKey: true })).toBe(true);
      expect(activeOf(view)).toBe(links[links.length - 1].attributes.id);
    });

    it('should skip a link inside a folded range', async() => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);
      const links = linksOf(view);
      const text = view.state.doc.toString();
      const open = text.indexOf('{', text.indexOf('"links"'));

      view.dispatch({ effects: foldEffect.of({ from: open + 1, to: text.indexOf('}', open) }) });

      expect(links.map((link) => link.text)).toStrictEqual(['"a"', '"cluster"', '"/v3/clusters/a"', '"rotate"']);

      press(view, 'Tab');
      press(view, 'Tab');

      expect(activeOf(view)).toBe(links[1].attributes.id);

      press(view, 'Tab');

      expect(activeOf(view)).toBe(links[3].attributes.id);
    });

    it('should clear the link and return false for Tab past the last link', async() => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);
      const links = linksOf(view);

      for (let i = 0; i < links.length; i++) {
        press(view, 'Tab');
      }

      expect(press(view, 'Tab')).toBe(false);
      expect(activeOf(view)).toBeNull();
      expect(activeMarks(view)).toStrictEqual([]);
    });

    it('should clear the link and return false for Shift+Tab before the first link', async() => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);

      press(view, 'Tab');

      expect(press(view, 'Tab', { shiftKey: true })).toBe(false);
      expect(activeOf(view)).toBeNull();
    });

    it('should navigate on Enter for the active url link', async() => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);

      press(view, 'Tab');

      expect(press(view, 'Enter')).toBe(true);
      expect(mounted.emitted('navigate')).toStrictEqual([['/v3/clusters/a']]);
    });

    it.each([
      ['Shift+Enter', { shiftKey: true }],
      ['Mod+Enter', { ctrlKey: true }],
    ])('should open on %s for the active url link', async(_name, init) => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);

      press(view, 'Tab');

      expect(press(view, 'Enter', init)).toBe(true);
      expect(mounted.emitted('open')).toStrictEqual([['/v3/clusters/a']]);
      expect(mounted.emitted('navigate')).toBeUndefined();
    });

    it('should emit action on Enter for the active action link', async() => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);

      press(view, 'Tab', { shiftKey: true });

      expect(press(view, 'Enter')).toBe(true);
      expect(mounted.emitted('action')).toStrictEqual([['rotate', data]]);
    });

    it('should emit nothing on Mod+Enter for an action link', async() => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);

      press(view, 'Tab', { shiftKey: true });
      press(view, 'Enter', { ctrlKey: true });

      expect(mounted.emitted('action')).toBeUndefined();
      expect(mounted.emitted('open')).toBeUndefined();
      expect(mounted.emitted('navigate')).toBeUndefined();
    });

    it('should return false for Enter with no link active', async() => {
      const mounted = await mountReady(props);

      expect(press(viewOf(mounted), 'Enter')).toBe(false);
      expect(mounted.emitted('navigate')).toBeUndefined();
    });

    it('should clear the link on Escape, returning true, and return false when none is active', async() => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);

      expect(press(view, 'Escape')).toBe(false);

      press(view, 'Tab');

      expect(press(view, 'Escape')).toBe(true);
      expect(activeOf(view)).toBeNull();
      expect(activeMarks(view)).toStrictEqual([]);
    });

    it('should clear the link on blur', async() => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);

      press(view, 'Tab');
      view.contentDOM.dispatchEvent(new FocusEvent('blur'));

      expect(activeOf(view)).toBeNull();
    });

    it('should clear the link when the document is replaced', async() => {
      const mounted = await mountReady(props);
      const view = viewOf(mounted);

      press(view, 'Tab');
      await mounted.setProps({ data: { ...data, id: 'b' } });
      await nextTick();

      expect(activeOf(view)).toBeNull();
    });

    it('should clear the link when only the links are refreshed', async() => {
      const mounted = await mountReady({
        data: {
          type: 'cluster', projectId: 'p-1', link: '/v3/x'
        },
        schemaId:   'cluster',
        references: {}
      });
      const view = viewOf(mounted);

      press(view, 'Tab');

      expect(activeOf(view)).not.toBeNull();

      await mounted.setProps({ references: { projectId: '/v3/projects' } });
      await nextTick();

      expect(activeOf(view)).toBeNull();
    });
  });

  describe('action links', () => {
    const data = {
      id:      'list',
      links:   { self: '/v3/things' },
      actions: { reset: '/v3/things?action=reset' },
      data:    [
        {
          id: 'a', links: { self: '/v3/things/a' }, actions: { restart: '/v3/things/a?action=restart', stop: '/v3/things/a?action=stop' }
        },
        { id: 'b', links: { self: '/v3/things/b' } },
      ],
      other: { actions: { notAnAction: 'x' } },
    };

    it('should link the quoted key of each action of a resource, a collection and each item', async() => {
      const mounted = await mountReady({
        data, apiRoot: '/v3', linkActions: true
      });
      const actions = linksOf(viewOf(mounted)).filter((link) => link.attributes.role === 'button');

      expect(actions.map((link) => link.text)).toStrictEqual(['"reset"', '"restart"', '"stop"']);
    });

    it('should link no action keys elsewhere, nor the action urls', async() => {
      const mounted = await mountReady({
        data, apiRoot: '/v3', linkActions: true
      });
      const texts = linksOf(viewOf(mounted)).map((link) => link.text);

      expect(texts).not.toContain('"notAnAction"');
      expect(texts).not.toContain('"links"');
      expect(texts.some((text) => text.includes('action='))).toBe(false);
    });

    it('should link no action ranges without linkActions', async() => {
      const mounted = await mountReady({ data, apiRoot: '/v3' });

      expect(linksOf(viewOf(mounted)).filter((link) => link.attributes.role === 'button')).toStrictEqual([]);
    });

    it('should emit action with the name and the response on a plain click of the response\'s action', async() => {
      const mounted = await mountReady({
        data, apiRoot: '/v3', linkActions: true
      });
      const view = viewOf(mounted);
      const index = linksOf(view).findIndex((link) => link.text === '"reset"');

      clickLink(view, index, 'click');

      expect(mounted.emitted('action')).toStrictEqual([['reset', data]]);
    });

    it('should emit action with the name and the item for an item\'s action', async() => {
      const mounted = await mountReady({
        data, apiRoot: '/v3', linkActions: true
      });
      const view = viewOf(mounted);
      const index = linksOf(view).findIndex((link) => link.text === '"stop"');

      clickLink(view, index, 'click');

      expect(mounted.emitted('action')).toStrictEqual([['stop', data.data[0]]]);
    });

    it.each([
      ['a ctrl click', 'click', { ctrlKey: true }],
      ['a shift click', 'click', { shiftKey: true }],
      ['a middle click', 'auxclick', { button: 1 }],
    ])('should do nothing for %s of an action', async(_name, type, init) => {
      const mounted = await mountReady({
        data, apiRoot: '/v3', linkActions: true
      });
      const view = viewOf(mounted);
      const index = linksOf(view).findIndex((link) => link.text === '"reset"');

      clickLink(view, index, type, init);

      expect(mounted.emitted('action')).toBeUndefined();
      expect(mounted.emitted('open')).toBeUndefined();
      expect(mounted.emitted('navigate')).toBeUndefined();
    });
  });

  describe('collapse all and expand all', () => {
    const resource = {
      id:    'a',
      links: { self: '/v3/x' },
      spec:  { a: { b: 1 }, c: 2 },
      empty: {},
      none:  [],
      nums:  [1, 2],
      name:  'x',
    };

    const COLLAPSE = '[data-testid="code-mirror-collapse-all"]';
    const EXPAND = '[data-testid="code-mirror-expand-all"]';

    it('should show the editor\'s buttons labelled json.collapseAll and json.expandAll', async() => {
      const mounted = await mountReady({ data: resource });

      expect(mounted.find(COLLAPSE).attributes('aria-label')).toBe('internalApiUi.json.collapseAll');
      expect(mounted.find(EXPAND).attributes('aria-label')).toBe('internalApiUi.json.expandAll');
    });

    it('should translate the editor\'s Collapse all and Expand all phrases from json.collapseAll and json.expandAll', async() => {
      const mounted = await mountReady({ data: resource });
      const { state } = viewOf(mounted);

      expect([state.phrase('Collapse all'), state.phrase('Expand all')]).toStrictEqual(['internalApiUi.json.collapseAll', 'internalApiUi.json.expandAll']);
    });

    it('should show no buttons of its own', async() => {
      const mounted = await mountReady({ data: resource });

      expect(mounted.find('[data-testid="api-ui-json-collapse-all"]').exists()).toBe(false);
      expect(mounted.find('[data-testid="api-ui-json-expand-all"]').exists()).toBe(false);
    });

    it('should give the editor foldActions that fold each root field, leaving the root open', async() => {
      const mounted = await mountReady({ data: resource });
      const view = viewOf(mounted);
      const text = view.state.doc.toString();
      const actions = mounted.findComponent(RcCodeMirror).props('foldActions') as { collapseAll: (view: EditorView) => void, expandAll: (view: EditorView) => void };

      actions.collapseAll(view);

      expect(foldsOf(view)).toStrictEqual([foldOf(text, 'links'), foldOf(text, 'spec'), foldOf(text, 'nums')]);
    });

    it('should give the editor foldActions whose expandAll leaves no folds', async() => {
      const mounted = await mountReady({ data: resource });
      const view = viewOf(mounted);
      const actions = mounted.findComponent(RcCodeMirror).props('foldActions') as { collapseAll: (view: EditorView) => void, expandAll: (view: EditorView) => void };

      actions.collapseAll(view);
      expect(foldsOf(view)).toHaveLength(3);

      actions.expandAll(view);

      expect(foldsOf(view)).toStrictEqual([]);
    });

    it('should fold each root field\'s multi-line object or array, but not the root, not deeper ones, not one line values', async() => {
      const mounted = await mountReady({ data: resource });
      const view = viewOf(mounted);
      const text = view.state.doc.toString();

      await mounted.find(COLLAPSE).trigger('click');

      expect(foldsOf(view)).toStrictEqual([foldOf(text, 'links'), foldOf(text, 'spec'), foldOf(text, 'nums')]);
    });

    it('should fold each root field of a collection whose data is long', async() => {
      const data = {
        type:       'collection',
        data:       Array.from({ length: 600 }, (_value, i) => ({ id: `item-${ i }`, n: i })),
        pagination: { limit: 600 },
      };
      const mounted = await mountReady({ data });
      const view = viewOf(mounted);
      const text = view.state.doc.toString();

      await mounted.find(COLLAPSE).trigger('click');

      expect(text.length).toBeGreaterThan(20000);
      expect(foldsOf(view)).toStrictEqual([foldOf(text, 'data'), foldOf(text, 'pagination')]);
    });

    it('should leave no folds with Expand all', async() => {
      const mounted = await mountReady({ data: resource });
      const view = viewOf(mounted);

      await mounted.find(COLLAPSE).trigger('click');

      expect(foldsOf(view)).toHaveLength(3);

      await mounted.find(EXPAND).trigger('click');

      expect(foldsOf(view)).toStrictEqual([]);
    });
  });

  describe('fold-except', () => {
    const collection = {
      type: 'collection',
      data: [
        {
          id: 'a', links: { self: '/v3/x/a' }, spec: { k: 1 }, name: 'n'
        },
        {
          id: 'b', links: { self: '/v3/x/b' }, tags: ['t', 'u'], name: 'm'
        },
      ],
      pagination: { limit: 2 },
    };

    it('should start a collection with the named array open, its items open and their own fields folded', async() => {
      const mounted = await mountReady({ data: collection, foldExcept: ['data'] });
      const view = viewOf(mounted);
      const text = view.state.doc.toString();
      const dataStart = text.indexOf('"data"');

      expect(foldsOf(view)).toStrictEqual([
        foldOf(text, 'links', dataStart),
        foldOf(text, 'spec', dataStart),
        foldOf(text, 'links', text.indexOf('"id": "b"')),
        foldOf(text, 'tags', dataStart),
        foldOf(text, 'pagination'),
      ].sort((a, b) => a[0] - b[0]));
    });

    it('should start a named object field open, its object values open and their own fields folded, non-objects left', async() => {
      const definitions = {
        id:          'schemaDefinition',
        definitions: {
          'io.k8s.A': { type: 'object', resourceFields: { a: { type: 'string' } } },
          'io.k8s.B': { type: 'object', resourceFields: { b: { type: 'string' } } },
          text:       'plain',
        },
        other: { k: 1 },
      };
      const mounted = await mountReady({ data: definitions, foldExcept: ['definitions'] });
      const view = viewOf(mounted);
      const text = view.state.doc.toString();

      expect(foldsOf(view)).toStrictEqual([
        foldOf(text, 'resourceFields', text.indexOf('"io.k8s.A"')),
        foldOf(text, 'resourceFields', text.indexOf('"io.k8s.B"')),
        foldOf(text, 'other'),
      ]);
    });

    it('should fold nothing inside an array of non-objects', async() => {
      const mounted = await mountReady({ data: { list: [1, 2, 3], other: { k: 1 } }, foldExcept: ['list'] });
      const view = viewOf(mounted);
      const text = view.state.doc.toString();

      expect(foldsOf(view)).toStrictEqual([foldOf(text, 'other')]);
    });

    it('should compare the quoted key, so data does not match database', async() => {
      const mounted = await mountReady({ data: { data: { k: { x: 1 } }, database: { k: 1 } }, foldExcept: ['data'] });
      const view = viewOf(mounted);
      const text = view.state.doc.toString();

      expect(foldsOf(view)).toStrictEqual([foldOf(text, 'database')]);
    });

    it('should fold nothing without foldExcept', async() => {
      const mounted = await mountReady({ data: collection });

      expect(foldsOf(viewOf(mounted))).toStrictEqual([]);
    });

    it('should fold each new response again as asked', async() => {
      const mounted = await mountReady({ data: { a: { k: 1 }, data: { z: 1 } }, foldExcept: ['data'] });
      const view = viewOf(mounted);

      await mounted.setProps({
        data: {
          b: { k: 1 }, c: { k: 2 }, data: { z: 1 }
        }
      });
      await nextTick();

      const text = view.state.doc.toString();

      expect(foldsOf(view)).toStrictEqual([foldOf(text, 'b'), foldOf(text, 'c')]);
    });

    it('should be ignored by Collapse all, which folds everything', async() => {
      const mounted = await mountReady({ data: { a: { k: 1 }, data: { z: 1 } }, foldExcept: ['data'] });
      const view = viewOf(mounted);
      const text = view.state.doc.toString();

      await mounted.find('[data-testid="code-mirror-collapse-all"]').trigger('click');

      expect(foldsOf(view)).toStrictEqual([foldOf(text, 'a'), foldOf(text, 'data')]);
    });
  });

  describe('fill', () => {
    it('should give the root the fill class with fill', async() => {
      const mounted = await mountReady({ data: { a: 1 }, fill: true });

      expect(mounted.find('[data-testid="api-ui-json"]').classes()).toContain('fill');
    });

    it('should not give the root the fill class without fill', async() => {
      const mounted = await mountReady({ data: { a: 1 } });

      expect(mounted.find('[data-testid="api-ui-json"]').classes()).not.toContain('fill');
    });

    it('should make the scroller overflow auto with fill, and not without it', async() => {
      const filled = await mountReady({ data: { a: 1 }, fill: true });
      const plain = await mountReady({ data: { a: 1 } });
      const overflowOf = (mounted: VueWrapper<any>) => getComputedStyle(viewOf(mounted).scrollDOM).overflow;

      expect(overflowOf(filled)).toBe('auto');
      expect(overflowOf(plain)).not.toBe('auto');
    });
  });
});
