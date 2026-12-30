'use client'

import type { ApiPost } from '@/features/post/Post'
import type { Notification as InboxItem } from "@/features/notifications/NotificationItem";
import { Actions } from "./actions";
import type { ActionType } from "./actions";
import type { ApiRequestOptions } from "./api.types";
import { publicId } from '../helpers/publicId';
import { httpClient } from "./httpClient";
import { submitTip, scaledBalance, walletAmount, withdrawalCost, validWithdrawalStatus, type WithdrawalStatus } from "./wallet";
import { currentCredential, forgetCredential, isSessionRejection, validSessionUser } from "./browserSession";
import { DEFAULT_APP_URL } from "../constants/constants";
import { getRuntimeAppDomain } from "../platform/runtime";

export type GlobalSearchScope = 'all' | 'people' | 'events' | 'posts' | 'places' | 'groups';

export interface GlobalSearchResponse {
  query?: string;
  users?: Array<Record<string, unknown>>;
  events?: Array<Record<string, unknown>>;
  posts?: Array<Record<string, unknown>>;
  places?: Array<Record<string, unknown>>;
  groups?: Array<Record<string, unknown>>;
}

export interface PremiumStatus {
  available: boolean;
  active: boolean;
  manage: boolean;
}

export interface DepositOptions {
  origin: string;
  currency: string;
  units: number;
  asset?: string;
  asset_units?: number;
  chain_id?: number;
  token?: string;
}

export type DepositRequest = { method: 'address' } | { method: 'checkout'; amount: string; idempotency_key: string };
export type DepositResult = { address: string; chain: string } | { url: string; expires_at: string };

function validDepositOptions(o: DepositOptions) {
  const origin = new URL(o.origin);
  const code = /^[A-Z][A-Z0-9]{1,15}$/;
  return origin.protocol === 'https:' && origin.origin === o.origin && code.test(o.currency)
    && Number.isSafeInteger(o.units) && o.units > 0 && (!o.asset || (code.test(o.asset)
    && Number.isSafeInteger(o.asset_units) && (o.asset_units ?? 0) > 0
    && Number.isSafeInteger(o.chain_id) && (o.chain_id ?? -1) >= 0 && (o.token == null || typeof o.token === 'string')));
}

export interface WalletStep {
  state: 'setup' | 'activate' | 'ready' | 'new_address' | 'challenge' | 'waiting' | 'locked' | 'invalid' | 'limit' | 'funds';
  uri?: string;
  challenge?: string;
  until?: string;
  daily_limit: string;
  remaining: string;
  delay_hours: number;
}

export interface WithdrawalOptions {
  asset: string;
  chain: string;
  chain_id: number;
  token?: string;
  units: number;
  decimals: number;
  quote: string;
}

function validWithdrawalOptions(o: WithdrawalOptions) {
  return /^[A-Z][A-Z0-9]{1,15}$/.test(o.asset) && /^[a-z0-9-]+$/.test(o.chain)
    && Number.isSafeInteger(o.chain_id) && o.chain_id >= 0 && Number.isInteger(o.decimals)
    && o.decimals >= 0 && o.decimals <= 18 && Number.isSafeInteger(o.units) && o.units > 0
    && typeof o.quote === 'string' && o.quote.length > 0 && (o.token == null || typeof o.token === 'string');
}

export interface WalletEntry {
  status?: WithdrawalStatus;
  id: string;
  kind: 'tip' | 'gift' | 'referral' | 'deposit' | 'withdrawal' | 'withdrawal_return';
  amount: string;
  incoming: boolean;
  created_at: string;
}

export interface CountedViewResponse {
  counted: boolean;
}

export type OEmbedResourceType = 'photo' | 'video' | 'link' | 'rich';

export interface OEmbedResponse {
  version: string;
  type: OEmbedResourceType;
  title?: string;
  author_name?: string;
  author_url?: string;
  provider_name?: string;
  provider_url?: string;
  cache_age?: number;
  thumbnail_url?: string;
  thumbnail_width?: number;
  thumbnail_height?: number;
  url?: string;
  html?: string;
  width?: number;
  height?: number;
}

export interface LinkMetadata {
  title?: string;
  description?: string;
  image?: string;
  image_alt?: string;
  url?: string;
  site_name?: string;
  type?: string;
  locale?: string;
}

export interface LinkMetadataResponse {
  og?: LinkMetadata;
  twitter?: LinkMetadata;
  oembed?: OEmbedResponse;
}

export type EventRSVPStatus = 'going' | 'not_going' | 'maybe';

export interface EventAttendeeResponse {
  id: string;
  event_id: string;
  user_public_id: string;
  username: string;
  displayname: string;
  avatar_url?: string;
  status: EventRSVPStatus;
  joined_at: string;
  updated_at: string;
}

