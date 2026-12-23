---
toc_max_heading_level: 4
---

# Actions

An action is typically represented as a button or icon and can be invoked by a user to execute a particular function.

Actions are added to Rancher via the `addAction` method.

## addAction

*(Rancher version v2.7.2)*

This method adds a button/action to the UI.

Method:

```ts
plugin.addAction(where: String, when: LocationConfig, options: Object);
```

_Arguments_

`where` string parameter admissable values for this method:

| Key | Type | Rancher Version | Description |
|---|---|---|---|
|`ActionLocation.HEADER`| String | v2.7.2 | Location for an action on the Header of Rancher Dashboard |
|`ActionLocation.HEADER_MENU`| String | v2.17 | Location for an entry in the three dot menu of the Header of Rancher Dashboard |
|`ActionLocation.TABLE`| String | v2.7.2 | Location for an action on a List View Table of Rancher Dashboard |

<br/>

`when` Object admissable values:

`LocationConfig` as described above for the [LocationConfig object](./common#locationconfig).

`options` is typed per location: `HeaderAction` for `ActionLocation.HEADER`, `HeaderMenuAction` for `ActionLocation.HEADER_MENU` and `TableRowAction` for `ActionLocation.TABLE` (all from `@shell/core/types`). `Action` still takes every location's options together.

<br/>
<br/>

### ActionLocation.HEADER options

*(From Rancher version v2.7.2)*

![Header Actions](../screenshots/header-actions.png)

`options` config object. Admissable parameters for the `options` with `'ActionLocation.HEADER'` are:

| Key | Type | Rancher Version | Description |
|---|---|---|---|
|`tooltip`| String | v2.7.2 | Text for tooltip of button |
|`tooltipKey`| String | v2.7.2 | Same as "tooltip" but allows for translation. Will superseed "tooltip" |
|`shortcut`| String | v2.7.2 | Shortcut key bindings. Passed as a string (ex: m), for which the default will be `Ctrl+m` for Linux/Windows and `Meta+m` for Mac OS. Check examples below |
|`icon`| String | v2.7.2 | icon name (based on [rancher icons](https://rancher.github.io/icons/)) |
|`svg`| String | v2.7.2 | URL of an SVG icon, as returned by importing the SVG file (ex: `import icon from './icon.svg'`) |
|`enabled`| Function | v2.7.2 | Whether the action/button is enabled or not. A function returning a boolean is checked again whenever the reactive state it reads changes; one returning a promise is checked on navigation |
|`disabledTooltip`| String | v2.7.2 | Text for the tooltip while the button is disabled, saying why |
|`disabledTooltipKey`| String | v2.7.2 | Same as "disabledTooltip" but allows for translation. Will superseed "disabledTooltip" |
|`hidden`| Boolean | v2.7.2 | No button: the action is only its `shortcut`. Defaults to `false` |
|`showNotificationIndicator`| Function | v2.17 | Function that returns a boolean indicating whether to show the notification indicator. Only available for `'ActionLocation.HEADER'` |
|`invoke`| Function | v2.7.2 | function executed when action/button is clicked |

Usage example for `'ActionLocation.HEADER'`:

```ts
plugin.addAction(
  ActionLocation.HEADER,
  {},
  {
    tooltipKey: 'plugin-examples.header-action-one',
    tooltip:    'Test Action1',
    shortcut:   'm',
    icon:       'icon-pipeline',
    invoke(opts: any, resources: any) {
      console.log('action executed 1', this); // eslint-disable-line no-console
      console.log(opts); // eslint-disable-line no-console
      console.log(resources); // eslint-disable-line no-console
    }
  }
);
```

```ts
plugin.addAction(
  ActionLocation.HEADER,
  {},
  {
    tooltipKey: 'plugin-examples.header-action-two',
    tooltip:    'Test Action2',
    shortcut:   'b',
    svg:        require('@pkg/test-features/icons/rancher-desktop.svg'),
    enabled(ctx: any) {
      return true;
    },
    showNotificationIndicator: () => {
      return store.getters[`unread-messages`] > 0;
    },
    invoke(opts: any, resources: any) {
      console.log('action executed 2', this); // eslint-disable-line no-console
      console.log(opts); // eslint-disable-line no-console
      console.log(resources); // eslint-disable-line no-console
    }
  }
);
```

<br/>
<br/>

### ActionLocation.HEADER_MENU options

*(From Rancher version v2.17)*

An entry in the Header's three dot menu, listed with the entries the current page adds (e.g. "Set as login page"). The menu shows whenever it has an entry, from the page or an extension.

`options` config object. Admissable parameters for the `options` with `'ActionLocation.HEADER_MENU'` are:

| Key | Type | Rancher Version | Description |
|---|---|---|---|
|`label`| String | v2.17 | Entry label |
|`labelKey`| String | v2.17 | Same as "label" but allows for translation. Will superseed "label" |
|`icon`| String | v2.17 | icon name (based on [rancher icons](https://rancher.github.io/icons/)) |
|`svg`| String | v2.17 | URL of an SVG icon, as returned by importing the SVG file (ex: `import icon from './icon.svg'`) |
|`weight`| Number | v2.17 | Order in the menu, highest first. The page's own entries have weight 0. Defaults to 0; entries with the same weight keep the order they were added in, the page's own first |
|`enabled`| Function \| Boolean | v2.17 | Whether the entry is shown. A function returning a boolean is checked again whenever the reactive state it reads changes. An entry that isn't enabled is left out of the menu |
|`invoke`| Function | v2.17 | function executed when the entry is clicked |

Usage example for `'ActionLocation.HEADER_MENU'`:

```ts
plugin.addAction(
  ActionLocation.HEADER_MENU,
  { resource: ['*'] },
  {
    labelKey: 'plugin-examples.header-menu-action',
    label:    'Open in my tool',
    icon:     'icon-code',
    weight:   -10,
    invoke(opts: any, resources: any, globals: any) {
      console.info('header menu entry for', globals.$route.params.resource); // eslint-disable-line no-console
    }
  }
);
```

<br/>
<br/>

### ActionLocation.TABLE options

*(From Rancher version v2.7.2)*

_INLINE TABLE ACTION_

![inline table action](../screenshots/inline-table-action.png)

_BULKABLE/GLOBAL TABLE ACTION_

![bulkable table action](../screenshots/inline-and-bulkable.png)

`options` config object. Admissable parameters for the `options` with `'ActionLocation.TABLE'` are:

| Key | Type | Description |
|---|---|---|
|`label`| String | Action label |
|`labelKey`| String | Same as "label" but allows for translation. Will superseed "label" |
|`icon`| String | icon name (based on [rancher icons](https://rancher.github.io/icons/)) |
|`svg`| String | URL of an SVG icon, as returned by importing the SVG file (ex: `import icon from './icon.svg'`) |
|`divider`| Boolean | Shows a line separator (divider) in actions menu |
|`multiple`| Boolean | Whether the action/button is bulkable (can be performed on multiple list items) |
|`enabled`| Function | Whether the action/button is enabled or not |
|`invoke`| Function | function executed when action/button is clicked |
|`id`| String | Identifies the action, so the shell can run it for a resource outside the action menu (from v2.17). The ids the shell runs are in `TABLE_ROW_ACTION_ID` (`@shell/core/types`): `TABLE_ROW_ACTION_ID.VIEW_IN_API` is run by a resource's `viewInApi()` |


Usage example for `'ActionLocation.TABLE'`:

_RENDERING A SIMPLE DIVIDER_

```ts
plugin.addAction( 
  ActionLocation.TABLE,
  { resource: ['catalog.cattle.io.clusterrepo'] }, 
  { divider: true });
```


_CONFIGURING A NON-BULKABLE ACTION (inline action)_

```ts
plugin.addAction(
  ActionLocation.TABLE,
  { resource: ['catalog.cattle.io.clusterrepo'] }, 
  {
    label:    'some-extension-action',
    labelKey: 'plugin-examples.table-action-one',
    icon:     'icon-pipeline',
    enabled(ctx: any) {
      return true;
    },
    invoke(opts: ActionOpts, values: any[]) {
      console.log('table action executed 1', this, opts, values); // eslint-disable-line no-console
    }
  }
);
```


_CONFIGURING AN INLINE AND BULKABLE ACTION_

```ts
plugin.addAction(
  ActionLocation.TABLE,
  { resource: ['catalog.cattle.io.clusterrepo'] }, 
  {
    label:    'some-bulkable-action',
    labelKey: 'plugin-examples.table-action-two',
    svg:      require('@pkg/test-features/icons/rancher-desktop.svg'),
    multiple: true,
    enabled(ctx: any) {
      return true;
    },
    invoke(opts: ActionOpts, values: any[]) {
      console.log('table action executed 2', this); // eslint-disable-line no-console
      console.log(opts); // eslint-disable-line no-console
      console.log(values); // eslint-disable-line no-console
    },
  }
);
```
