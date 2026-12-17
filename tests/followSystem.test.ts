import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildMergedPostViewerIds,
  computeMutualFollowerIds,
  filterPostsForFollowingFeed,
  filterUnconnectedDiscoverUsers,
  getFollowRequestId,
  isMutualFollower,
  normalizeFollowEdge,
  resolveFollowRelationState,
} from '../src/utils/followLogic';
import type { SocialPost } from '../src/types/post';

const makePost = (overrides: Partial<SocialPost> = {}): SocialPost => ({
  id: 'post_1',
  authorId: 'author_1',
  authorName: 'Author One',
  authorPhotoUrl: '',
  visibility: 'public',
  caption: 'Morning 5K',
  slides: [],
  allowedViewerIds: ['author_1'],
  likeCount: 0,
  commentCount: 0,
  hasMapSlide: false,
  runSummary: null,
  createdAt: 1000,
  ...overrides,
});

test('1. resolveFollowRelationState distinguishes self, following, requested, and none', () => {
  const followingIds = new Set(['u2']);
  const outgoingRequestedIds = new Set(['u3']);

  assert.equal(
    resolveFollowRelationState({
      viewerUid: 'u1',
      targetUid: 'u1',
      followingIds,
      outgoingRequestedIds,
    }),
    'self'
  );
  assert.equal(
    resolveFollowRelationState({
      viewerUid: 'u1',
      targetUid: 'u2',
      followingIds,
      outgoingRequestedIds,
    }),
    'following'
  );
  assert.equal(
    resolveFollowRelationState({
      viewerUid: 'u1',
      targetUid: 'u3',
      followingIds,
      outgoingRequestedIds,
    }),
    'requested'
  );
  assert.equal(
    resolveFollowRelationState({
      viewerUid: 'u1',
      targetUid: 'u4',
      followingIds,
      outgoingRequestedIds,
    }),
    'none'
  );
});

test('2. getFollowRequestId and normalizeFollowEdge produce deterministic values', () => {
  assert.equal(getFollowRequestId('alice', 'bob'), 'alice_bob');

  const edge = normalizeFollowEdge('bob', { name: '  Bob Runner ', followedAt: 12345 });
  assert.equal(edge.userId, 'bob');
  assert.equal(edge.name, 'Bob Runner');
  assert.equal(edge.status, 'active');
  assert.equal(edge.followedAt, 12345);
});

test('3. filterPostsForFollowingFeed includes own posts + followed public/approved private posts and excludes unapproved or non-followed posts', () => {
  const viewerUid = 'me';
  const followingIds = new Set(['pub_friend', 'priv_friend']);

  const posts: SocialPost[] = [
    makePost({ id: 'own_priv', authorId: 'me', visibility: 'private', allowedViewerIds: ['me'] }),
    makePost({ id: 'followed_pub', authorId: 'pub_friend', visibility: 'public' }),
    makePost({
      id: 'followed_priv_approved',
      authorId: 'priv_friend',
      visibility: 'private',
      allowedViewerIds: ['priv_friend', 'me'],
    }),
    makePost({
      id: 'followed_priv_unapproved',
      authorId: 'priv_friend',
      visibility: 'private',
      allowedViewerIds: ['priv_friend'],
    }),
    makePost({ id: 'stranger_pub', authorId: 'stranger', visibility: 'public' }),
  ];

  const filtered = filterPostsForFollowingFeed(posts, viewerUid, followingIds);
  assert.deepEqual(
    filtered.map((p) => p.id),
    ['own_priv', 'followed_pub', 'followed_priv_approved']
  );
});

test('4. buildMergedPostViewerIds merges and deduplicates crewmates and followers with author first', () => {
  const viewers = buildMergedPostViewerIds(
    'author_a',
    ['crew_1', 'shared_2', 'author_a'],
    ['follower_3', 'shared_2', '']
  );

  assert.equal(viewers[0], 'author_a');
  assert.deepEqual(viewers, ['author_a', 'crew_1', 'shared_2', 'follower_3']);
});