export interface EventRSVPResponse {
  status: EventRSVPStatus | null;
  attendees: EventAttendeeResponse[];
  counts: {
    going: number;
    not_going: number;
    maybe: number;
  };
}

const fallbackAppDomain = (() => {
  try {
    return new URL(DEFAULT_APP_URL).hostname || "coolvibes.gay";
  } catch {
    return "coolvibes.gay";
  }
})();

export const getCurrentAppDomain = () => {
  const runtimeAppDomain = getRuntimeAppDomain()?.trim();
  if (runtimeAppDomain) return runtimeAppDomain;

  if (typeof window === "undefined") return fallbackAppDomain;

  const hostname = window.location.hostname;
  if (!hostname || hostname === "localhost" || hostname === "127.0.0.1") {
    return fallbackAppDomain;
  }

  return hostname;
};

export class ApiService {
  private withAppDomain(body: Record<string, unknown>): Record<string, unknown> {
    const existingDomain = body.domain;
    return {
      ...body,
      domain: typeof existingDomain === "string" && existingDomain.trim()
        ? existingDomain
        : getCurrentAppDomain(),
    };
  }

  private ensureFormDataAppDomain(formData: FormData) {
    if (!formData.has("domain")) {
      formData.append("domain", getCurrentAppDomain());
    }
  }

  private isFileLike(value: unknown) {
    const isBlob = typeof Blob !== "undefined" && value instanceof Blob;
    const isFile = typeof File !== "undefined" && value instanceof File;
    return isBlob || isFile;
  }

  private buildFormData(body: Record<string, unknown>): FormData {
    const formData = new FormData();

    for (const [key, value] of Object.entries(body)) {
      if (value === undefined || value === null) continue;

      if (this.isFileLike(value)) {
        formData.append(key, value as Blob);
        continue;
      }

      if (Array.isArray(value)) {
        if (value.length === 0) continue;
        const hasFile = value.some((entry) => this.isFileLike(entry));
        const shouldExpand = hasFile || key.endsWith("[]");
        if (shouldExpand) {
          const arrayKey = key.endsWith("[]") ? key : `${key}[]`;
          value.forEach((entry) => {
            if (entry === undefined || entry === null) return;
            if (this.isFileLike(entry)) {
              formData.append(arrayKey, entry as Blob);
              return;
            }
            if (typeof entry === "object") {
              formData.append(arrayKey, JSON.stringify(entry));
              return;
            }
            formData.append(arrayKey, String(entry));
          });
        } else {
          formData.append(key, JSON.stringify(value));
        }
        continue;
      }

      if (typeof value === "object") {
        formData.append(key, JSON.stringify(value));
      } else {
        formData.append(key, String(value));
      }
    }

    return formData;
  }


  async fetchMetadata(url: string): Promise<LinkMetadataResponse> {
    return this.call<LinkMetadataResponse>(Actions.CMD_LINK_METADATA, {
      method: "POST",
      body: { url: encodeURIComponent(url) }
    });
  }

  async checkNewNotifications(limit = 1, cursor: string | null = null) {
    return this.call<{
      notifications: InboxItem[];
      cursor?: { next?: string | null; prev?: string | null };
      next_cursor?: string | null;
    }>(Actions.CMD_USER_GET_NOTIFICATIONS, {
      method: "POST",
      body: { limit, cursor }
    });
  }

  async claimBrowserNotification() {
    return this.call<{ notifications: InboxItem[] }>(Actions.CMD_GET_NOTIFICATIONS, { method: "POST" });
  }

  async markNotificationsRead(scope: { notification_id: string } | { all: true }) {
    const result = await this.call<{ is_read: boolean; updated: number }>(
      Actions.CMD_USER_MARK_NOTIFICATIONS_SEEN, { method: "POST", body: scope }
    );
    if (result?.is_read !== true) throw new Error('Missing read acknowledgement');
    return result;
  }

  async premiumStatus(signal?: AbortSignal): Promise<PremiumStatus> {
    const result = await this.call<PremiumStatus>(Actions.CMD_PREMIUM_STATUS, { method: 'POST', signal });
    if (typeof result?.available !== 'boolean' || typeof result.active !== 'boolean' || typeof result.manage !== 'boolean') {
      throw new Error('Invalid Premium status');
    }
    return result;
  }

  async premiumLink(plan: 'monthly' | 'yearly' | 'portal', signal?: AbortSignal): Promise<string> {
    const result = await this.call<{ url: string }>(Actions.CMD_PREMIUM_LINK, { method: 'POST', body: { plan }, signal });
    const url = new URL(result.url);
    const host = plan === 'portal' ? 'billing.stripe.com' : 'checkout.stripe.com';
    if (url.protocol !== 'https:' || url.host !== host || url.username || url.password || url.pathname === '/') {
      throw new Error('Invalid Premium link');
    }
    return url.href;
  }

