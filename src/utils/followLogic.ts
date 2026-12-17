import type { SocialPost } from '../types/post';

export type FollowRelationState = 'self' | 'following' | 'requested' | 'none';

export interface FollowEdge {
  userId: string;
  name: string;
  photoUrl: string;
  status: 'active';
  followedAt: number;
}

export interface FollowRequestItem {
  id: string;
  requestId: string;
  fromUserId: string;
  fromUserName: string;
  fromUserPhotoUrl: string;
  toUserId: string;
  toUserName?: string;
  toUserPhotoUrl?: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
  updatedAt?: number;
}

export function getFollowRequestId(fromUserId: string, toUserId: string): string {
  return `${fromUserId}_${toUserId}`;
}

export function resolveFollowRelationState(params: {
  viewerUid: string;
  targetUid: string;
  followingIds: ReadonlySet<string>;
  outgoingRequestedIds: ReadonlySet<string>;
}): FollowRelationState {
  const { viewerUid, targetUid, followingIds, outgoingRequestedIds } = params;
  if (!targetUid || (viewerUid && viewerUid === targetUid)) {
    return 'self';
  }
  if (followingIds.has(targetUid)) {
    return 'following';
  }
  if (outgoingRequestedIds.has(targetUid)) {
    return 'requested';
  }
  return 'none';
}

export function normalizeFollowEdge(id: string, raw: any): FollowEdge {
  return {
    userId: typeof raw?.userId === 'string' && raw.userId ? raw.userId : id,
    name: typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Athlete',
    photoUrl: typeof raw?.photoUrl === 'string' ? raw.photoUrl : '',
    status: 'active',
    followedAt: typeof raw?.followedAt === 'number' ? raw.followedAt : Date.now(),
  };
}

/**
 * Determines whether a post should appear inside the viewer's "Following" feed tab.
 * Shows:
 * - Posts authored by any athlete the viewer currently follows (public or approved private/follower-only)
 * - The viewer's own posts (public or private)
 * Always blocks private posts if the viewer is neither author nor in `allowedViewerIds`.
 */
export function filterPostsForFollowingFeed(
  posts: readonly SocialPost[],
  viewerUid: string,
  followingIds: ReadonlySet<string>
): SocialPost[] {
  if (!viewerUid) return [];
  return posts.filter((post) => {
    if (!post?.authorId) return false;
    const isOwnPost = post.authorId === viewerUid;
    const isFollowedAuthor = followingIds.has(post.authorId);
    if (!isOwnPost && !isFollowedAuthor) {
      return false;
    }
    if (
      post.visibility === 'private' &&
      !isOwnPost &&
      !post.allowedViewerIds.includes(viewerUid)
    ) {
      return false;
    }
    return true;
  });
}

export interface FollowNotificationItem {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  actorPhotoUrl: string;
  type: 'started_following' | 'follow_accepted';
  message: string;
  read: boolean;
  createdAt: number;
}

/**
 * Computes mutually following athlete IDs (followers ∩ following) eligible for Duo Run & Buzz.
 */
export function computeMutualFollowerIds(
  followerIds: Iterable<string>,
  followingIds: Iterable<string>,
  selfUid?: string
): string[] {
  const followerSet = new Set<string>();
  for (const id of followerIds) {
    if (typeof id === 'string' && id.trim() && id.trim() !== selfUid) {
      followerSet.add(id.trim());
    }
  }
  const mutual: string[] = [];
  const seen = new Set<string>();
  for (const id of followingIds) {
    const clean = typeof id === 'string' ? id.trim() : '';
    if (clean && clean !== selfUid && followerSet.has(clean) && !seen.has(clean)) {
      seen.add(clean);
      mutual.push(clean);
    }
  }
  return mutual;
}

export function isMutualFollower(
  targetUid: string,
  followerIds: ReadonlySet<string>,
  followingIds: ReadonlySet<string>,
  selfUid?: string
): boolean {
  if (!targetUid || (selfUid && targetUid === selfUid)) return false;
  return followerIds.has(targetUid) && followingIds.has(targetUid);
}

/**
 * Merges author UID + confirmed crewmates + approved followers into a deduplicated viewer list
 * capped at `maxCount` (author is always first at index 0).
 */
export function buildMergedPostViewerIds(
  authorUid: string,
  crewmateIds: Iterable<string>,
  followerIds: Iterable<string>,
  maxCount: number = 250
): string[] {
  const merged = new Set<string>();
  for (const id of crewmateIds) {
    if (typeof id === 'string' && id.trim() && id.trim() !== authorUid) {
      merged.add(id.trim());
    }
  }
  for (const id of followerIds) {
    if (typeof id === 'string' && id.trim() && id.trim() !== authorUid) {
      merged.add(id.trim());
    }
  }
  return [authorUid, ...Array.from(merged)].slice(0, Math.max(1, maxCount));
}

/**
 * Filters the Discover directory to strictly show unconnected athletes:
 * excludes the viewer themselves and anyone they are already following.
 */
export function filterUnconnectedDiscoverUsers<T extends { id: string }>(
  users: readonly T[],
  viewerUid: string,
  followingIds: ReadonlySet<string>
): T[] {
  return users.filter((u) => {
    if (!u?.id) return false;
    if (viewerUid && u.id === viewerUid) return false;
    if (followingIds.has(u.id)) return false;
    return true;
  });
}
