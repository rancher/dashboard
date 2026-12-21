# PaginationParamFilter

This is a convenience class for the `filter` param which works some magic, adds defaults and converts to the required PaginationParam format.

for example

- filter=???

including `fields` this could be

- filter=a=b

See description for PaginationParam for how multiple of these can be combined together to AND or OR together

For more information regarding the API see https://github.com/rancher/steve?tab=readme-ov-file#filter

## Extends

- `PaginationParam`

## Constructors

### Constructor

```ts
new PaginationParamFilter(__namedParameters): PaginationParamFilter;
```

#### Parameters

##### \_\_namedParameters

###### equals?

`boolean` = `true`

should param equal fields

For definition see PaginationParam `equals`

###### fields?

[`PaginationFilterField`](PaginationFilterField.md)[] = `[]`

Collection of fields to filter by.

Fields are ORd together

For definition see PaginationParam `fields`

#### Returns

`PaginationParamFilter`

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

## Methods

### createMultipleFields()

```ts
static createMultipleFields(fields): PaginationParam;
```

Convenience method when you just want an instance of PaginationParamFilter with a simple `filter=a=1,b=2,c=3` PaginationParam

These will be OR'd together

#### Parameters

##### fields

[`PaginationFilterField`](PaginationFilterField.md)[]

#### Returns

`PaginationParam`

***

### createSingleField()

```ts
static createSingleField(field): PaginationParam;
```

Convenience method when you just want an instance of PaginationParamFilter with a simple `filter=x=y` param

#### Parameters

##### field

`FilterFieldCtorArgs`

#### Returns

`PaginationParam`