  async walletDeposit(body: DepositRequest, options: DepositOptions, signal: AbortSignal): Promise<DepositResult> {
    if (!validDepositOptions(options)) throw new Error('Invalid deposit options');
    const result = await this.call<DepositResult>(Actions.CMD_USER_DEPOSIT, { method: 'POST', body, signal });
    if (body.method === 'address' && options.asset && 'address' in result && typeof result.chain === 'string' && result.chain &&
      typeof result.address === 'string' && /^\S{8,256}$/.test(result.address)) return { address: result.address, chain: result.chain };
    if (body.method === 'checkout' && 'url' in result) {
      const url = new URL(result.url);
      if (url.origin === options.origin && !url.username && !url.password && !url.search && !url.hash &&
        /^\/checkout\/[A-Za-z0-9_-]+$/.test(url.pathname) && Date.parse(result.expires_at) > Date.now()) {
        return { url: url.href, expires_at: result.expires_at };
      }
    }
    throw new Error('Invalid wallet destination');
  }

  async walletSecurity(operation: 'status' | 'enroll' | 'activate' | 'prepare' | 'register', fields: Record<string, string> = {}, signal?: AbortSignal) {
    const step = await this.call<WalletStep>(Actions.CMD_WALLET_SECURITY, { method: 'POST', body: { operation, ...fields }, signal });
    if (!step || !['setup', 'activate', 'ready', 'new_address', 'challenge', 'waiting', 'locked', 'invalid', 'limit', 'funds'].includes(step.state)
      || !walletAmount(step.daily_limit) || !walletAmount(step.remaining) || scaledBalance(step.remaining) > scaledBalance(step.daily_limit)
      || !Number.isSafeInteger(step.delay_hours) || step.delay_hours < 1
      || (step.state === 'activate' && !step.uri?.startsWith('otpauth://totp/'))
      || (step.state === 'challenge' && !step.challenge)
      || (['activate', 'challenge', 'waiting', 'locked'].includes(step.state) && !Number.isFinite(Date.parse(step.until ?? '')))) {
      throw new Error('Invalid withdrawal verification');
    }
    return step;
  }

  async walletWithdraw(address: string, amount: string, options: WithdrawalOptions, key: string, challenge: string, otp: string) {
    const cost = withdrawalCost(amount, options.units, options.decimals);
    if (!validWithdrawalOptions(options) || !cost) throw new Error('Invalid withdrawal');
    const result = await this.call<{ id: string; amount: string; status: WithdrawalStatus }>(Actions.CMD_USER_WITHDRAW, {
      method: 'POST', body: { address, amount, quote: options.quote, idempotency_key: key, challenge, otp },
    });
    if (!result?.id || !validWithdrawalStatus(result.status) || result.amount !== cost) throw new Error('Invalid payout receipt');
    return result;
  }

  async walletTransactions(cursor: string | null) {
    const page = await this.call<{
      balance: string;
      withdrawable?: string;
      promotional?: string;
      transactions: WalletEntry[];
      deposits?: DepositOptions | null;
      withdrawals?: WithdrawalOptions | null;
      cursor?: { next?: string | null };
    }>(Actions.CMD_USER_TRANSACTIONS, { method: 'POST', body: { limit: 30, cursor } });
    if (!walletAmount(page?.balance) || (page.deposits != null && !validDepositOptions(page.deposits)) ||
      (page.withdrawals != null && !validWithdrawalOptions(page.withdrawals)) || !Array.isArray(page.transactions) || page.transactions.some(item =>
      !item?.id || typeof item.incoming !== 'boolean' || !walletAmount(item.amount) ||
      !['tip', 'gift', 'referral', 'deposit', 'withdrawal', 'withdrawal_return'].includes(item.kind) ||
      (item.kind === 'withdrawal' && (item.incoming || !validWithdrawalStatus(item.status))) ||
      (['deposit', 'withdrawal_return'].includes(item.kind) && !item.incoming) || !Number.isFinite(Date.parse(item.created_at))
    )) throw new Error('Invalid wallet response');
    if (page.withdrawable == null && page.promotional == null) {
      page.withdrawals = null;
    } else if (!walletAmount(page.withdrawable) || !walletAmount(page.promotional)
      || scaledBalance(page.withdrawable) + scaledBalance(page.promotional) !== scaledBalance(page.balance)) {
      throw new Error('Inconsistent wallet balance');
    }
    return page;
  }

  async handleGetVapidKey() {
    return this.call(Actions.CMD_GET_VAPID_PUBLIC_KEY, {
      method: "POST",
    });
  }

  async handleSetVapidSubscriptions(params: unknown) {
    return this.call(Actions.CMD_SET_VAPID_SUBSCRIBE, {
      method: "POST",
      body: params
    });
  }

