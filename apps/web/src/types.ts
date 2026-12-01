export interface User {
  userId: string;
  username: string;
  fullName?: string;
  email?: string;
  avatarUrl?: string;
  roles: string[];
}

export interface Product {
  productId: string;
  name: string;
  company: string;
  price: number;
  image: string;
  description: string;
  featured: boolean;
}

export interface Cart {
  cartId: string;
  numItemsInCart: number;
  cartTotal: number;
  shipping: number;
  tax: number;
  orderTotal: number;
  cartItems: CartItem[];
}

export interface CartItem {
  cartItemId: string;
  amount: number;
  productId: string;
  product: Product;
}

export interface Rating {
  rating: number;
  count: number;
}

export interface Review {
  reviewId: string;
  rating: number;
  comment: string;
  authorName: string;
  authorImageUrl?: string;
  createdAt: string;
  productId: string;
}

export interface Order {
  orderId: string;
  orderTotal: number;
  tax: number;
  shipping: number;
  productsCount: number;
  createdAt: string;
  email: string;
  status: string;
}

export interface AdminUser {
  userId: string;
  userName: string;
  fullName: string;
  email: string;
  status: string;
  roles: string[];
}

export interface Conversation {
  conversationId: string;
  otherUserName?: string;
  otherUserId?: string;
  lastMessageContent?: string;
  unreadCount: number;
}

export interface Message {
  messageId: string;
  senderUserId?: string;
  senderType: 'USER' | 'AI';
  content: string;
  createdAt: string;
}

export interface Notification {
  notificationId: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
  target?: { type: string; id: string; url?: string };
}

export interface NotificationPage {
  items: Notification[];
  nextCursor?: string | null;
}
