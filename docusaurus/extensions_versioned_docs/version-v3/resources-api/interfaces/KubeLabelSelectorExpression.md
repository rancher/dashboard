# KubeLabelSelectorExpression

A label selector requirement that contains values, a key, and an operator that relates the key and values.

See https://kubernetes.io/docs/reference/generated/kubernetes-api/v1.31/#labelselectorrequirement-v1-meta

## Properties

### key

```ts
key: string;
```

The label key that the selector applies to

***

### operator

```ts
operator: "In" | "NotIn" | "Exists" | "DoesNotExist" | "Gt" | "Lt";
```

Gt and Lt are only applicable to node selectors

***

### values?

```ts
optional values?: string[];
```

An array of string values. If the operator is In or NotIn, the values array must be non-empty. If the operator is Exists or DoesNotExist, the values array must be empty. If the operator is Gt or Lt, the values array must have a single element, which will be interpreted as an integer. This array is replaced during a strategic merge patch.