  async handleRegister(user: Record<string, unknown>) {
    return this.call(Actions.AUTH_REGISTER, {
      method: "POST",
      body: user,
    });
  }

  async handleFetchPaymentMethods() {
    return this.call(Actions.CMD_PAYMENT_METHODS, {
      method: "POST",
    });
  }

  async handleCreatePost(
    data: Record<string, unknown>,
    onUploadProgress?: (progressEvent: { loaded: number; total?: number }) => void
  ) {

    return this.call(Actions.POST_CREATE, {
      method: "POST",
      body: data,
      onUploadProgress,
    });
  }

  async handlePostDelete(postId: unknown) {
    return this.call(Actions.CMD_POST_DELETE, {
      method: "POST",
      body: { post_id: postId },
    });
  }

  async handlePostLike(postId: unknown) {
    return this.call(Actions.CMD_POST_LIKE, {
      method: "POST",
      body: { post_id: postId },
    });
  }

  async handlePostDislike(postId: unknown) {
    return this.call(Actions.CMD_POST_DISLIKE, {
      method: "POST",
      body: { post_id: postId },
    });
  }

  async handlePostBanana(postId: unknown) {
    return this.call(Actions.CMD_POST_BANANA, {
      method: "POST",
      body: { post_id: postId },
    });
  }

  async handlePostAddToBookmarks(postId: unknown) {
    return this.call(Actions.CMD_POST_BOOKMARK, {
      method: "POST",
      body: { post_id: postId },
    });
  }

  private async submitReport(type: 'post' | 'user', target: unknown, key: string, description: string) {
    const id = publicId(target);
    if (!id || !key.trim() || Array.from(description.trim()).length > 4000) {
      throw new Error('Invalid report');
    }
    const result = await this.call<{ success: boolean }>(
      type === 'post' ? Actions.CMD_POST_REPORT : Actions.CMD_USER_REPORT, {
        method: "POST",
        body: { [type + '_id']: id, report_kind_key: key.trim(), description: description.trim() },
      });
    if (result?.success !== true) throw new Error('Missing report acknowledgement');
  }

  async handlePostReport(postId: unknown, key: string, description = '') {
    return this.submitReport('post', postId, key, description);
  }

  async handleUserReport(userId: unknown, key: string, description = '') {
    return this.submitReport('user', userId, key, description);
  }

  async handlePostView(postId: string | number): Promise<CountedViewResponse> {
    return this.call<CountedViewResponse>(Actions.CMD_POST_VIEW, {
      method: "POST",
      body: { post_id: postId },
    });
  }

  async viewProfile(publicId: string | number): Promise<CountedViewResponse> {
    return this.call<CountedViewResponse>(Actions.CMD_USER_VIEW_PROFILE, {
      method: "POST",
      body: { public_id: publicId },
    });
  }

  async handleEventRSVP(postId: string | number, status: EventRSVPStatus | null): Promise<EventRSVPResponse> {
    return this.call<EventRSVPResponse>(Actions.CMD_POST_EVENT_RSVP, {
      method: "POST",
      body: { post_id: postId, status: status ?? 'clear' },
    });
  }


  async handleSendTip(postId: string, amount: string) {
    const credential = currentCredential();
    if (!credential.token) throw new Error("Sign in to tip");
    return submitTip(credential, postId, amount, key => this.call(Actions.CMD_POST_TIP, {
      method: "POST",
      body: { post_id: postId, amount, idempotency_key: key },
    }));
  }

  async handleLogin(credentials: { nickname: string; password: string; location?: unknown }) {
    return this.call(Actions.AUTH_LOGIN, {
      method: "POST",
      body: credentials,
    });
  }

  async handleVote(credentials: { choice_id: string; weight?: number; rank?: number }) {
    const body: Record<string, unknown> = {
      choice_id: credentials.choice_id,
    };

    if (credentials.weight !== undefined && credentials.weight !== null) {
      body.weight = credentials.weight;
    }

    if (credentials.rank !== undefined && credentials.rank !== null) {
      body.rank = credentials.rank;
    }

    return this.call(Actions.CMD_POST_VOTE, {
      method: "POST",
      body: body,
    });
  }


  async fetchTimeline({ limit = 10, cursor }: { limit?: number; cursor?: string | null }) {
    const body: Record<string, unknown> = { limit };
    if (cursor) {
      body.cursor = cursor;
    }
    return this.call(Actions.POST_TIMELINE, {
      method: "POST",
      body,
    });
  }


  async fetchJobOffers({ limit = 10, cursor }: { limit?: number; cursor?: string | null }) {
    const body: Record<string, unknown> = { limit };
    if (cursor) {
      body.cursor = cursor;
    }
    return this.call(Actions.CMD_FETCH_JOB_OFFERS, {
      method: "POST",
      body,
    });
  }