test('5. Firestore rules enforce account privacy, follow approval, and safe followRequests deletion', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesContent = fs.readFileSync(rulesPath, 'utf8');

  assert.match(rulesContent, /isPrivateAccount is bool/);
  assert.match(rulesContent, /function isPublicAthleteAccount\(uid\)/);
  assert.match(rulesContent, /function hasFollowApprovalAfter\(followerUid, targetUid\)/);
  assert.match(rulesContent, /function areUsersCrewmates\(uidA, uidB\)/);
  assert.match(rulesContent, /match \/following\/\{targetId\}/);
  assert.match(rulesContent, /match \/followers\/\{followerId\}/);
  assert.match(rulesContent, /match \/followRequests\/\{requestId\}/);
  assert.match(rulesContent, /incoming\(\)\.status in \['accepted', 'declined'\]/);
  assert.match(rulesContent, /function isValidFollowNotification\(data, notifId\)/);
  assert.match(rulesContent, /match \/notifications\/\{notificationId\}/);
  assert.match(rulesContent, /data\.bio is string && data\.bio\.size\(\) <= 160/);
});

test('6. computeMutualFollowerIds and isMutualFollower identify bilateral followers only', () => {
  const followers = new Set(['me', 'alice', 'bob', 'fan_only']);
  const following = new Set(['me', 'bob', 'alice', 'idol_only']);

  const mutual = computeMutualFollowerIds(followers, following, 'me');
  assert.deepEqual(mutual.sort(), ['alice', 'bob']);

  assert.equal(isMutualFollower('alice', followers, following, 'me'), true);
  assert.equal(isMutualFollower('fan_only', followers, following, 'me'), false);
  assert.equal(isMutualFollower('idol_only', followers, following, 'me'), false);
  assert.equal(isMutualFollower('me', followers, following, 'me'), false);
});

test('7. RunMomentsFeed removes Mine tab and keeps All & Following filters', () => {
  const feedPath = path.resolve(process.cwd(), 'src/components/feed/RunMomentsFeed.tsx');
  const feedContent = fs.readFileSync(feedPath, 'utf8');

  assert.match(feedContent, /type FeedFilter = 'all' \| 'following'/);
  assert.doesNotMatch(feedContent, /<span>Mine<\/span>/);
});

test('8. Profile & Connections follow Instagram-style layout, Activity notifications, and mutual-follower Duo Run', () => {
  const profileContent = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/profile/Profile.tsx'), 'utf8');
  const connContent = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/connections/Connections.tsx'), 'utf8');

  assert.match(profileContent, /grid-cols-3 gap-0\.5/);
  assert.match(profileContent, /Edit profile/);
  assert.match(profileContent, /Share profile/);
  assert.match(profileContent, /Open profile settings/);
  assert.match(profileContent, /subscribeToUserOwnPosts/);

  assert.match(connContent, /computeMutualFollowerIds/);
  assert.match(connContent, /Follow back/);
  assert.doesNotMatch(connContent, /handleConnect/);
});

test('9. filterUnconnectedDiscoverUsers excludes self and already-followed/connected athletes from Discover', () => {
  const candidates = [
    { id: 'me', name: 'Me' },
    { id: 'followed_one', name: 'Followed One' },
    { id: 'mutual_one', name: 'Mutual One' },
    { id: 'fan_only', name: 'Fan Only' },
    { id: 'pending_private', name: 'Pending Private' },
    { id: 'stranger', name: 'Stranger' },
  ];
  const followingIds = new Set(['followed_one', 'mutual_one']);

  const result = filterUnconnectedDiscoverUsers(candidates, 'me', followingIds);
  assert.deepEqual(
    result.map((u) => u.id),
    ['fan_only', 'pending_private', 'stranger']
  );
});

test('10. Dedicated Followers & Following pages are routed and Profile navigates without mobile bottom modal clipping', () => {
  const appContent = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  const profileContent = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/profile/Profile.tsx'), 'utf8');
  const connContent = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/connections/Connections.tsx'), 'utf8');

  assert.match(appContent, /path="\/profile\/followers"/);
  assert.match(appContent, /path="\/profile\/following"/);
  assert.match(profileContent, /navigate\('\/profile\/followers'\)/);
  assert.match(profileContent, /navigate\('\/profile\/following'\)/);
  assert.doesNotMatch(profileContent, /followModalTab/);
  assert.match(profileContent, /createPortal/);
  assert.match(connContent, /filterUnconnectedDiscoverUsers/);
});
