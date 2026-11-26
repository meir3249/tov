export type PushSubscriptionData = {
    endpoint: string;
    expirationTime?: number | null;
    keys: {
        p256dh: string;
        auth: string;
    };
};

export type Sub = {
    id: string;
    push_subscription: PushSubscriptionData | null;
    enabled: boolean;
    message_index: number;
};