  async fetchJobSearches({ limit = 10, cursor }: { limit?: number; cursor?: string | null }) {
    const body: Record<string, unknown> = { limit };
    if (cursor) {
      body.cursor = cursor;
    }
    return this.call(Actions.CMD_FETCH_JOB_SEARCH, {
      method: "POST",
      body,
    });
  }

  async fetchClassified(postId: string) {
    return this.call(Actions.CMD_CLASSIFIEDS_FETCH, {
      method: "POST",
      body: { post_id: postId },
    });
  }

  async createClassified({ limit = 10, cursor }: { limit?: number; cursor?: string | null }) {
    const body: Record<string, unknown> = { limit };
    if (cursor) {
      body.cursor = cursor;
    }
    return this.call(Actions.CMD_CLASSIFIEDS_CREATE, {
      method: "POST",
      body,
    });
  }

  async fetchCheckIns(params: {
    limit?: number
    cursor?: string
    search?: string
    latitude?: number
    longitude?: number
    radius_m?: number
  } = {}) {
    return this.call<{ posts: ApiPost[]; cursor?: string | null }>(Actions.CMD_USER_CHECK_IN_FETCH, {
      method: 'POST',
      body: { limit: 10, ...params },
    })
  }

  async fetchBroadcasts({ limit = 10, cursor = "", distance }: { limit?: number; cursor?: string; distance?: number }) {
    return this.call(Actions.CMD_BROADCASTS_FETCH, {
      method: "POST",
      body: { limit, cursor, distance },
    });
  }

  async joinBroadcasts({provider = "", broadcastId = "", streamClientId = "" }: {provider?:string; broadcastId?: string; streamClientId?: string }) {
    return this.call(Actions.CMD_BROADCASTS_JOIN, {
      method: "POST",
      body: { provider, broadcastId, streamClientId },
    });
  }



  async createBroadcasts({provider = "",streamDescription = "" }: {provider?:string; streamDescription?: string; }) {
    return this.call(Actions.CMD_BROADCASTS_CREATE, {
      method: "POST",
      body: { provider,streamDescription },
    });
  }


  async viewBroadcasts({provider = "",  broadcastId = "" }: {provider?:string;  broadcastId?: string; }) {
    return this.call(Actions.CMD_BROADCASTS_VIEW, {
      method: "POST",
      body: { provider, broadcastId },
    });
  }


  async likeBroadcasts({provider ="", broadcastId = "", viewerId = "", numLikes = 30 }: { provider?:string; broadcastId?: string; viewerId?: string; numLikes?: number }) {
    return this.call(Actions.CMD_BROADCASTS_LIKE, {
      method: "POST",
      body: { provider, broadcastId, viewerId, numLikes },
    });
  }

  async fetchVibes({ limit = 10, cursor = "" }: { limit?: number; cursor?: string }) {
    return this.call(Actions.POST_VIBES, {
      method: "POST",
      body: { limit, cursor },
    });
  }

  async fetchPost(postId: string) {
    return this.call(Actions.POST_FETCH, {
      method: "POST",
      body: { post_id: postId },
    });
  }

  async fetchPlace(publicId: string) {
    return this.call(Actions.CMD_PLACE_FETCH, {
      method: 'POST',
      body: { public_id: publicId },
    });
  }

  async fetchNearbyPlaces(latitude: number | null, longitude: number | null, cursor: string | null = null, distance: string | null = null, limit: number | null = null) {
    return this.call(Actions.CMD_PLACE_FETCH, {
      method: 'POST',
      body: { latitude: latitude, longitude: longitude, cursor: cursor, distance: distance, limit: limit },
    });
  }

  async fetchPlacesCategories(cursor: string | null = null, limit: number | null = null) {
    return this.call(Actions.CMD_PLACE_CATEGORIES, {
      method: 'POST',
      body: { limit: limit, cursor: cursor },
    });
  }

  async setBlocked(target: unknown, blocked: boolean) {
    const id = publicId(target);
    if (!id) throw new Error("Invalid block target");
    const result = await this.call<{ status: boolean }>(blocked ? Actions.CMD_USER_BLOCK : Actions.CMD_USER_UNBLOCK, {
      method: 'POST', body: { blocked_id: id },
    });
    if (result?.status !== blocked) throw new Error("Missing block acknowledgement");
    window.dispatchEvent(new CustomEvent(blocked ? 'userBlocked' : 'userUnblocked', { detail: { userId: id } }));
    return result.status;
  }

  async reactToUser(target: unknown, reaction: 'like' | 'dislike') {
    const id = publicId(target);
    if (!id) throw new Error("Invalid reaction target");
    const result = await this.call<{ status: boolean }>(
      reaction === 'like' ? Actions.CMD_USER_TOGGLE_LIKE : Actions.CMD_USER_TOGGLE_DISLIKE,
      { method: "POST", body: { likee_id: id } },
    );
    if (typeof result?.status !== 'boolean') throw new Error("Missing reaction acknowledgement");
    return result.status;
  }

