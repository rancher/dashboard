# NotificationConfig

Configuration object for the Notification Center

## Properties

### id?

```ts
optional id?: string;
```

Unique ID for the notification

***

### preference?

```ts
optional preference?: NotificationPreference;
```

- **[NotificationPreference](NotificationPreference.md)**

User Preference tied to the notification (the preference will be updated when the notification is marked read)

***

### primaryAction?

```ts
optional primaryAction?: NotificationAction;
```

- **[NotificationAction](NotificationAction.md)**

Primary action to be shown in the notification

***

### progress?

```ts
optional progress?: number;
```

Progress (0-100) for notifications of type `Task`

***

### secondaryAction?

```ts
optional secondaryAction?: NotificationAction;
```

- **[NotificationAction](NotificationAction.md)**

Secondary to be shown in the notification
