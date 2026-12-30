# PaginationParamProjectOrNamespace

This is a convenience class for the `projectsornamespaces` param which works some magic, adds defaults and converts to the required PaginationParam format

See description for PaginationParam for how multiple of these can be combined together to AND or OR together

For more information regarding the API see https://github.com/rancher/steve?tab=readme-ov-file#projectsornamespaces

## Extends

- `PaginationParam`

## Constructors

### Constructor

```ts
new PaginationParamProjectOrNamespace(__namedParameters): PaginationParamProjectOrNamespace;
```

#### Parameters

##### \_\_namedParameters

###### equals?

`boolean` = `true`

should param equal fields
For definition see PaginationParam `equals`

###### projectOrNamespace?

`string`[] = `[]`

Collection of projects / namespace id's to filter by

These are OR'd together

For clarification on definition see [PaginationFilterField](PaginationFilterField.md)

#### Returns

`PaginationParamProjectOrNamespace`

#### Overrides

```ts
PaginationParam.constructor
```

## Properties

### equals

```ts
equals: boolean;
```

should fields equal param.

For example projectsornamexspaces=x or projectsornamexspaces!=x

#### Inherited from

```ts
PaginationParam.equals
```

***

### fields

```ts
fields: PaginationFilterField[];
```

Fields to filter by

For example metadata.namespace=abc OR metadata.namespace=xyz

#### Inherited from

```ts
PaginationParam.fields
```

***

### param

```ts
param: string;
```

Query Param. For example `filter` or `projectsornamespaces`

#### Inherited from

```ts
PaginationParam.param
```