  async openPrivateChat(peer: { public_id?: unknown; id?: unknown; username?: string }) {
    const id = publicId(peer.public_id ?? peer.id);
    if (!id) throw new Error("Invalid private chat participant");
    const result = await this.createChat([id], 'private');
    const chatId: unknown = result?.chat?.id;
    if (typeof chatId !== 'string' || !chatId.trim()) throw new Error("Missing private chat acknowledgement");
    return { openChat: chatId, userId: id, publicId: id, username: peer.username };
  }

  async updateProfile(userData: Record<string, unknown>) {
    return this.call(Actions.CMD_UPDATE_USER_PROFILE, {
      method: "POST",
      body: userData,
    });
  }

  async fetchProfile(username?: string) {
    return this.call(Actions.USER_FETCH_PROFILE, {
      method: "GET",
      params: username ? { username } : {},
    });
  }

  async fetchProfileByNickname(nickname: string) {
    return this.call(Actions.USER_FETCH_PROFILE, {
      method: "POST",
      body: { nickname },
    });
  }

  // Matches
  async fetchMatchUnseen(limit = 20, filters: { min_age?: number; max_age?: number; max_distance_km?: number } = {}) {
    return this.call(Actions.CMD_MATCH_GET_UNSEEN, {
      method: "POST",
      body: { ...filters, limit },
    });
  }

  async deleteMatch(publicId: string) {
    return this.call(Actions.CMD_MATCH_DELETE, {
      method: "POST",
      body: { public_id: publicId },
    });
  }

  async createMatch(publicId: string | number, reaction: 'like' | 'dislike') {
    return this.call(Actions.CMD_MATCH_CREATE, {
      method: "POST",
      body: { public_id: publicId, reaction },
    });
  }

  async fetchMatchedProfiles(limit: number = 20, cursor: string | null = null) {
    return this.call(Actions.CMD_MATCH_FETCH_MATCHED, {
      method: "POST",
      body: { limit, cursor },
    });
  }

  async fetchLikedProfiles(limit: number = 20, cursor: string | null = null) {
    return this.call(Actions.CMD_MATCH_FETCH_LIKED, {
      method: "POST",
      body: { limit, cursor },
    });
  }

  async fetchPassedProfiles(limit: number = 20, cursor: string | null = null) {
    return this.call(Actions.CMD_MATCH_FETCH_PASSED, {
      method: "POST",
      body: { limit, cursor },
    });
  }

  async createChat(participantIds: string[], type: string = "private", title?: string, description?: string, avatar?: File | null, visibility?: string, publicUsername?: string) {
    const normalizedIds = participantIds.map(id => String(id)).filter(Boolean);
    return this.call(Actions.CMD_CHAT_CREATE, {
      method: "POST",
      body: { type, "participant_ids[]": normalizedIds, title, description, avatar, visibility, public_username: publicUsername },
    });
  }

  // Nearby
  async updateGroup(chatId: string, values: { title: string; description: string; avatar?: File | null; remove_avatar: boolean; visibility: string; public_username: string }) {
    return this.call(Actions.CMD_CHAT_GROUP_UPDATE, { method: 'POST', body: { chat_id: chatId, ...values } });
  }
  async fetchChatParticipants(chatId: string) { return this.call(Actions.CMD_CHAT_PARTICIPANTS_FETCH, { method: 'POST', body: { chat_id: chatId } }); }
  async addChatParticipant(chatId: string, participantId: string) { return this.call(Actions.CMD_CHAT_PARTICIPANT_ADD, { method: 'POST', body: { chat_id: chatId, participant_id: participantId } }); }
  async removeChatParticipant(chatId: string, participantId: string) { return this.call(Actions.CMD_CHAT_PARTICIPANT_REMOVE, { method: 'POST', body: { chat_id: chatId, participant_id: participantId } }); }
  async listGroups(payload: Record<string, unknown> = {}) { return this.call(Actions.CMD_CHAT_GROUP_LIST, { method: 'POST', body: payload }); }
  async exportGroupInvite(chatId: string, rotate = false) { return this.call(Actions.CMD_CHAT_GROUP_INVITE, { method: 'POST', body: { chat_id: chatId, rotate } }); }
  async previewGroup(link: { invite_token?: string; public_username?: string }) { return this.call(Actions.CMD_CHAT_GROUP_PREVIEW, { method: 'POST', body: link }); }
  async joinGroup(link: { invite_token?: string; public_username?: string }) { return this.call(Actions.CMD_CHAT_GROUP_JOIN, { method: 'POST', body: link }); }

