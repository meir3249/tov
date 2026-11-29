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
  push_subscription: PushSubscriptionData | null | string; //stored as string in supabase
  enabled: boolean;
  message_index: number;
};

export type Message = {
  id: number;
  content: string;
  tags: string[];
};
