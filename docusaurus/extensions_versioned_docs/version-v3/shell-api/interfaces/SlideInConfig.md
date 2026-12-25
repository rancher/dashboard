# SlideInConfig

Configuration object for opening a Slide-In panel. Here's what a Slide-In looks like in Rancher UI:

## Properties

### disableFocusTrap?

```ts
optional disableFocusTrap?: boolean;
```

When `true`, disables the focus trap on the Slide-In panel.
Useful for panels with no focusable elements or custom focus management.

***

### height?

```ts
optional height?: SlideInHeight;
```

Height preset for the Slide-In panel. Defaults to `'default'` (below header).

- `'default'` — positioned below the header bar, filling the remaining viewport height
- `'full'` — full viewport height (100vh), covering the header and side menu

***

### props?

```ts
optional props?: object;
```

Vue Props to pass directly to the component rendered inside the slide in panel in an object format as "props=..."

Useful for passing additional information or context to the component rendered inside the Slide-In window

#### Index Signature

```ts
[key: string]: any
```

***

### ~~showHeader?~~

```ts
optional showHeader?: boolean;
```

#### Deprecated

No longer needed — header visibility is inferred from the presence of `title`. Full deprecation expected in Rancher 2.17.

***

### title?

```ts
optional title?: string;
```

Title for the Slide-In panel.
When set, the component is wrapped in the standard drawer (`RcDrawer`): a header with the title
and a close button, and a body.
When omitted, the component renders its own chrome. Leave it out for a component whose root is
`RcDrawer`, or the component is wrapped in a second drawer.

***

### ~~top?~~

```ts
optional top?: string;
```

#### Deprecated

No longer needed — automatically managed based on `panelHeight`. Full deprecation expected in Rancher 2.17.

***

### width?

```ts
optional width?: SlideInWidth;
```

Width preset for the Slide-In panel. Defaults to `'default'` (33%).

- `'default'` — 33% of the viewport width
- `'medium'` - 50% of the viewport width
- `'wide'` — 73% of the viewport width