  async fetchNearbyUsers(payload: Record<string, unknown>, signal?: AbortSignal) {
    return this.call(Actions.CMD_USER_FETCH_NEARBY_USERS, {
      signal,
      method: "POST",
      body: this.withAppDomain(payload),
    });
  }

  // Messages
  async fetchChats(payload: { limit?: number; cursor?: string } = {}) {
    return this.call(Actions.CMD_FETCH_CHATS, {
      method: "POST",
      body: payload,
    });
  }

  async fetchMessages(chatId: string) {
    return this.call(Actions.CMD_FETCH_MESSAGES, {
      method: "POST",
      body: { chat_id: chatId },
    });
  }

  async forwardMessages(sourceChatId: string, targetChatId: string, messageIds: string[], comment = "") {
    return this.call(Actions.CMD_FORWARD_MESSAGES, {
      method: "POST",
      body: { source_chat_id: sourceChatId, chat_id: targetChatId, "message_ids[]": messageIds, content: comment },
    });
  }

  async sendMessage(payload: Record<string, unknown>) {
    return this.call(Actions.CMD_SEND_MESSAGE, {
      method: "POST",
      body: payload,
    });
  }

  async openMessage(chatId: string, messageId: string) {
    return this.call(Actions.CMD_MESSAGE_OPEN, {
      method: "POST",
      body: { chat_id: chatId, message_id: messageId },
    });
  }

  async sendTyping(chatId: string) {
    return this.call(Actions.CMD_TYPING, {
      method: "POST",
      body: { chat_id: chatId },
    });
  }

  // Profile updates & uploads
  async updatePassword(owner: string, payload: {
    current_password: string;
    new_password: string;
    new_password_confirmation: string;
  }) {
    const result = await this.call(Actions.CMD_UPDATE_USER_PROFILE, {
      method: "POST", body: payload,
    });
    if (!validSessionUser(result?.user) || String(result.user.public_id) !== owner || result.success !== true) {
      throw new Error("Invalid password change confirmation");
    }
  }

  async uploadAvatar(payload: Record<string, unknown>) {
    return this.call(Actions.CMD_USER_UPLOAD_AVATAR, {
      method: "POST",
      body: payload,
    });
  }

  async uploadCover(payload: Record<string, unknown>) {
    return this.call(Actions.CMD_USER_UPLOAD_COVER, {
      method: "POST",
      body: payload,
    });
  }

  async fetchUserPosts(payload: Record<string, unknown>) {
    return this.call(Actions.CMD_USER_POSTS, {
      method: "POST",
      body: payload,
    });
  }

  async fetchUserPostReplies(payload: Record<string, unknown>) {
    return this.call(Actions.CMD_USER_POST_REPLIES, {
      method: "POST",
      body: payload,
    });
  }

  async fetchUserPostLikes(payload: Record<string, unknown>) {
    return this.call(Actions.CMD_USER_POST_LIKES, {
      method: "POST",
      body: payload,
    });
  }

  async fetchUserPostMedia(payload: Record<string, unknown>) {
    return this.call(Actions.CMD_USER_POST_MEDIA, {
      method: "POST",
      body: payload,
    });
  }

  async toggleFollow(payload: Record<string, unknown>) {
    return this.call(Actions.CMD_USER_TOGGLE_FOLLOW, {
      method: "POST",
      body: payload,
    });
  }

  async fetchEngagements(payload: Record<string, unknown>) {
    return this.call(Actions.CMD_USER_FETCH_ENGAGEMENTS, {
      method: "POST",
      body: payload,
    });
  }

  // System
  async fetchInitialSync() {
    return this.call(Actions.SYSTEM_INITIAL_SYNC, {
      method: "POST",
      body: {},
    });
  }

  // Discovery
  async fetchTrends(payload: Record<string, unknown>) {
    return this.call(Actions.CMD_SEARCH_TRENDS, {
      method: "POST",
      body: payload,
    });
  }

  // Stories
  async fetchStories(payload: Record<string, unknown>) {
    return this.call(Actions.CMD_USER_FETCH_STORIES, {
      method: "POST",
      body: payload,
    });
  }

  async uploadStory(payload: Record<string, unknown>) {
    return this.call(Actions.CMD_USER_UPLOAD_STORY, {
      method: "POST",
      body: payload,
    });
  }

  async logout() {
    return this.call<{ logged_out: boolean }>(Actions.AUTH_LOGOUT, { method: "POST" });
  }

  async getUserInfo(signal?: AbortSignal) {
    return this.call(Actions.CMD_AUTH_USER_INFO, {
      signal,
      method: "POST",
      body: {},
    });
  }


  async deleteChatForMe(chatId: string) {
    return this.call(Actions.CMD_DELETE_CHAT_FOR_USER, {
      method: "POST",
      body: { chat_id: chatId },
    });
  }

