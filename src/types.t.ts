export type PushSubscriptionData = {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
};

export type Subscription = {
  id: string;
  push_subscription: PushSubscriptionData | null | string; //stored as string in supabase
  enabled: boolean;
};
