# NotificationHandler

Interface for notification handler

## Methods

### onReadUpdated()

```ts
onReadUpdated(notification, read): void;
```

Called when a notification with this handler has its read status is updated (read or unread)

#### Parameters

##### notification

[`Notification`](../type-aliases/Notification.md)

Notification that was marked read or unread

##### read

`boolean`

Indicates whether the notification was updated to be read or unread

#### Returns

`void`