  async deleteChatForAll(chatId: string) {
    return this.call(Actions.CMD_DELETE_CHAT_FOR_ALL, {
      method: "POST",
      body: { chat_id: chatId },
    });
  }

  async deleteMessageForMe(chatId: string, messageId: string) {
    return this.call(Actions.CMD_DELETE_MESSAGE_FOR_USER, {
      method: "POST",
      body: { chat_id: chatId, message_id: messageId },
    });
  }

  async deleteMessageForAll(chatId: string, messageId: string) {
    return this.call(Actions.CMD_DELETE_MESSAGE_FOR_ALL, {
      method: "POST",
      body: { chat_id: chatId, message_id: messageId },
    });
  }


  async clearChatHistoryForMe(chatId: string) {
    return this.call(Actions.CMD_CLEAR_CHAT_HISTORY_FOR_USER, {
      method: "POST",
      body: { chat_id: chatId },
    });
  }

  async clearChatHistoryForAll(chatId: string) {
    return this.call(Actions.CMD_CLEAR_CHAT_HISTORY_FOR_ALL, {
      method: "POST",
      body: { chat_id: chatId },
    });
  }



  async updatePreferences(owner: string, id: string, bitIndex: number, enabled: boolean) {
    if (!id || !Number.isSafeInteger(bitIndex) || bitIndex < 0 || bitIndex > 1_000_000) {
      throw new Error("Invalid preference item");
    }
    const result = await this.call(Actions.CMD_USER_UPDATE_PREFERENCES, {
      method: "POST", body: { id, bit_index: bitIndex, enabled },
    });
    let account = result?.user;
    if (!Array.isArray(account?.selected_preference_bits)) {
      // An older endpoint may return only a partial projection. Read back
      // the requesting account instead of synthesizing successful writes.
      const refreshed = await this.getUserInfo();
      account = refreshed?.user ?? refreshed;
    }
    const bits = account?.selected_preference_bits;
    if (!validSessionUser(account) || String(account.public_id) !== owner || !Array.isArray(bits) ||
        !bits.every((bit: unknown) => typeof bit === 'number' && Number.isSafeInteger(bit) && bit >= 0 && bit <= 1_000_000) ||
        bits.includes(bitIndex) !== enabled) throw new Error("Preference change was not confirmed");
    return bits as number[];
  }

  async handleDeleteProfile() {
    return this.call(Actions.CMD_USER_DELETE_PROFILE, {
      method: "POST",
      body: {},
    });
  }

  async searchUserLookup(query: string) {
    return this.call<{
      users: Array<{
        id: string;
        username: string;
        displayname: string;
        avatar?: {
          file?: {
            url?: string;
          };
        };
      }>
    } | Array<{
      id: string;
      username: string;
      displayname: string;
      avatar?: {
        file?: {
          url?: string;
        };
      };
    }>>(Actions.CMD_SEARCH_LOOKUP_USER, {
      method: "POST",
      body: { query },
    });
  }

  async searchGlobal({
    query,
    scope = 'all',
    limit = 12,
  }: {
    query: string;
    scope?: GlobalSearchScope;
    limit?: number;
  }) {
    return this.call<GlobalSearchResponse>(Actions.CMD_SEARCH_GLOBAL, {
      method: "POST",
      body: { query: query.trim(), scope, limit },
    });
  }



  async call<T = any>(
    action: ActionType,
    options: ApiRequestOptions = {}
  ): Promise<T> {
    const method = options.method ?? "GET";
    const credential = currentCredential();
    const anonymous = action === Actions.AUTH_LOGIN || action === Actions.AUTH_REGISTER;
    const token = anonymous ? null : credential.token;
    const config = {
      headers: token ? { Authorization: token } : undefined,
      signal: options.signal,
    };
    try {
      let response;
      if (method === "GET") {
        const params = this.withAppDomain({ ...options.params, action });
        response = await httpClient.get("/", { ...config, params });
      } else {
        const body = options.body ?? {};
        const formData = body instanceof FormData
          ? body
          : this.buildFormData(this.withAppDomain(body as Record<string, unknown>));
        this.ensureFormDataAppDomain(formData);
        formData.set("action", action);
        response = await httpClient.post("/", formData, {
          ...config,
          onUploadProgress: options.onUploadProgress,
        });
      }
      if (credential !== currentCredential() && action !== Actions.AUTH_LOGOUT) {
        throw new DOMException("The session changed", "AbortError");
      }
      const payload = response.data;
      if (payload?.success === false) throw new Error("Request rejected");
      return (payload?.data ?? payload) as T;
    } catch (error) {
      if (token && isSessionRejection(error, action === Actions.CMD_AUTH_USER_INFO)) forgetCredential(credential);
      throw error;
    }
  }
}

export const api = new ApiService();
